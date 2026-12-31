"""Quantitative election modeling, resource optimization, and news NLP engine.

Pure NumPy + Pandas implementation (zero extra dependencies) powering:
1. Correlated hierarchical Monte Carlo (Cholesky regional covariance + asymmetric transfer)
2. Concave marginal-return campaign budget optimizer (exact water-filling solver)
3. Coalition Pareto seat-sharing frontier
4. TF-IDF story clustering, per-party aspect sentiment, z-score anomaly detection,
   and issue-party co-occurrence graph edges.
"""
from __future__ import annotations

import math
import re
from collections import Counter

import numpy as np
import pandas as pd

import war_room_data as wr

REGION_NAMES = [r["name"] for r in wr.REGIONS]


def _norm_cdf(x: np.ndarray | float) -> np.ndarray | float:
    """Fast erf-based standard normal CDF without SciPy."""
    if isinstance(x, (int, float)):
        return 0.5 * (1.0 + math.erf(float(x) / math.sqrt(2.0)))
    vec_erf = np.vectorize(math.erf, otypes=[float])
    return 0.5 * (1.0 + vec_erf(x / math.sqrt(2.0)))


def build_region_corr_matrix(rho: float) -> np.ndarray:
    """Construct a positive-definite 6x6 Karnataka regional swing correlation matrix."""
    n = len(REGION_NAMES)
    # Geographic / demographic proximity weights (0..1) between the 6 regions:
    # 0 Kittur, 1 Kalyana, 2 Central&Malnad, 3 Coast, 4 Old Mysuru, 5 Bengaluru
    prox = np.array(
        [
            [1.0, 0.72, 0.65, 0.35, 0.30, 0.32],
            [0.72, 1.0, 0.58, 0.25, 0.30, 0.28],
            [0.65, 0.58, 1.0, 0.52, 0.55, 0.42],
            [0.35, 0.25, 0.52, 1.0, 0.38, 0.45],
            [0.30, 0.30, 0.55, 0.38, 1.0, 0.68],
            [0.32, 0.28, 0.42, 0.45, 0.68, 1.0],
        ],
        dtype=float,
    )
    mat = np.eye(n) + rho * (prox - np.eye(n))
    # Ensure strict positive-definiteness via small ridge if needed
    eig_min = np.linalg.eigvalsh(mat).min()
    if eig_min <= 1e-6:
        mat += (1e-5 - eig_min) * np.eye(n)
    return mat


