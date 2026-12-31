"""Hierarchical Bayesian Poll Updater, Stress Tests & Calibration Diagnostics.

Pure numpy/pandas implementation (no SciPy required):
- Exact Normal-Normal conjugate updating for Karnataka alliance statewide swing
- Posterior predictive correlated Monte Carlo integrating parameter + regional shock variance
- Leave-One-Region-Out (LORO) shock vulnerability test
- Tipping-point constituency identification (exact seat delivering #113)
- 10-bin calibration reliability curve, Brier Score & Log-Loss under correlated DGP
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

import quant_engine as qe
import war_room_data as wr


def _norm_pdf(x: np.ndarray, mu: float, sd: float) -> np.ndarray:
    sd = max(1e-6, sd)
    return (1.0 / (sd * math.sqrt(2.0 * math.pi))) * np.exp(-0.5 * ((x - mu) / sd) ** 2)


def _norm_cdf(z: float) -> float:
    return 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))


def bayesian_poll_update(
    prior_mean: float = 0.0,
    prior_sd: float = 3.5,
    poll_swing: float = 2.0,
    sample_size: int = 1200,
    house_bias: float = 0.0,
    deff: float = 1.5,
) -> dict:
    """Exact Normal-Normal conjugate update for statewide net swing (percentage points).

    Conservative binary proportion variance in two-party margin points:
    Var(p_hat) = deff * 0.25 / n  => margin (2p - 1) SD = 2 * sqrt(deff * 0.25 / n) * 100
    (capped reasonably for single-poll modeling).
    """
    n = max(100, int(sample_size))
    deff = max(1.0, min(3.0, float(deff)))
    poll_se_pct = 100.0 * math.sqrt(deff * 0.25 / n)
    adj_poll = float(poll_swing) - float(house_bias)

    tau0 = 1.0 / (max(0.25, float(prior_sd)) ** 2)
    tau_poll = 1.0 / (max(0.25, poll_se_pct) ** 2)
    tau_post = tau0 + tau_poll
    post_sd = 1.0 / math.sqrt(tau_post)
    post_mean = (tau0 * float(prior_mean) + tau_poll * adj_poll) / tau_post
    shrinkage_weight = tau_poll / tau_post  # weight placed on poll vs prior

    grid = np.linspace(-10.0, 10.0, 161)
    return {
        "prior_mean": round(float(prior_mean), 2),
        "prior_sd": round(float(prior_sd), 2),
        "poll_raw": round(float(poll_swing), 2),
        "poll_adjusted": round(adj_poll, 2),
        "poll_se": round(poll_se_pct, 2),
        "poll_moe95": round(1.96 * poll_se_pct, 2),
        "post_mean": round(post_mean, 2),
        "post_sd": round(post_sd, 2),
        "ci95_low": round(post_mean - 1.96 * post_sd, 2),
        "ci95_high": round(post_mean + 1.96 * post_sd, 2),
        "poll_weight_pct": round(100.0 * shrinkage_weight, 1),
        "curves": {
            "x": [round(float(v), 2) for v in grid],
            "prior": [round(float(v), 4) for v in _norm_pdf(grid, prior_mean, prior_sd)],
            "likelihood": [round(float(v), 4) for v in _norm_pdf(grid, adj_poll, poll_se_pct)],
            "posterior": [round(float(v), 4) for v in _norm_pdf(grid, post_mean, post_sd)],
        },
    }


def _tipping_point_slice(seat_df: pd.DataFrame) -> dict:
    """Sort all 224 seats from safest alliance to toughest and find #113."""
    ordered = seat_df.sort_values("win_prob", ascending=False).reset_index(drop=True)
    ordered["rank"] = np.arange(1, len(ordered) + 1)
    tip = ordered.iloc[112]  # 0-indexed 113th seat
    window = ordered.iloc[106:120]
    return {
        "tipping_seat": {
            "rank": 113,
            "ac_no": int(tip["ac_no"]),
            "constituency": tip["constituency"],
            "region": tip["region"],
            "partner": tip["partner"],
            "win_prob": round(float(tip["win_prob"]), 1),
            "top2_margin_pct": round(float(tip["top2_margin_pct"]), 2),
        },
        "window": [
            {
                "rank": int(r.rank),
                "ac_no": int(r.ac_no),
                "constituency": r.constituency,
                "region": r.region,
                "win_prob": round(float(r.win_prob), 1),
                "ours_base": bool(r.ours_base),
            }
            for r in window.itertuples()
        ],
    }


