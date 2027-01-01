"""Out-of-sample backtest on real results: can 2018 margins predict 2023 seats?

Target is binary: Congress wins the seat, or it does not. The feature is the
2018 Congress margin (points of all votes polled; negative if Congress lost).

Leave-one-region-out: statewide swing and residual spread are estimated on five
regions and scored on the sixth. The swing still comes from 2023 results in the
other regions, so this tests how well swing transfers across the state, not how
well anyone could have forecast the swing before polling day.
"""
from __future__ import annotations

import json
import math
import os

import numpy as np
import pandas as pd

CORE_DIR = os.path.dirname(os.path.abspath(__file__))
# Assumed margin where Congress was outside the top two (no vote share on file).
THIRD_PLACE_MARGIN = -25.0


def _seats_json(name: str) -> dict:
    with open(os.path.join(CORE_DIR, name), encoding="utf-8") as f:
        return json.load(f)["seats"]


def load_panel(seats: pd.DataFrame) -> pd.DataFrame:
    """One row per seat: 2018 and 2023 Congress margin plus region."""
    h18, c23 = _seats_json("history_2018.json"), _seats_json("candidates_2023.json")
    rows = []
    for r in seats.itertuples():
        a, b = h18[str(r.ac_no)], c23[str(r.ac_no)]

        def margin(winner, runner_up, pct):
            if winner in ("Congress", "INC"):
                return pct, True
            if runner_up in ("Congress", "INC"):
                return -pct, True
            return THIRD_PLACE_MARGIN, False

        m18, seen18 = margin(a["winner_2018"], a["runner_up_2018"], float(a["margin_pct_2018"]))
        m23, seen23 = margin(b["winner_party"], b["runner_up_party"], float(b["winner_pct"]) - float(b["runner_up_pct"]))
        rows.append({
            "ac_no": int(r.ac_no), "region": r.region, "m18": m18, "m23": m23,
            "observed": seen18 and seen23,
            "y": int(b["winner_party"] == "INC"), "y18": int(a["winner_2018"] == "Congress"),
        })
    return pd.DataFrame(rows)


def _fit(train: pd.DataFrame) -> tuple[float, float]:
    """Median margin swing and robust residual spread (1.4826 * MAD)."""
    delta = (train["m23"] - train["m18"])[train["observed"]].to_numpy(float)
    swing = float(np.median(delta))
    sigma = float(1.4826 * np.median(np.abs(delta - swing)))
    return swing, max(sigma, 1.0)


def _score(p: np.ndarray, y: np.ndarray) -> dict:
    p = np.clip(p, 0.005, 0.995)
    return {
        "accuracy_pct": round(100.0 * float(np.mean((p >= 0.5) == y)), 1),
        "brier": round(float(np.mean((p - y) ** 2)), 4),
        "log_loss": round(float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))), 4),
        "expected_seats": round(float(p.sum()), 1),
    }


def run_backtest(seats: pd.DataFrame) -> dict:
    panel = load_panel(seats)
    y = panel["y"].to_numpy(float)
    p_model, p_rate = np.zeros(len(panel)), np.zeros(len(panel))
    folds = []
    for region in sorted(panel["region"].unique()):
        test = (panel["region"] == region).to_numpy()
        train = panel[~test]
        swing, sigma = _fit(train)
        z = (panel.loc[test, "m18"].to_numpy(float) + swing) / sigma
        p_model[test] = [0.5 * (1.0 + math.erf(v / math.sqrt(2.0))) for v in z]
        p_rate[test] = float(train["y"].mean())
        s = _score(p_model[test], y[test])
        folds.append({"region": region, "seats": int(test.sum()), "swing_margin_pts": round(swing, 2),
                      "sigma_margin_pts": round(sigma, 2), "actual_seats": int(y[test].sum()), **s})

    # Persistence baseline: whoever held it in 2018 keeps it (85/15 confidence).
    p_persist = np.where(panel["y18"] == 1, 0.85, 0.15)

    reliability = []
    for lo in np.arange(0.0, 1.0, 0.2):
        m = (p_model >= lo) & (p_model < (lo + 0.2 if lo < 0.79 else 1.01))
        if m.any():
            reliability.append({"bin": f"{round(lo * 100)}-{round((lo + 0.2) * 100)}%", "count": int(m.sum()),
                                "pred_pct": round(100 * float(p_model[m].mean()), 1),
                                "obs_pct": round(100 * float(y[m].mean()), 1)})

    # Variance split of the swing residual. Margin points / 2 = swing points.
    obs = panel[panel["observed"]]
    delta = obs["m23"] - obs["m18"]
    delta = delta - delta.median()
    regional = delta.groupby(obs["region"]).mean()
    within = delta - obs["region"].map(regional)
    return {
        "seats": len(panel),
        "seats_with_observed_swing": int(panel["observed"].sum()),
        "actual_seats": int(y.sum()),
        "model": _score(p_model, y),
        "baseline_persistence": _score(p_persist, y),
        "baseline_base_rate": _score(p_rate, y),
        "folds": folds,
        "reliability": reliability,
        "empirical_sigma_swing_pts": {
            "regional": round(float(regional.std(ddof=1)) / 2.0, 2),
            "seat": round(float(within.std(ddof=1)) / 2.0, 2),
        },
        "assumed_sigma_swing_pts": {"regional": 2.0, "seat": 3.8},
        "method": "Leave-one-region-out, 2018 margins to 2023 outcomes, Congress win/loss.",
        "limits": "One election pair. Swing is taken from 2023 results in other regions, so this is not a true ex-ante forecast.",
    }