def run_correlated_mc(
    df: pd.DataFrame,
    swing: float = 0.0,
    inc_fatigue: float = 0.0,
    blr_delta: float = 0.0,
    rho: float = 0.6,
    state_sigma: float = 2.2,
    region_sigma: float = 2.0,
    seat_sigma: float = 3.8,
    adjust_byelections: bool = False,
    sims: int = 4000,
    seed: int = 42,
    bjp_to_jds_penalty: float = 0.0,
    jds_to_bjp_penalty: float = 0.0,
) -> dict:
    """Correlated hierarchical Monte Carlo coalition simulation."""
    work = wr.apply_swing(df, 0.0, adjust_byelections=adjust_byelections)
    n_seats = len(work)

    # Effective top-two alliance lead per seat (positive = alliance leads)
    lead = np.where(work["ours_base"], work["top2_margin_pct"], -work["top2_margin_pct"]).astype(float)
    # Third-party dominated seats require larger swing (conservative floor)
    lead = np.where(work["third_or_lower"], -np.maximum(work["top2_margin_pct"], 22.0), lead)
    # 2024 by-election win-backs: unknown 2024 margin -> conservative -3.0 baseline when adjusted
    if adjust_byelections:
        lead = np.where(work["by_election_lost_2024"], -3.0, lead)

    # Optional asymmetric vote-transfer drag modeling (applied to seats held/chased by each partner)
    partner = work["partner"].values
    transfer_drag = np.where(partner == "JD(S)", -jds_to_bjp_penalty, np.where(partner == "BJP", -bjp_to_jds_penalty, 0.0))

    # Incumbency fatigue favors challenger (positive if INC incumbent seat)
    inc_adj = np.where(work["effective_winner"] == "Congress", inc_fatigue, -0.35 * inc_fatigue)
    urban_adj = np.where(work["region"] == "Bengaluru", blr_delta, 0.0)

    # Regional Cholesky shocks
    reg_idx = work["region"].map({r: i for i, r in enumerate(REGION_NAMES)}).to_numpy()
    corr = build_region_corr_matrix(rho)
    chol = np.linalg.cholesky(corr)
    rng = np.random.default_rng(seed)

    z_reg = rng.normal(0.0, 1.0, size=(sims, len(REGION_NAMES)))
    reg_shocks = (z_reg @ chol.T) * region_sigma  # (sims, 6)
    state_shock = rng.normal(0.0, state_sigma, size=(sims, 1))
    seat_shock = rng.normal(0.0, seat_sigma, size=(sims, n_seats))

    total_shift = (
        swing
        + inc_adj[None, :]
        + urban_adj[None, :]
        + transfer_drag[None, :]
        + state_shock
        + reg_shocks[:, reg_idx]
        + seat_shock
    )
    wins_mat = (lead[None, :] + 2.0 * total_shift) > 0.0  # (sims, 224)
    totals = wins_mat.sum(axis=1)
    seat_win_prob = wins_mat.mean(axis=0)

    # Tipping-point / kingmaker leverage: P(Majority | win_i) - P(Majority | lose_i)
    maj = totals >= wr.MAJORITY
    leverage = np.zeros(n_seats)
    for i in range(n_seats):
        wi = wins_mat[:, i]
        p_w = wi.mean()
        if 0.05 <= p_w <= 0.95:
            leverage[i] = float(maj[wi].mean() - maj[~wi].mean())

    work["win_prob"] = (seat_win_prob * 100.0).round(1)
    work["leverage"] = (leverage * 100.0).round(1)
    work["effective_lead"] = lead.round(2)

    q5, q25, q50, q75, q95 = np.percentile(totals, [5, 25, 50, 75, 95]).astype(int)
    return {
        "totals": totals,
        "p_maj": float(maj.mean()),
        "p_120": float((totals >= 120).mean()),
        "p_sub90": float((totals < 90).mean()),
        "quantiles": {"p5": q5, "p25": q25, "p50": q50, "p75": q75, "p95": q95},
        "mean_seats": float(totals.mean()),
        "std_seats": float(totals.std()),
        "seat_df": work,
    }


def sensitivity_tornado(
    df: pd.DataFrame,
    base_kwargs: dict,
) -> pd.DataFrame:
    """One-at-a-time sensitivity analysis measuring Δ P(113+) for realistic lever shifts."""
    base_p = run_correlated_mc(df, sims=2000, seed=7, **base_kwargs)["p_maj"] * 100.0
    levers = [
        ("Statewide swing (±2 pts)", "swing", -2.0, +2.0),
        ("Anti-incumbency (±2 pts)", "inc_fatigue", -2.0, +2.0),
        ("Bengaluru differential (±3 pts)", "blr_delta", -3.0, +3.0),
        ("Partner transfer drag (0–3 pts)", "jds_to_bjp_penalty", 3.0, 0.0),
        ("Regional volatility (±1.5 pts)", "region_sigma", -1.5, +1.5),
        ("Seat noise (±1.5 pts)", "seat_sigma", -1.5, +1.5),
    ]
    rows = []
    for label, key, lo_d, hi_d in levers:
        bval = base_kwargs.get(key, 0.0)
        lo_kw = {**base_kwargs, key: max(0.0, bval + lo_d) if "sigma" in key or "penalty" in key else bval + lo_d}
        hi_kw = {**base_kwargs, key: max(0.0, bval + hi_d) if "sigma" in key or "penalty" in key else bval + hi_d}
        p_lo = run_correlated_mc(df, sims=1600, seed=7, **lo_kw)["p_maj"] * 100.0
        p_hi = run_correlated_mc(df, sims=1600, seed=7, **hi_kw)["p_maj"] * 100.0
        rows.append(
            {
                "lever": label,
                "low_delta": round(p_lo - base_p, 1),
                "high_delta": round(p_hi - base_p, 1),
                "spread": abs(p_hi - p_lo),
            }
        )
    return pd.DataFrame(rows).sort_values("spread", ascending=True).reset_index(drop=True)


