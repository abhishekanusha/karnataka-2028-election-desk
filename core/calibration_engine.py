"""Empirical 2018 -> 2023 Election Calibration, Variance Components & LORO Cross-Validation.

Pure NumPy/Pandas statistical engine (zero scikit-learn / SciPy dependency):
1. Measures actual 2018 -> 2023 signed vote-share swings across all 224 Karnataka seats
   (comparing 2018 Congress vs BJP/JD(S) incumbency & retention rates honestly).
2. Decomposes swing variance into between-region (sigma_region) and within-region
   residual (sigma_seat) via one-way ANOVA components-of-variance estimator.
3. Fits L2-regularized Logistic Regression via IRLS (Newton-Raphson) predicting
   2023 BJP victory from 2018 observables, reporting beta, SE, z-stat, Odds Ratio.
4. Evaluates strictly out-of-sample via Leave-One-Region-Out (LORO) Cross-Validation:
   ROC curve, AUC (Mann-Whitney U exact), Accuracy, Brier Score, and Log-Loss.
5. Identifies biggest 2018 -> 2023 constituency swing outliers (party defections / waves).
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

import war_room_data as wr


def _sigmoid(z: np.ndarray) -> np.ndarray:
    z = np.clip(z, -30.0, 30.0)
    return 1.0 / (1.0 + np.exp(-z))


def _fit_irls_logistic(
    X: np.ndarray,
    y: np.ndarray,
    l2_reg: float = 0.5,
    max_iter: int = 30,
) -> tuple[np.ndarray, np.ndarray]:
    """Iteratively Reweighted Least Squares (Newton-Raphson) with L2 penalty (no penalty on intercept)."""
    n, p = X.shape
    beta = np.zeros(p, dtype=float)
    reg = np.eye(p, dtype=float) * float(l2_reg)
    reg[0, 0] = 0.0  # never regularize intercept
    H = np.eye(p, dtype=float)
    for _ in range(max_iter):
        eta = X @ beta
        mu = _sigmoid(eta)
        w = np.clip(mu * (1.0 - mu), 1e-6, 0.25)
        grad = X.T @ (y - mu) - reg @ beta
        H = (X.T * w) @ X + reg + 1e-6 * np.eye(p)
        try:
            step = np.linalg.solve(H, grad)
        except np.linalg.LinAlgError:
            break
        beta = beta + step
        if float(np.max(np.abs(step))) < 1e-7:
            break
    try:
        cov = np.linalg.inv(H)
        se = np.sqrt(np.clip(np.diag(cov), 1e-12, None))
    except np.linalg.LinAlgError:
        se = np.full(p, float("nan"))
    return beta, se


def _roc_auc(y_true: np.ndarray, y_prob: np.ndarray) -> tuple[float, list[list[float]]]:
    """Exact rank-based AUC (Mann-Whitney U) + sampled ROC curve coordinates."""
    y_true = y_true.astype(int)
    pos = int(y_true.sum())
    neg = int(len(y_true) - pos)
    if pos == 0 or neg == 0:
        return 0.5, [[0.0, 0.0], [1.0, 1.0]]
    order = np.argsort(-y_prob)
    ys = y_true[order]
    tps = np.cumsum(ys)
    fps = np.cumsum(1 - ys)
    tpr = np.concatenate(([0.0], tps / pos, [1.0]))
    fpr = np.concatenate(([0.0], fps / neg, [1.0]))
    auc = float(np.trapezoid(tpr, fpr)) if hasattr(np, "trapezoid") else float(np.trapz(tpr, fpr))
    # Subsample up to 45 clean points for plotting
    idx = np.linspace(0, len(tpr) - 1, min(45, len(tpr))).astype(int)
    curve = [[round(float(fpr[i]), 3), round(float(tpr[i]), 3)] for i in sorted(set(idx.tolist()))]
    return round(auc, 4), curve


def _signed_party_margin(row_party: str, row_runner: str, margin_pct: float | None, target: str) -> float | None:
    """Positive when target party won, negative when target party was runner-up, None otherwise."""
    if margin_pct is None or math.isnan(float(margin_pct)):
        return None
    mp = float(margin_pct)
    if row_party == target:
        return mp
    if row_runner == target:
        return -mp
    return None


def _build_panel(base_df: pd.DataFrame, hist_2018: dict[int, dict], cand_2023: dict[int, dict]) -> pd.DataFrame:
    rows = []
    for r in base_df.itertuples():
        ac = int(r.ac_no)
        h18 = hist_2018.get(ac, {})
        c23 = cand_2023.get(ac, {})
        w18 = h18.get("winner_2018", "")
        ru18 = h18.get("runner_up_2018", "")
        mp18 = h18.get("margin_pct_2018")
        w23 = r.winner
        ru23 = r.runner_up
        w23_pct = c23.get("winner_pct")
        ru23_pct = c23.get("runner_up_pct")
        true_mp23 = (float(w23_pct) - float(ru23_pct)) if (w23_pct is not None and ru23_pct is not None) else float(r.top2_margin_pct)

        # BJP signed margin swing (only where BJP placed top-2 in both 2018 & 2023)
        b18 = _signed_party_margin(w18, ru18, mp18, "BJP")
        b23 = _signed_party_margin(w23, ru23, true_mp23, "BJP")
        inc18 = _signed_party_margin(w18, ru18, mp18, "Congress")
        inc23 = _signed_party_margin(w23, ru23, true_mp23, "Congress")
        jds18 = _signed_party_margin(w18, ru18, mp18, "JD(S)")
        jds23 = _signed_party_margin(w23, ru23, true_mp23, "JD(S)")

        # Congress vs BJP+JD(S) proxy: positive = INC lead, negative = BJP/JDS lead
        opp_lead_18 = (float(mp18) if w18 == "Congress" else -float(mp18)) if (mp18 is not None and w18 in ("Congress", "BJP", "JD(S)")) else None
        opp_lead_23 = true_mp23 if w23 == "Congress" else (-true_mp23 if w23 in ("BJP", "JD(S)") else None)
        alliance_swing = (-(opp_lead_23 - opp_lead_18)) if (opp_lead_18 is not None and opp_lead_23 is not None) else None

        rows.append(
            {
                "ac_no": ac,
                "constituency": r.constituency,
                "district": r.district,
                "region": r.region,
                "winner_2018": w18,
                "runner_up_2018": ru18,
                "margin_pct_2018": float(mp18) if mp18 is not None else np.nan,
                "winner_2023": w23,
                "runner_up_2023": ru23,
                "margin_pct_2023": true_mp23,
                "turnout_2023": float(c23["turnout_pct"]) if c23.get("turnout_pct") is not None else np.nan,
                "others_2023": float(c23["others_pct"]) if c23.get("others_pct") is not None else np.nan,
                "inc_won_2018": int(w18 == "Congress"),
                "bjp_won_2018": int(w18 == "BJP"),
                "jds_won_2018": int(w18 == "JD(S)"),
                "inc_won_2023": int(w23 == "Congress"),
                "bjp_won_2023": int(w23 == "BJP"),
                "alliance_won_2018": int(w18 in ("BJP", "JD(S)")),
                "alliance_won_2023": int(w23 in ("BJP", "JD(S)")),
                "signed_alliance_2018": (-opp_lead_18) if opp_lead_18 is not None else np.nan,
                "bjp_swing": (b23 - b18) if (b18 is not None and b23 is not None) else np.nan,
                "inc_swing": (inc23 - inc18) if (inc18 is not None and inc23 is not None) else np.nan,
                "jds_swing": (jds23 - jds18) if (jds18 is not None and jds23 is not None) else np.nan,
                "alliance_swing": alliance_swing if alliance_swing is not None else np.nan,
                "flipped": int(w18 != w23),
                "name_changed": int(str(h18.get("winner_name_2018", "")).strip().lower() != str(c23.get("winner_name", "")).strip().lower()),
            }
        )
    return pd.DataFrame(rows)


def run_empirical_calibration(
    base_df: pd.DataFrame,
    hist_2018: dict[int, dict],
    cand_2023: dict[int, dict],
) -> dict:
    """Compute full 2018 -> 2023 empirical calibration & LORO CV evaluation."""
    pdf = _build_panel(base_df, hist_2018, cand_2023)

    # 1. Exact retention / anti-incumbency rates by 2018 winning party
    retention = []
    for party in ("BJP", "Congress", "JD(S)"):
        sub = pdf[pdf["winner_2018"] == party]
        if sub.empty:
            continue
        held = int((sub["winner_2023"] == party).sum())
        lost = int(len(sub) - held)
        sw_col = "bjp_swing" if party == "BJP" else ("inc_swing" if party == "Congress" else "jds_swing")
        avg_sw = sub[sw_col].dropna()
        retention.append(
            {
                "party": party,
                "seats_2018": int(len(sub)),
                "held_2023": held,
                "lost_2023": lost,
                "retention_pct": round(100.0 * held / len(sub), 1),
                "mean_swing_pts": round(float(avg_sw.mean()), 2) if not avg_sw.empty else None,
                "paired_n": int(len(avg_sw)),
            }
        )

    # 2. One-way ANOVA Variance Components on 2018 -> 2023 alliance margin swing
    valid_sw = pdf.dropna(subset=["alliance_swing"]).copy()
    overall_mean = float(valid_sw["alliance_swing"].mean()) if not valid_sw.empty else 0.0
    overall_sd = float(valid_sw["alliance_swing"].std(ddof=1)) if len(valid_sw) > 1 else 0.0
    groups = [g["alliance_swing"].to_numpy() for _, g in valid_sw.groupby("region") if len(g) >= 2]
    k = len(groups)
    n_tot = int(sum(len(g) for g in groups))
    if k >= 2 and n_tot > k:
        ss_between = sum(len(g) * (float(g.mean()) - overall_mean) ** 2 for g in groups)
        ss_within = sum(float(np.sum((g - float(g.mean())) ** 2)) for g in groups)
        ms_between = ss_between / (k - 1)
        ms_within = ss_within / (n_tot - k)
        n_bar = (n_tot - sum(len(g) ** 2 for g in groups) / n_tot) / (k - 1)
        var_region = max(0.0, (ms_between - ms_within) / max(1e-6, n_bar))
        var_seat = max(1e-6, ms_within)
        icc = var_region / (var_region + var_seat)
    else:
        var_region, var_seat, icc = 0.0, overall_sd ** 2, 0.0

    # Regional mean swings & volatility
    reg_stats = []
    for rg in wr.REGIONS:
        rname = rg["name"]
        sub = valid_sw[valid_sw["region"] == rname]
        all_sub = pdf[pdf["region"] == rname]
        reg_stats.append(
            {
                "region": rname,
                "seats": int(len(all_sub)),
                "paired_n": int(len(sub)),
                "mean_alliance_swing": round(float(sub["alliance_swing"].mean()), 2) if not sub.empty else 0.0,
                "sd_alliance_swing": round(float(sub["alliance_swing"].std(ddof=1)), 2) if len(sub) > 1 else 0.0,
                "flip_rate_pct": round(100.0 * float(all_sub["flipped"].mean()), 1) if not all_sub.empty else 0.0,
            }
        )

    # 3. IRLS L2-Logistic Regression predicting 2023 Alliance (BJP/JD(S)) Win from 2018 observables
    # Features: [intercept, signed_alliance_2018, bjp_won_2018, jds_won_2018, abs_margin_2018, turnout_2023_c, others_2023_c]
    # Note: strictly 2018-only model for leak-free forecasting evaluation!
    model_df = pdf.dropna(subset=["signed_alliance_2018", "margin_pct_2018"]).copy()
    feat_names = [
        ("Intercept", "const"),
        ("2018 Signed Margin (pts)", "signed_alliance_2018"),
        ("2018 BJP Incumbent", "bjp_won_2018"),
        ("2018 JD(S) Incumbent", "jds_won_2018"),
        ("2018 |Margin| (pts)", "margin_pct_2018"),
    ]
    X_raw = np.column_stack(
        [
            np.ones(len(model_df)),
            model_df["signed_alliance_2018"].to_numpy(dtype=float),
            model_df["bjp_won_2018"].to_numpy(dtype=float),
            model_df["jds_won_2018"].to_numpy(dtype=float),
            model_df["margin_pct_2018"].to_numpy(dtype=float),
        ]
    )
    y = model_df["alliance_won_2023"].to_numpy(dtype=float)

    # Standardize continuous features for numerical stability while keeping odds ratios interpretable on raw scale
    beta, se = _fit_irls_logistic(X_raw, y, l2_reg=1.0)
    coefs = []
    for i, (label, key) in enumerate(feat_names):
        b = float(beta[i])
        s = float(se[i]) if not math.isnan(float(se[i])) else 0.0
        z = (b / s) if s > 1e-9 else 0.0
        or_val = math.exp(max(-10.0, min(10.0, b)))
        coefs.append(
            {
                "feature": label,
                "key": key,
                "beta": round(b, 4),
                "se": round(s, 4),
                "z_stat": round(z, 2),
                "odds_ratio": round(or_val, 3),
                "significant": abs(z) >= 1.96,
            }
        )

    # 4. Strict Leave-One-Region-Out (LORO) Out-of-Sample Cross-Validation
    oof_probs = np.zeros(len(model_df), dtype=float)
    reg_arr = model_df["region"].to_numpy()
    fold_metrics = []
    for rname in sorted(set(reg_arr.tolist())):
        test_m = reg_arr == rname
        train_m = ~test_m
        b_f, _ = _fit_irls_logistic(X_raw[train_m], y[train_m], l2_reg=1.0)
        p_f = np.clip(_sigmoid(X_raw[test_m] @ b_f), 1e-4, 1.0 - 1e-4)
        oof_probs[test_m] = p_f
        yt = y[test_m]
        fold_metrics.append(
            {
                "region": rname,
                "n": int(test_m.sum()),
                "acc_pct": round(100.0 * float(np.mean((p_f >= 0.5) == (yt == 1))), 1),
                "brier": round(float(np.mean((p_f - yt) ** 2)), 4),
            }
        )

    auc, roc_curve = _roc_auc(y, oof_probs)
    p_clip = np.clip(oof_probs, 1e-4, 1.0 - 1e-4)
    cv_acc = round(100.0 * float(np.mean((p_clip >= 0.5) == (y == 1))), 1)
    cv_brier = round(float(np.mean((p_clip - y) ** 2)), 4)
    cv_logloss = round(float(-np.mean(y * np.log(p_clip) + (1.0 - y) * np.log(1.0 - p_clip))), 4)
    # Baseline (always predict global rate) for fair skill score comparison (Brier Skill Score)
    base_rate = float(np.mean(y))
    brier_clim = float(np.mean((base_rate - y) ** 2))
    bss = round(1.0 - (cv_brier / max(1e-9, brier_clim)), 3)

    # 5. Biggest 2018 -> 2023 Swing Outliers (defections, waves, seat realignments)
    sw_sorted = valid_sw.sort_values("alliance_swing")
    outliers = pd.concat([sw_sorted.head(8), sw_sorted.tail(8)]).drop_duplicates("ac_no")
    outlier_rows = [
        {
            "ac_no": int(r.ac_no),
            "constituency": r.constituency,
            "region": r.region,
            "winner_2018": r.winner_2018,
            "winner_2023": r.winner_2023,
            "margin_2018": round(float(r.margin_pct_2018), 1),
            "margin_2023": round(float(r.margin_pct_2023), 1),
            "alliance_swing": round(float(r.alliance_swing), 1),
            "candidate_changed": bool(r.name_changed),
        }
        for r in outliers.itertuples()
    ]

    # 6. Empirical Seat Elasticity (how many seats flip per 1 pt uniform shift around 2023 baseline)
    sw_base = int(wr.apply_swing(base_df, 0.0, False)["projected_ours"].sum())
    sw_p2 = int(wr.apply_swing(base_df, 2.0, False)["projected_ours"].sum())
    sw_m2 = int(wr.apply_swing(base_df, -2.0, False)["projected_ours"].sum())
    elasticity = round((sw_p2 - sw_m2) / 4.0, 2)

    return {
        "n_paired": int(len(valid_sw)),
        "n_modeled": int(len(model_df)),
        "note": "Model uses strictly 2018 observables to predict 2023 BJP/JD(S) vs INC outcome (leak-free LORO CV). In 2018 BJP & JD(S) ran separately, so alliance metrics are counterfactual composites.",
        "variance_components": {
            "mean_alliance_swing_pts": round(overall_mean, 2),
            "total_sd_pts": round(overall_sd, 2),
            "sigma_region_pts": round(math.sqrt(var_region), 2),
            "sigma_seat_pts": round(math.sqrt(var_seat), 2),
            "icc": round(icc, 3),
            "recommended_rho": round(max(0.15, min(0.85, icc)), 2),
            "elasticity_seats_per_pt": elasticity,
        },
        "retention": retention,
        "regional": reg_stats,
        "logistic": {
            "coefs": coefs,
            "loro_auc": auc,
            "loro_acc_pct": cv_acc,
            "loro_brier": cv_brier,
            "baseline_brier": round(brier_clim, 4),
            "brier_skill_score": bss,
            "loro_logloss": cv_logloss,
            "roc_curve": roc_curve,
            "folds": fold_metrics,
        },
        "outliers": outlier_rows,
    }