def _loro_stress_test(base_df: pd.DataFrame, post_mean: float, rho: float, adjust_by: bool) -> list[dict]:
    """Leave-One-Region-Out -3.0 pt shock sensitivity."""
    base_mc = qe.run_correlated_mc(base_df, swing=post_mean, rho=rho, adjust_byelections=adjust_by, sims=1000, seed=7)
    base_p = base_mc["p_maj"] * 100.0
    out = []
    for rg in qe.REGION_NAMES:
        shocked_df = base_df.copy()
        # Penalize regional seat margin by 3.0 pts toward opposition equivalently
        mask = shocked_df["region"] == rg
        # Use direct delta via temporary column passed into custom margin tweak:
        # shift top2_margin_pct (increase if opponent holds, decrease if alliance holds)
        ours_mask = mask & shocked_df["ours_2023"].astype(bool)
        opp_mask = mask & (~shocked_df["ours_2023"].astype(bool))
        shocked_df.loc[ours_mask, "top2_margin_pct"] = (shocked_df.loc[ours_mask, "top2_margin_pct"] - 3.0).clip(lower=-10.0)
        shocked_df.loc[opp_mask, "top2_margin_pct"] = shocked_df.loc[opp_mask, "top2_margin_pct"] + 3.0
        mc = qe.run_correlated_mc(shocked_df, swing=post_mean, rho=rho, adjust_byelections=adjust_by, sims=1000, seed=7)
        p_shock = mc["p_maj"] * 100.0
        out.append(
            {
                "region": rg,
                "seats": int(mask.sum()),
                "base_p_maj": round(base_p, 1),
                "shocked_p_maj": round(p_shock, 1),
                "delta_p_maj": round(p_shock - base_p, 1),
                "delta_mean_seats": round(mc["mean_seats"] - base_mc["mean_seats"], 1),
            }
        )
    out.sort(key=lambda d: d["delta_p_maj"])
    return out


def _calibration_backtest(base_df: pd.DataFrame, post_mean: float, rho: float, adjust_by: bool) -> dict:
    """In-silico predictive calibration check comparing hierarchical model vs naive uniform swing."""
    rng = np.random.default_rng(2028)
    mc = qe.run_correlated_mc(base_df, swing=post_mean, rho=rho, adjust_byelections=adjust_by, sims=1600, seed=99)
    p_hier = np.clip(mc["seat_df"]["win_prob"].to_numpy(dtype=float) / 100.0, 0.005, 0.995)

    # Naive uncalibrated uniform swing logistic baseline (no regional correlation uncertainty)
    sdf = mc["seat_df"]
    signed_m = np.where(sdf["ours_base"].to_numpy(), sdf["top2_margin_pct"].to_numpy(), -sdf["top2_margin_pct"].to_numpy()) + post_mean
    p_naive = np.clip(1.0 / (1.0 + np.exp(-signed_m / 2.2)), 0.005, 0.995)

    # Sample synthetic election realizations from correlated DGP
    corr = qe.build_region_corr_matrix(rho)
    L = np.linalg.cholesky(corr)
    reg_idx = np.array([qe.REGION_NAMES.index(r) for r in sdf["region"]])
    n_eval = 400
    brier_h, brier_n = [], []
    ll_h, ll_n = [], []
    obs_all = np.zeros(len(sdf))
    for _ in range(n_eval):
        state_z = rng.normal(0.0, 2.1)
        reg_z = (L @ rng.normal(0.0, 2.4, size=6))[reg_idx]
        seat_z = rng.normal(0.0, 3.0, size=len(sdf))
        y = ((signed_m + state_z + reg_z + seat_z) > 0).astype(float)
        obs_all += y
        brier_h.append(float(np.mean((p_hier - y) ** 2)))
        brier_n.append(float(np.mean((p_naive - y) ** 2)))
        ll_h.append(float(-np.mean(y * np.log(p_hier) + (1.0 - y) * np.log(1.0 - p_hier))))
        ll_n.append(float(-np.mean(y * np.log(p_naive) + (1.0 - y) * np.log(1.0 - p_naive))))

    obs_freq = obs_all / n_eval
    bins = np.linspace(0.0, 1.0, 11)
    reliability = []
    for i in range(10):
        lo, hi = bins[i], bins[i + 1]
        m = (p_hier >= lo) & (p_hier < (hi if i < 9 else 1.01))
        if m.sum() > 0:
            reliability.append(
                {
                    "bin": f"{int(lo*100)}–{int(hi*100)}%",
                    "pred_pct": round(100.0 * float(np.mean(p_hier[m])), 1),
                    "obs_pct": round(100.0 * float(np.mean(obs_freq[m])), 1),
                    "count": int(m.sum()),
                }
            )
    return {
        "brier_hierarchical": round(float(np.mean(brier_h)), 4),
        "brier_naive": round(float(np.mean(brier_n)), 4),
        "logloss_hierarchical": round(float(np.mean(ll_h)), 4),
        "logloss_naive": round(float(np.mean(ll_n)), 4),
        "eval_runs": n_eval,
        "reliability": reliability,
    }