def optimize_allocation(
    seat_df: pd.DataFrame,
    total_budget_cr: float = 250.0,
    beta_pts_per_log: float = 2.8,
    sat_scale_cr: float = 1.2,
    sigma_pts: float = 6.0,
    step_cr: float = 0.5,
) -> dict:
    """Concave marginal-return greedy water-filling campaign budget optimizer.

    Response per seat: P_i(x_i) = Phi((lead_i + beta * ln(1 + x_i / c)) / sigma)
    Because each term is strictly concave in x_i >= 0, incremental greedy allocation
    converges tightly to the global optimum across all 224 seats.
    """
    lead = seat_df["effective_lead"].to_numpy(dtype=float)
    n = len(lead)
    alloc = np.zeros(n, dtype=float)
    step = float(step_cr)
    n_steps = int(round(total_budget_cr / step))

    def prob_vec(x: np.ndarray) -> np.ndarray:
        eff = lead + beta_pts_per_log * np.log1p(x / sat_scale_cr)
        return _norm_cdf(eff / sigma_pts)

    cur_p = prob_vec(alloc)
    next_p = prob_vec(alloc + step)
    gains = next_p - cur_p

    frontier_x, frontier_y = [0.0], [float(cur_p.sum())]
    sample_every = max(1, n_steps // 25)

    for s in range(1, n_steps + 1):
        best_i = int(np.argmax(gains))
        alloc[best_i] += step
        cur_p[best_i] = next_p[best_i]
        next_p[best_i] = _norm_cdf((lead[best_i] + beta_pts_per_log * math.log1p((alloc[best_i] + step) / sat_scale_cr)) / sigma_pts)
        gains[best_i] = next_p[best_i] - cur_p[best_i]
        if s % sample_every == 0 or s == n_steps:
            frontier_x.append(round(s * step, 1))
            frontier_y.append(round(float(cur_p.sum()), 2))

    # Baselines for comparison
    base_p = prob_vec(np.zeros(n))
    eq_alloc = np.full(n, total_budget_cr / n)
    eq_p = prob_vec(eq_alloc)

    # Tier-weighted baseline (matches War Room effort weights)
    tier_w = seat_df["effective_tier_key"].map(lambda k: wr.TIERS[k]["effort_pct"]).to_numpy(dtype=float)
    tier_counts = seat_df.groupby("effective_tier_key")["ac_no"].transform("count").to_numpy(dtype=float)
    per_seat_w = np.where(tier_counts > 0, tier_w / tier_counts, 0.0)
    tier_alloc = total_budget_cr * (per_seat_w / (per_seat_w.sum() or 1.0))
    tier_p = prob_vec(tier_alloc)

    out = seat_df[["ac_no", "constituency", "region", "effective_winner", "effective_tier_label", "partner", "effective_lead"]].copy()
    out["alloc_cr"] = alloc.round(2)
    out["base_prob"] = (base_p * 100.0).round(1)
    out["opt_prob"] = (cur_p * 100.0).round(1)
    out["lift_pts"] = (out["opt_prob"] - out["base_prob"]).round(1)
    out["roi_per_cr"] = np.where(out["alloc_cr"] > 0, (out["lift_pts"] / out["alloc_cr"]).round(2), 0.0)

    return {
        "table": out.sort_values("alloc_cr", ascending=False).reset_index(drop=True),
        "exp_zero": float(base_p.sum()),
        "exp_equal": float(eq_p.sum()),
        "exp_tier": float(tier_p.sum()),
        "exp_optimal": float(cur_p.sum()),
        "frontier": pd.DataFrame({"budget_cr": frontier_x, "expected_seats": frontier_y}),
        "seats_funded": int((alloc > 0).sum()),
    }


def pareto_seat_sharing(df: pd.DataFrame, adjust_byelections: bool = False, swing: float = 0.0) -> pd.DataFrame:
    """Evaluate expected coalition seats across JD(S) target allocations 46..90."""
    work = wr.apply_swing(df, 0.0, adjust_byelections=adjust_byelections)
    base_jds = int((work["partner"] == "JD(S)").sum())
    rows = []
    for target in range(base_jds, 91, 2):
        extra = target - base_jds
        # Swapping weak BJP losses -> JD(S) improves Old Mysuru transfer modestly;
        # over-swapping into BJP strongholds incurs rising transfer friction
        local_bonus = min(extra, 18) * 0.04
        over_penalty = max(0, extra - 18) * 0.09
        eff_drag = over_penalty - local_bonus
        res = run_correlated_mc(
            df,
            swing=swing,
            bjp_to_jds_penalty=max(0.0, eff_drag),
            jds_to_bjp_penalty=max(0.0, -eff_drag * 0.4),
            adjust_byelections=adjust_byelections,
            sims=1200,
            seed=11,
        )
        rows.append(
            {
                "jds_seats": target,
                "bjp_seats": 224 - target,
                "expected_wins": round(res["mean_seats"], 1),
                "p_majority": round(res["p_maj"] * 100.0, 1),
            }
        )
    return pd.DataFrame(rows)


# ---- News Intelligence NLP (pure Python/NumPy: TF-IDF clustering, aspect sentiment, z-scores) ----
_STOP = {
    "the", "and", "for", "that", "this", "with", "from", "have", "will", "into", "over", "after",
    "amid", "says", "said", "over", "about", "karnataka", "bengaluru", "india", "news", "times",
    "hindu", "deccan", "herald", "express", "indian", "today", "report", "govt", "government",
    "state", "chief", "minister", "cm", "mla", "new", "more", "than", "also", "been", "were",
}
_NEG_WORDS = {
    "protest", "scam", "corrupt", "corruption", "crisis", "shortage", "hike", "delay", "fail",
    "failed", "loss", "drought", "hit", "slams", "slam", "attacks", "attack", "accuses", "blame",
    "blames", "angry", "outrage", "pothole", "scandal", "bribe", "unpaid", "cuts", "cut", "deficit",
    "row", "clash", "allegation", "allegations", "fraud", "arrest", "probe", "warning", "debt",
    "ಬರ", "ಹಗರಣ", "ಭ್ರಷ್ಟಾಚಾರ", "ಪ್ರತಿಭಟನೆ", "ಬೆಲೆ", "ಸಂಕಷ್ಟ",
}
_POS_WORDS = {
    "launch", "launches", "approved", "approves", "relief", "boost", "growth", "win", "wins",
    "support", "promise", "welfare", "free", "jobs", "hiring", "grant", "fund", "funds", "award",
    "success", "milestone", "upgrade", "inaugurates", "opens", "record", "surplus", "benefit",
    "ಪರಿಹಾರ", "ಯೋಜನೆ", "ನೇಮಕಾತಿ", "ಅಭಿವೃದ್ಧಿ", "ಗೆಲುವು",
}
_PARTY_PATTERNS = {
    "INC": ("congress", "siddaramaiah", "shivakumar", "inc", "dk ", "ಕಾಂಗ್ರೆಸ್"),
    "BJP": ("bjp", "vijayendra", "ashoka", "yediyurappa", "nda", "ಬಿಜೆಪಿ"),
    "JDS": ("jds", "jd(s)", "kumaraswamy", "hd ", "ಜೆಡಿಎಸ್"),
}


def _tokenize(text: str) -> list[str]:
    cleaned = re.sub(r"\s*[-|–]\s*[^-|–]+$", "", str(text))  # strip publisher suffix
    words = re.findall(r"[a-zA-Z\u0C80-\u0CFF]{3,}", cleaned.lower())
    return [w for w in words if w not in _STOP]


def cluster_stories(df: pd.DataFrame, sim_threshold: float = 0.38) -> pd.DataFrame:
    """Cluster duplicate/related news headlines via TF-IDF cosine similarity."""
    if df.empty:
        return pd.DataFrame(columns=["cluster_id", "lead_headline", "articles", "sources", "issues", "sample_url"])
    sample = df.sort_values("when", ascending=False).head(150).reset_index(drop=True)
    docs = [_tokenize(t) for t in sample["shown"].fillna("")]
    n = len(docs)
    df_counts = Counter()
    for d in docs:
        for w in set(d):
            df_counts[w] += 1
    vocab = [w for w, c in df_counts.items() if c >= 2 or len(docs) < 20]
    w2i = {w: i for i, w in enumerate(vocab)}
    if not w2i:
        return pd.DataFrame(
            [
                {
                    "cluster_id": i + 1,
                    "lead_headline": sample.at[i, "shown"][:120],
                    "articles": 1,
                    "sources": sample.at[i, "source"],
                    "issues": sample.at[i, "issues"],
                    "sample_url": sample.at[i, "url"],
                }
                for i in range(min(20, n))
            ]
        )

    mat = np.zeros((n, len(w2i)), dtype=float)
    for i, d in enumerate(docs):
        if not d:
            continue
        tf = Counter(d)
        for w, cnt in tf.items():
            if w in w2i:
                mat[i, w2i[w]] = (1.0 + math.log(cnt)) * math.log((n + 1.0) / (df_counts[w] + 1.0))
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    mat = mat / norms
    sim = mat @ mat.T

    assigned = np.full(n, -1, dtype=int)
    cid = 0
    clusters = []
    for i in range(n):
        if assigned[i] != -1:
            continue
        members = [i]
        assigned[i] = cid
        for j in range(i + 1, n):
            if assigned[j] == -1 and sim[i, j] >= sim_threshold:
                assigned[j] = cid
                members.append(j)
        sub = sample.iloc[members]
        iss = sub["issues"].fillna("").str.split(",").explode()
        top_iss = ", ".join(iss[iss != ""].value_counts().head(3).index.tolist())
        clusters.append(
            {
                "cluster_id": cid + 1,
                "lead_headline": sub.iloc[0]["shown"][:130],
                "articles": len(members),
                "sources": ", ".join(sorted(sub["source"].unique())),
                "issues": top_iss or "untagged",
                "sample_url": sub.iloc[0]["url"],
            }
        )
        cid += 1
    return pd.DataFrame(clusters).sort_values("articles", ascending=False).reset_index(drop=True)


def party_aspect_sentiment(df: pd.DataFrame) -> pd.DataFrame:
    """Compute lexicon-based aspect sentiment independently for each mentioned party."""
    scores: dict[str, list[float]] = {"INC": [], "BJP": [], "JDS": []}
    for text in df["shown"].fillna(""):
        low = text.lower()
        tokens = _tokenize(low)
        if not tokens:
            continue
        neg_hits = sum(1 for w in tokens if w in _NEG_WORDS)
        pos_hits = sum(1 for w in tokens if w in _POS_WORDS)
        if neg_hits == 0 and pos_hits == 0:
            raw_score = 0.0
        else:
            raw_score = (pos_hits - neg_hits) / float(pos_hits + neg_hits)
        for p, kws in _PARTY_PATTERNS.items():
            if any(k in low for k in kws):
                # Local window refinement around first keyword occurrence
                pos = min((low.find(k) for k in kws if k in low), default=0)
                win_toks = _tokenize(low[max(0, pos - 45) : pos + 55])
                wn = sum(1 for w in win_toks if w in _NEG_WORDS)
                wp = sum(1 for w in win_toks if w in _POS_WORDS)
                s = ((wp - wn) / float(wp + wn)) if (wn + wp) > 0 else raw_score
                scores[p].append(s)

    rows = []
    for p, vals in scores.items():
        arr = np.array(vals) if vals else np.array([0.0])
        rows.append(
            {
                "party": p,
                "mentions": len(vals),
                "mean_sentiment": round(float(arr.mean()), 3) if vals else 0.0,
                "positive_pct": round(100.0 * float((arr > 0.1).mean()), 1) if vals else 0.0,
                "neutral_pct": round(100.0 * float((np.abs(arr) <= 0.1).mean()), 1) if vals else 0.0,
                "critical_pct": round(100.0 * float((arr < -0.1).mean()), 1) if vals else 0.0,
            }
        )
    return pd.DataFrame(rows)


def zscore_anomalies(df: pd.DataFrame) -> pd.DataFrame:
    """Compute issue daily mention rate and z-score relative to prior days in dataset."""
    if df.empty:
        return pd.DataFrame(columns=["issue", "today", "mean_prior", "std_prior", "z_score", "status"])
    work = df.dropna(subset=["when"]).copy()
    work["day"] = work["when"].dt.floor("D")
    long = work.assign(issue=work["issues"].fillna("").str.split(",")).explode("issue")
    long = long[long["issue"].fillna("") != ""]
    if long.empty:
        return pd.DataFrame(columns=["issue", "today", "mean_prior", "std_prior", "z_score", "status"])
    piv = long.groupby(["day", "issue"]).size().unstack(fill_value=0).sort_index()
    latest_day = piv.index.max()
    rows = []
    for col in piv.columns:
        today = float(piv.loc[latest_day, col])
        prior = piv.loc[piv.index < latest_day, col].to_numpy(dtype=float)
        if len(prior) == 0:
            mu, sd, z = 0.0, 0.0, float("nan")
        else:
            mu = float(prior.mean())
            sd = float(prior.std())
            z = (today - mu) / (sd if sd > 0.5 else 1.0)
        status = "Surge (z ≥ 2)" if (not math.isnan(z) and z >= 2.0) else ("Elevated" if (not math.isnan(z) and z >= 1.0) else ("Baseline building" if math.isnan(z) else "Normal"))
        rows.append(
            {
                "issue": col,
                "today": int(today),
                "mean_prior": round(mu, 1),
                "std_prior": round(sd, 1),
                "z_score": round(z, 2) if not math.isnan(z) else None,
                "status": status,
            }
        )
    return pd.DataFrame(rows).sort_values("today", ascending=False).reset_index(drop=True)


def build_cooccurrence_graph(df: pd.DataFrame) -> tuple[list[dict], list[dict]]:
    """Build ECharts graph nodes and weighted co-occurrence links across issues & parties."""
    node_counts = Counter()
    edge_counts = Counter()
    for r in df.itertuples():
        tags = []
        for iss in str(r.issues or "").split(","):
            if iss:
                tags.append(("issue", iss))
        for pt in str(r.parties or "").split(","):
            if pt:
                tags.append(("party", pt))
        tags = sorted(set(tags))
        for t in tags:
            node_counts[t] += 1
        for i in range(len(tags)):
            for j in range(i + 1, len(tags)):
                edge_counts[(tags[i], tags[j])] += 1

    if not node_counts:
        return [], []
    p_colors = {"INC": "#2563EB", "BJP": "#EA580C", "JDS": "#059669"}
    i_colors = {
        "drought": "#EA580C",
        "water": "#0284C7",
        "jobs_recruitment": "#7C3AED",
        "price_rise": "#E11D48",
        "roads_bengaluru": "#D97706",
        "corruption": "#991B1B",
        "guarantees": "#059669",
        "alliance": "#2563EB",
    }
    max_n = max(node_counts.values())
    nodes = []
    for (kind, name), cnt in node_counts.items():
        clr = p_colors.get(name, "#2563EB") if kind == "party" else i_colors.get(name, "#64748B")
        nodes.append(
            {
                "name": name.replace("_", " "),
                "category": 0 if kind == "party" else 1,
                "value": int(cnt),
                "symbolSize": 22 + 34 * math.sqrt(cnt / max_n),
                "itemStyle": {"color": clr},
            }
        )
    max_e = max(edge_counts.values()) if edge_counts else 1
    links = [
        {
            "source": a[1].replace("_", " "),
            "target": b[1].replace("_", " "),
            "value": int(w),
            "lineStyle": {"width": 1.2 + 5.5 * (w / max_e), "opacity": 0.65},
        }
        for (a, b), w in edge_counts.items()
        if w >= 2 or len(edge_counts) <= 15
    ]
    return nodes, links
