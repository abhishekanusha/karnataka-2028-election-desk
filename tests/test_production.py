"""Automated production verification suite for Karnataka 2028 Command Center."""
from __future__ import annotations

import math
import os
import sys
import unittest

WEB_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORE_DIR = os.path.join(WEB_DIR, "core")
for p in (WEB_DIR, CORE_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

import numpy as np  # noqa: E402

import geo_data  # noqa: E402
import news_pipeline  # noqa: E402
import quant_engine as qe  # noqa: E402
import war_room_data as wr  # noqa: E402


class TestKarnatakaModels(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.df = geo_data.attach_geo(wr.load_war_room_seats())

    def test_exact_224_constituencies_and_31_districts(self) -> None:
        self.assertEqual(len(self.df), 224)
        self.assertEqual(sorted(self.df["ac_no"].tolist()), list(range(1, 225)))
        self.assertEqual(self.df["district"].nunique(), 31)
        self.assertTrue(self.df["lat"].notna().all())
        self.assertTrue(self.df["lon"].notna().all())

    def test_2023_baseline_totals_exact(self) -> None:
        vc = self.df["winner"].value_counts().to_dict()
        self.assertEqual(vc["Congress"], 135)
        self.assertEqual(vc["BJP"], 66)
        self.assertEqual(vc["JD(S)"], 19)
        self.assertEqual(int(self.df["ours_2023"].sum()), 85)

    def test_swing_curve_monotonic(self) -> None:
        prev = -1
        for sw in (-10.0, -5.0, -2.5, 0.0, 2.5, 5.0, 10.0):
            cur = int(wr.apply_swing(self.df, sw, False)["projected_ours"].sum())
            self.assertGreaterEqual(cur, prev, f"Non-monotonic swing at {sw}")
            prev = cur

    def test_byelection_adjustment(self) -> None:
        _, b23, n23 = wr.swing_to_majority(self.df, False)
        _, b24, n24 = wr.swing_to_majority(self.df, True)
        self.assertEqual((b23, n23), (85, 28))
        self.assertEqual((b24, n24), (83, 30))

    def test_cholesky_covariance_positive_definite(self) -> None:
        for rho in (0.0, 0.3, 0.6, 0.9):
            mat = qe.build_region_corr_matrix(rho)
            self.assertEqual(mat.shape, (6, 6))
            self.assertTrue(np.allclose(mat, mat.T, atol=1e-9))
            self.assertTrue(np.allclose(np.diag(mat), 1.0, atol=1e-9))
            self.assertGreater(float(np.linalg.eigvalsh(mat).min()), 0.0)

    def test_correlated_mc_bounds_and_probability(self) -> None:
        res_lo = qe.run_correlated_mc(self.df, swing=-3.0, sims=1000, seed=1)
        res_hi = qe.run_correlated_mc(self.df, swing=4.0, sims=1000, seed=1)
        self.assertLess(res_lo["mean_seats"], res_hi["mean_seats"])
        self.assertTrue(0.0 <= res_lo["p_maj"] <= 1.0)
        self.assertTrue(0.0 <= res_hi["p_maj"] <= 1.0)
        self.assertFalse(math.isnan(res_hi["std_seats"]))

    def test_budget_optimizer_constraint_and_superiority(self) -> None:
        mc = qe.run_correlated_mc(self.df, swing=1.5, sims=500, seed=1)
        opt = qe.optimize_allocation(mc["seat_df"], total_budget_cr=250.0, step_cr=0.5)
        spent = float(opt["table"]["alloc_cr"].sum())
        self.assertAlmostEqual(spent, 250.0, places=1)
        self.assertGreaterEqual(opt["exp_optimal"], opt["exp_equal"])
        self.assertGreaterEqual(opt["exp_optimal"], opt["exp_zero"])

    def test_news_intelligence_payload_schema(self) -> None:
        payload = news_pipeline.build_full_news_intelligence(sim_thr=0.35)
        for key in ("total", "heat_index", "clusters", "aspect", "anomalies", "nodes", "links", "leaders", "publishers", "regional_heat"):
            self.assertIn(key, payload)
        self.assertTrue(0 <= payload["heat_index"] <= 100)

    def test_candidates_2023_dataset(self) -> None:
        import json

        c_path = os.path.join(WEB_DIR, "core", "candidates_2023.json")
        self.assertTrue(os.path.exists(c_path))
        with open(c_path, encoding="utf-8") as f:
            raw = json.load(f)
        seats = raw.get("seats", {})
        self.assertEqual(len(seats), 224)
        self.assertGreaterEqual(raw.get("winner_photos", 0), 60)
        for ac in ("1", "173", "184", "219"):
            row = seats[ac]
            self.assertTrue(row.get("winner_name"))
            self.assertTrue(row.get("runner_up_name"))
            self.assertTrue(40.0 <= float(row["turnout_pct"]) <= 98.0)
            self.assertIn("BJP", row.get("contested", {}))
            self.assertIn("INC", row.get("contested", {}))

    def test_geojson_224_ac_polygons_and_bayesian_engine(self) -> None:
        import json

        import bayesian_engine as be

        gj_path = os.path.join(WEB_DIR, "core", "karnataka_ac.geojson")
        self.assertTrue(os.path.exists(gj_path))
        with open(gj_path, encoding="utf-8") as f:
            gj = json.load(f)
        feats = gj.get("features", [])
        self.assertEqual(len(feats), 224)
        ids = sorted(int(ft["properties"]["ac_no"]) for ft in feats)
        self.assertEqual(ids, list(range(1, 225)))

        up = be.bayesian_poll_update(prior_mean=0.0, prior_sd=3.5, poll_swing=4.0, sample_size=1500, house_bias=0.0, deff=1.5)
        self.assertGreater(up["post_mean"], 0.0)
        self.assertLess(up["post_mean"], 4.0)  # conjugate shrinkage holds
        self.assertLess(up["post_sd"], up["prior_sd"])
        self.assertLess(up["post_sd"], up["poll_se"])

        suite = be.run_full_bayesian_suite(self.df, poll_swing=2.0, sample_size=1200, rho=0.6, adjust_by=True)
        self.assertEqual(suite["tipping"]["tipping_seat"]["rank"], 113)
        self.assertEqual(len(suite["loro"]), 6)
        self.assertTrue(0.0 <= suite["calibration"]["brier_hierarchical"] <= 0.5)

    def test_2018_history_dataset(self) -> None:
        import json

        h_path = os.path.join(WEB_DIR, "core", "history_2018.json")
        self.assertTrue(os.path.exists(h_path))
        with open(h_path, encoding="utf-8") as f:
            raw = json.load(f)
        seats = raw.get("seats", {})
        self.assertEqual(len(seats), 224)
        from collections import Counter
        vc = Counter(v["winner_2018"] for v in seats.values())
        self.assertEqual(vc["BJP"], 104)
        self.assertEqual(vc["Congress"], 80)
        self.assertEqual(vc["JD(S)"], 37)

    def test_empirical_calibration_engine(self) -> None:
        import json

        import calibration_engine as ce

        with open(os.path.join(WEB_DIR, "core", "history_2018.json"), encoding="utf-8") as f:
            h18 = {int(k): v for k, v in json.load(f)["seats"].items()}
        with open(os.path.join(WEB_DIR, "core", "candidates_2023.json"), encoding="utf-8") as f:
            c23 = {int(k): v for k, v in json.load(f)["seats"].items()}

        res = ce.run_empirical_calibration(self.df, h18, c23)
        self.assertGreaterEqual(res["n_paired"], 200)
        vc = res["variance_components"]
        self.assertGreater(vc["sigma_seat_pts"], vc["sigma_region_pts"])
        self.assertTrue(0.0 <= vc["icc"] <= 1.0)
        self.assertTrue(0.0 <= res["logistic"]["loro_auc"] <= 1.0)
        self.assertEqual(len(res["retention"]), 3)
        self.assertGreater(len(res["outliers"]), 0)
        # Ensure JD(S) swing uses JD(S) column, not Congress column
        jds_row = next(r for r in res["retention"] if r["party"] == "JD(S)")
        self.assertLess(jds_row["mean_swing_pts"], 0.0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