def run_full_bayesian_suite(
    base_df: pd.DataFrame,
    prior_mean: float = 0.0,
    prior_sd: float = 3.5,
    poll_swing: float = 2.0,
    sample_size: int = 1200,
    house_bias: float = 0.0,
    deff: float = 1.5,
    rho: float = 0.6,
    adjust_by: bool = True,
) -> dict:
    bayes = bayesian_poll_update(
        prior_mean=prior_mean,
        prior_sd=prior_sd,
        poll_swing=poll_swing,
        sample_size=sample_size,
        house_bias=house_bias,
        deff=deff,
    )
    # Posterior predictive MC using posterior mean
    mc = qe.run_correlated_mc(base_df, swing=bayes["post_mean"], rho=rho, adjust_byelections=adjust_by, sims=2500, seed=42)
    base_23 = int(base_df["ours_2023"].sum())
    base_adj = int(wr.apply_swing(base_df, 0.0, adjust_byelections=adjust_by)["ours_base"].sum())
    proj_det = int(wr.apply_swing(base_df, bayes["post_mean"], adjust_byelections=adjust_by)["projected_ours"].sum())
    waterfall = [
        {"step": "2023 Result", "value": base_23, "delta": base_23, "type": "base"},
        {"step": "2024 By-Polls", "value": base_adj, "delta": base_adj - base_23, "type": "delta"},
        {"step": "Posterior Mean Swing", "value": proj_det, "delta": proj_det - base_adj, "type": "delta"},
        {"step": "MC Expected (E[Seats])", "value": round(mc["mean_seats"], 1), "delta": round(mc["mean_seats"] - proj_det, 1), "type": "delta"},
        {"step": "Majority Target", "value": 113, "delta": round(mc["mean_seats"] - 113.0, 1), "type": "target"},
    ]
    return {
        "bayes": bayes,
        "posterior_mc": {
            "p_maj": round(mc["p_maj"] * 100.0, 1),
            "p_120": round(mc["p_120"] * 100.0, 1),
            "p_sub90": round(mc["p_sub90"] * 100.0, 1),
            "mean_seats": round(mc["mean_seats"], 1),
            "std_seats": round(mc["std_seats"], 1),
            "quantiles": {k: int(v) for k, v in mc["quantiles"].items()},
        },
        "waterfall": waterfall,
        "tipping": _tipping_point_slice(mc["seat_df"]),
        "loro": _loro_stress_test(base_df, bayes["post_mean"], rho, adjust_by),
        "calibration": _calibration_backtest(base_df, bayes["post_mean"], rho, adjust_by),
    }
