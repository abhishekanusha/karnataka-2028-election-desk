"""Standalone REST API + SPA server for the Karnataka 2028 Command Center.

Reuses war_room_data, geo_data, quant_engine, insights, and tracker.db directly
from karnataka-tracker-v3. Run with:
    py -3 server.py
"""
from __future__ import annotations

import csv
import io
import json
import os
import sqlite3
import sys
import threading
import time
from collections import Counter, defaultdict, deque
from contextlib import contextmanager
from datetime import datetime, timezone
import uuid

import numpy as np
import pandas as pd
import uvicorn
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.gzip import GZipMiddleware
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, PlainTextResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

LOCAL_CORE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "core")
CORE_DIR = LOCAL_CORE if os.path.isdir(LOCAL_CORE) else r"C:\Users\user\.gemini\antigravity\scratch\karnataka-tracker-v3"
if CORE_DIR not in sys.path:
    sys.path.insert(0, CORE_DIR)

import bayesian_engine as be  # noqa: E402
import calibration_engine as ce  # noqa: E402
import geo_data  # noqa: E402
import news_pipeline  # noqa: E402
import quant_engine as qe  # noqa: E402
import war_room_data as wr  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(HERE, "static")
DB_PATH = news_pipeline.DB_PATH
SPENDING_CSV = os.path.join(CORE_DIR, "spending.csv")

BASE_DF = geo_data.attach_geo(wr.load_war_room_seats())


def _load_candidates_map() -> dict[int, dict]:
    c_path = os.path.join(CORE_DIR, "candidates_2023.json")
    if not os.path.exists(c_path):
        c_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "core", "candidates_2023.json")
    if not os.path.exists(c_path):
        return {}
    try:
        with open(c_path, encoding="utf-8") as f:
            raw = json.load(f)
        return {int(k): v for k, v in raw.get("seats", {}).items()}
    except Exception:
        return {}


CANDIDATES_MAP = _load_candidates_map()


def _load_geo_meta() -> tuple[str | None, str | None, dict[int, dict]]:
    ac_path = os.path.join(CORE_DIR, "karnataka_ac.geojson")
    d_path = os.path.join(CORE_DIR, "karnataka_districts.geojson")
    meta: dict[int, dict] = {}
    if os.path.exists(ac_path):
        try:
            with open(ac_path, encoding="utf-8") as f:
                gj = json.load(f)
            for feat in gj.get("features", []):
                pr = feat.get("properties") or {}
                ac = pr.get("ac_no")
                if ac is not None:
                    meta[int(ac)] = {
                        "pc_no": pr.get("pc_no"),
                        "pc_name": pr.get("pc_name") or "",
                        "area_sqkm": pr.get("area_sqkm"),
                    }
        except Exception:
            pass
    return (ac_path if os.path.exists(ac_path) else None), (d_path if os.path.exists(d_path) else None), meta


AC_GEOJSON_PATH, DIST_GEOJSON_PATH, GEO_META_MAP = _load_geo_meta()


def _load_history_2018() -> dict[int, dict]:
    h_path = os.path.join(CORE_DIR, "history_2018.json")
    if not os.path.exists(h_path):
        h_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "core", "history_2018.json")
    if not os.path.exists(h_path):
        return {}
    try:
        with open(h_path, encoding="utf-8") as f:
            raw = json.load(f)
        return {int(k): v for k, v in raw.get("seats", {}).items()}
    except Exception:
        return {}


HISTORY_2018_MAP = _load_history_2018()


def _ensure_ops_tables() -> None:
    parent = os.path.dirname(DB_PATH)
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    try:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(
            """CREATE TABLE IF NOT EXISTS field_notes(
                ac_no INTEGER PRIMARY KEY,
                status TEXT DEFAULT 'Scouting',
                readiness INTEGER DEFAULT 5,
                booth_cov_pct REAL DEFAULT 0,
                caste_note TEXT DEFAULT '',
                owner TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                updated_at TEXT
            )"""
        )
        conn.commit()
    finally:
        conn.close()


_ensure_ops_tables()

# Production in-memory TTL cache + rolling latency telemetry + per-route stats
_STARTED_AT = time.time()
_CACHE: dict[str, tuple[float, object]] = {}
_CACHE_LOCK = threading.Lock()
_CACHE_TTL = 60.0
_CACHE_HITS = 0
_CACHE_MISSES = 0
_LATENCIES_MS: deque[float] = deque(maxlen=500)
_ROUTE_LATENCIES: dict[str, deque[float]] = defaultdict(lambda: deque(maxlen=120))
_ROUTE_COUNTS: dict[str, int] = defaultdict(int)
_ERROR_COUNT = 0
_LAST_REFRESH_AT = 0.0
_REFRESH_COOLDOWN_S = 10.0
_MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB safety cap

# Precompute immutable baseline swing curves once at boot (avoids 82 apply_swing calls per cold miss)
_SWING_PTS = [round(-10.0 + 0.5 * i, 1) for i in range(41)]
_CURVE_2023 = [int(wr.apply_swing(BASE_DF, s, False)["projected_ours"].sum()) for s in _SWING_PTS]
_CURVE_2024 = [int(wr.apply_swing(BASE_DF, s, True)["projected_ours"].sum()) for s in _SWING_PTS]


@contextmanager
def _db():
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=5000;")
    try:
        yield conn
    finally:
        conn.close()


def _cache_get(key: str):
    global _CACHE_HITS, _CACHE_MISSES
    with _CACHE_LOCK:
        hit = _CACHE.get(key)
        if hit and (time.time() - hit[0]) < _CACHE_TTL:
            _CACHE_HITS += 1
            return hit[1]
        _CACHE_MISSES += 1
        return None


def _cache_set(key: str, val: object) -> None:
    with _CACHE_LOCK:
        if len(_CACHE) > 64:
            _CACHE.clear()
        _CACHE[key] = (time.time(), val)


def _cache_clear() -> int:
    with _CACHE_LOCK:
        n = len(_CACHE)
        _CACHE.clear()
        return n


class TimingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        global _ERROR_COUNT
        req_id = uuid.uuid4().hex[:12]
        t0 = time.perf_counter()
        resp = await call_next(request)
        ms = round((time.perf_counter() - t0) * 1000.0, 2)
        path = request.url.path
        if path.startswith("/api/"):
            _LATENCIES_MS.append(ms)
            _ROUTE_LATENCIES[path].append(ms)
            _ROUTE_COUNTS[path] += 1
            if resp.status_code >= 500:
                _ERROR_COUNT += 1
        resp.headers["X-Response-Time-Ms"] = str(ms)
        resp.headers["X-Request-ID"] = req_id
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return resp


def _safe_float(params, name: str, default: float, lo: float, hi: float) -> float:
    try:
        v = float(params.get(name, default))
    except (TypeError, ValueError):
        v = default
    return max(lo, min(hi, v))


def _safe_bool(params, name: str, default: bool = False) -> bool:
    v = str(params.get(name, str(default))).strip().lower()
    return v in ("1", "true", "yes", "on")


def _load_news_df() -> pd.DataFrame:
    if not os.path.exists(DB_PATH):
        return pd.DataFrame()
    conn = sqlite3.connect(DB_PATH)
    try:
        df = pd.read_sql("SELECT * FROM items", conn)
    except Exception:
        return pd.DataFrame()
    finally:
        conn.close()
    if df.empty:
        return df
    df["when"] = pd.to_datetime(df["published"], utc=True, errors="coerce", format="ISO8601")
    df["shown"] = np.where(df["source"] == "news", df["title"], df["text"])
    return df[df["shown"].fillna("") != ""]


def _load_budgets_map() -> dict[int, dict]:
    b_path = os.path.join(CORE_DIR, "constituency_budgets.csv")
    out: dict[int, dict] = {}
    if os.path.exists(b_path):
        try:
            bdf = pd.read_csv(b_path)
            for r in bdf.itertuples():
                ml = float(r.mlalad_allocated_cr) if pd.notna(getattr(r, "mlalad_allocated_cr", np.nan)) else 2.0
                sp = float(r.special_grant_cr) if pd.notna(getattr(r, "special_grant_cr", np.nan)) else 50.0
                used = float(r.spent_cr) if pd.notna(getattr(r, "spent_cr", np.nan)) else None
                out[int(r.ac_no)] = {"allocated_cr": round(ml + sp, 2), "spent_cr": used}
        except Exception:
            pass
    return out


async def api_health(_request: Request) -> JSONResponse:
    ndf = _load_news_df()
    return JSONResponse(
        {
            "ok": True,
            "seats": len(BASE_DF),
            "news_items": int(len(ndf)),
            "has_results_csv": os.path.exists(os.path.join(CORE_DIR, "results.csv")),
        }
    )


def _build_contestants(cinfo: dict, r) -> list[dict]:
    """Build clean deduplicated list of real 2023 contestants for a constituency."""
    party_map = {"INC": "Congress", "BJP": "BJP", "JD(S)": "JD(S)", "JDS": "JD(S)"}
    out: list[dict] = []
    seen_parties: set[str] = set()

    def _add(role: str, party: str, name: str, votes, pct, photo, wiki):
        np_name = party_map.get(party, party)
        key = (np_name or "").upper()
        if not name and not votes:
            return
        if key in seen_parties:
            return
        seen_parties.add(key)
        out.append(
            {
                "role": role,
                "party": np_name,
                "name": name or f"{np_name} Nominee",
                "votes": int(votes) if votes is not None else None,
                "pct": float(pct) if pct is not None else None,
                "photo": photo,
                "wiki": wiki,
            }
        )

    _add("2023 Winner", r.winner, cinfo.get("winner_name", ""), r.winner_votes, cinfo.get("winner_pct"), cinfo.get("winner_photo"), cinfo.get("winner_wiki"))
    _add("2023 Runner-Up", r.runner_up, cinfo.get("runner_up_name", ""), r.runner_up_votes, cinfo.get("runner_up_pct"), cinfo.get("runner_up_photo"), cinfo.get("runner_up_wiki"))
    for p_key, c_name in (cinfo.get("contested") or {}).items():
        if c_name:
            _add("2023 Nominee", p_key, c_name, None, None, None, None)
    return out


def _score_text_sentiment(text: str) -> float:
    toks = qe._tokenize(str(text).lower())
    if not toks:
        return 0.0
    pos = sum(1 for w in toks if w in qe._POS_WORDS)
    neg = sum(1 for w in toks if w in qe._NEG_WORDS)
    return ((pos - neg) / float(pos + neg)) if (pos + neg) > 0 else 0.0


def _sentiment_for_contestant(ndf: pd.DataFrame, party_df: pd.DataFrame, name: str, party: str, district: str) -> dict:
    p_norm = "INC" if party in ("Congress", "INC") else ("JDS" if party in ("JD(S)", "JDS") else party)
    if ndf.empty:
        return {"scope": "none", "mentions": 0, "mean": 0.0, "pos": 0, "neu": 0, "neg": 0, "headlines": []}
    tokens = [t.lower() for t in str(name).replace(".", " ").split() if len(t) >= 4]
    surname = tokens[-1] if tokens else ""
    full_low = str(name).lower().strip()
    direct_rows = []
    if full_low:
        for row in ndf.itertuples():
            txt = str(row.shown).lower()
            if full_low in txt or (surname and len(surname) >= 5 and surname in txt):
                direct_rows.append(row)
    if direct_rows:
        scores = [_score_text_sentiment(r.shown) for r in direct_rows]
        return {
            "scope": "direct",
            "mentions": len(direct_rows),
            "mean": round(float(np.mean(scores)), 3),
            "pos": sum(1 for s in scores if s > 0.1),
            "neu": sum(1 for s in scores if abs(s) <= 0.1),
            "neg": sum(1 for s in scores if s < -0.1),
            "headlines": [
                {"title": str(r.shown)[:145], "publisher": r.publisher, "url": r.url, "score": round(_score_text_sentiment(r.shown), 2)}
                for r in direct_rows[:4]
            ],
        }
    # Fallback strictly labeled as district+party or state party-level
    dist_rows = [row for row in ndf.itertuples() if district in (row.districts or []) and p_norm in str(row.parties or "")]
    if dist_rows:
        scores = [_score_text_sentiment(r.shown) for r in dist_rows]
        return {
            "scope": "district_party",
            "mentions": len(dist_rows),
            "mean": round(float(np.mean(scores)), 3),
            "pos": sum(1 for s in scores if s > 0.1),
            "neu": sum(1 for s in scores if abs(s) <= 0.1),
            "neg": sum(1 for s in scores if s < -0.1),
            "headlines": [
                {"title": str(r.shown)[:145], "publisher": r.publisher, "url": r.url, "score": round(_score_text_sentiment(r.shown), 2)}
                for r in dist_rows[:4]
            ],
        }
    # State party-level fallback
    prow = party_df[party_df["party"] == p_norm] if not party_df.empty else pd.DataFrame()
    if not prow.empty:
        pr = prow.iloc[0]
        return {
            "scope": "party_state",
            "mentions": int(pr["mentions"]),
            "mean": float(pr["mean_sentiment"]),
            "pos": int(round(pr["mentions"] * pr["positive_pct"] / 100.0)),
            "neu": int(round(pr["mentions"] * pr["neutral_pct"] / 100.0)),
            "neg": int(round(pr["mentions"] * pr["critical_pct"] / 100.0)),
            "headlines": [],
        }
    return {"scope": "none", "mentions": 0, "mean": 0.0, "pos": 0, "neu": 0, "neg": 0, "headlines": []}


def _load_field_notes_map() -> dict[int, dict]:
    if not os.path.exists(DB_PATH):
        return {}
    _ensure_ops_tables()
    try:
        with _db() as conn:
            rows = conn.execute(
                "SELECT ac_no, status, readiness, booth_cov_pct, caste_note, owner, notes, updated_at FROM field_notes"
            ).fetchall()
        return {
            int(r[0]): {
                "ac_no": int(r[0]), "status": r[1], "readiness": int(r[2]), "booth_cov_pct": float(r[3]),
                "caste_note": r[4] or "", "owner": r[5] or "", "notes": r[6] or "", "updated_at": r[7] or "",
            }
            for r in rows
        }
    except Exception:
        return {}


async def api_war_room(request: Request) -> JSONResponse:
    p = request.query_params
    swing = _safe_float(p, "swing", 0.0, -10.0, 10.0)
    adjust_by = _safe_bool(p, "adjust_by", False)
    ck = f"wr:{swing:.1f}:{adjust_by}"
    cached = _cache_get(ck)
    if cached is not None:
        return JSONResponse(cached)
    df = wr.apply_swing(BASE_DF, swing, adjust_byelections=adjust_by)
    req_swing, base_seats, need_seats = wr.swing_to_majority(BASE_DF, adjust_byelections=adjust_by)
    budgets = _load_budgets_map()
    fnotes = _load_field_notes_map()

    # Attach baseline win prob & leverage from fast 1500-run correlated MC
    mc = qe.run_correlated_mc(BASE_DF, swing=swing, adjust_byelections=adjust_by, sims=1500, seed=42)
    wp_map = dict(zip(mc["seat_df"]["ac_no"], mc["seat_df"]["win_prob"]))
    lv_map = dict(zip(mc["seat_df"]["ac_no"], mc["seat_df"]["leverage"]))

    seats = []
    for r in df.itertuples():
        binfo = budgets.get(int(r.ac_no), {"allocated_cr": 52.0, "spent_cr": None})
        cinfo = CANDIDATES_MAP.get(int(r.ac_no), {})
        ginfo = GEO_META_MAP.get(int(r.ac_no), {})
        h18 = HISTORY_2018_MAP.get(int(r.ac_no), {})
        w18 = h18.get("winner_2018")
        flipped_18_23 = bool(w18 and w18 != r.winner)
        flip_path = f"{w18} → {r.winner}" if flipped_18_23 else (f"Held ({r.winner})" if w18 else "")
        w_pct = cinfo.get("winner_pct")
        ru_pct = cinfo.get("runner_up_pct")
        o_pct = cinfo.get("others_pct")
        true_margin_pct = round(w_pct - ru_pct, 2) if (w_pct is not None and ru_pct is not None) else None
        enp_floor = None
        if w_pct is not None and ru_pct is not None and o_pct is not None:
            denom = (w_pct / 100.0) ** 2 + (ru_pct / 100.0) ** 2 + (o_pct / 100.0) ** 2
            enp_floor = round(1.0 / denom, 2) if denom > 0 else None
        plurality_win = bool(w_pct is not None and w_pct < 50.0)
        spoiler_risk = bool(plurality_win and o_pct is not None and o_pct >= 15.0 and true_margin_pct is not None and true_margin_pct < 10.0)
        wiki_ac_name = cinfo.get("constituency", "")
        reservation = "SC" if "(SC)" in wiki_ac_name else ("ST" if "(ST)" in wiki_ac_name else "GEN")
        seats.append(
            {
                "ac_no": int(r.ac_no),
                "name": r.constituency,
                "reservation": reservation,
                "district": r.district,
                "region": r.region,
                "region_message": r.region_message,
                "region_proof": r.region_proof,
                "winner": r.effective_winner,
                "winner_2023": r.winner,
                "winner_name": cinfo.get("winner_name", ""),
                "winner_photo": cinfo.get("winner_photo"),
                "winner_wiki": cinfo.get("winner_wiki"),
                "winner_pct": w_pct,
                "winner_votes": int(r.winner_votes),
                "runner_up": r.runner_up,
                "runner_up_name": cinfo.get("runner_up_name", ""),
                "runner_up_photo": cinfo.get("runner_up_photo"),
                "runner_up_wiki": cinfo.get("runner_up_wiki"),
                "runner_up_pct": ru_pct,
                "runner_up_votes": int(r.runner_up_votes),
                "turnout_pct": cinfo.get("turnout_pct"),
                "others_pct": o_pct,
                "pc_no": ginfo.get("pc_no"),
                "pc_name": ginfo.get("pc_name", ""),
                "area_sqkm": ginfo.get("area_sqkm"),
                "true_margin_pct": true_margin_pct,
                "enp_floor": enp_floor,
                "plurality_win": plurality_win,
                "spoiler_risk": spoiler_risk,
                "contested": cinfo.get("contested", {}),
                "contestants": _build_contestants(cinfo, r),
                "winner_2018": w18,
                "winner_name_2018": h18.get("winner_name_2018", ""),
                "winner_pct_2018": h18.get("winner_pct_2018"),
                "runner_up_2018": h18.get("runner_up_2018"),
                "margin_2018": h18.get("margin_2018"),
                "margin_pct_2018": h18.get("margin_pct_2018"),
                "flipped_18_23": flipped_18_23,
                "flip_path_18_23": flip_path,
                "vote_margin": int(r.vote_margin),
                "margin_pct": round(float(r.top2_margin_pct), 2),
                "top2_total": int(r.top2_total),
                "tier_key": r.effective_tier_key,
                "tier_label": r.effective_tier_label,
                "tier_color": wr.TIERS[r.effective_tier_key]["color"],
                "action": r.tier_action,
                "partner": r.partner,
                "ours_base": bool(r.ours_base),
                "projected_ours": bool(r.projected_ours),
                "flip_gain": bool(r.flip_gain),
                "flip_loss": bool(r.flip_loss),
                "third_or_lower": bool(r.third_or_lower),
                "by_election_lost_2024": bool(r.by_election_lost_2024),
                "by_election_note": r.by_election_note,
                "swing_status": r.swing_status,
                "win_prob": float(wp_map.get(r.ac_no, 0.0)),
                "leverage": float(lv_map.get(r.ac_no, 0.0)),
                "allocated_cr": binfo["allocated_cr"],
                "spent_cr": binfo["spent_cr"],
                "field_note": fnotes.get(int(r.ac_no)),
            }
        )

    sw_pts, curve_2023, curve_2024 = _SWING_PTS, _CURVE_2023, _CURVE_2024

    regions = []
    for rg in wr.REGIONS:
        sub = df[df["region"] == rg["name"]]
        regions.append(
            {
                "name": rg["name"],
                "color": rg["color"],
                "message": rg["message"],
                "proof": rg["proof"],
                "total": int(len(sub)),
                "held": int(sub["ours_base"].sum()),
                "projected": int(sub["projected_ours"].sum()),
                "gain": int(sub["flip_gain"].sum()),
                "win_first": int((sub["effective_tier_key"] == "first").sum()),
            }
        )

    eff_tiers = []
    for tk in wr.TIER_ORDER:
        m = wr.TIERS[tk]
        eff_tiers.append(
            {
                "key": tk,
                "label": m["label"],
                "rule": m["rule"],
                "action": m["action"],
                "effort_pct": m["effort_pct"],
                "color": m["color"],
                "seats": int((df["effective_tier_key"] == tk).sum()),
            }
        )

    payload = {
        "swing": swing,
        "adjust_by": adjust_by,
        "majority": wr.MAJORITY,
        "base_seats": base_seats,
        "need_seats": need_seats,
        "req_swing": round(req_swing, 2) if pd.notna(req_swing) else None,
        "projected_seats": int(df["projected_ours"].sum()),
        "gains": int(df["flip_gain"].sum()),
        "losses": int(df["flip_loss"].sum()),
        "p_majority": round(mc["p_maj"] * 100.0, 1),
        "news_items": int(len(_load_news_df())),
        "seats": seats,
        "regions": regions,
        "tiers": eff_tiers,
        "curve": {"swings": sw_pts, "c2023": curve_2023, "c2024": curve_2024},
        "counter_moves": wr.COUNTER_MOVES,
        "calendar": wr.CALENDAR_PHASES,
        "party_colors": wr.PARTY_COLORS,
        "sources": {
            "wiki_2023": wr.SOURCE_WIKI_2023,
            "malavalli": wr.SOURCE_MALAVALLI,
            "jds_ask": wr.SOURCE_JDS_ASK,
        },
    }
    _cache_set(ck, payload)
    return JSONResponse(payload)


async def api_quant(request: Request) -> JSONResponse:
    p = request.query_params
    kw = {
        "swing": _safe_float(p, "swing", 1.5, -8.0, 8.0),
        "inc_fatigue": _safe_float(p, "inc", 0.0, -3.0, 5.0),
        "blr_delta": _safe_float(p, "blr", 0.0, -5.0, 5.0),
        "rho": _safe_float(p, "rho", 0.6, 0.0, 0.9),
        "bjp_to_jds_penalty": _safe_float(p, "bjp_pen", 0.5, 0.0, 4.0),
        "jds_to_bjp_penalty": _safe_float(p, "jds_pen", 0.5, 0.0, 4.0),
        "adjust_byelections": _safe_bool(p, "adjust_by", True),
    }
    budget_cr = _safe_float(p, "budget", 250.0, 50.0, 800.0)

    mc = qe.run_correlated_mc(BASE_DF, sims=3000, seed=42, **kw)
    counts = pd.Series(mc["totals"]).value_counts().sort_index()
    tornado = qe.sensitivity_tornado(BASE_DF, kw)
    opt = qe.optimize_allocation(mc["seat_df"], total_budget_cr=budget_cr)
    par = qe.pareto_seat_sharing(BASE_DF, adjust_byelections=kw["adjust_byelections"], swing=kw["swing"])
    km = mc["seat_df"].sort_values("leverage", ascending=False).head(15)
    top_roi = opt["table"][opt["table"]["alloc_cr"] > 0].head(15)

    return JSONResponse(
        {
            "p_maj": round(mc["p_maj"] * 100.0, 1),
            "p_120": round(mc["p_120"] * 100.0, 1),
            "p_sub90": round(mc["p_sub90"] * 100.0, 1),
            "mean": round(mc["mean_seats"], 1),
            "std": round(mc["std_seats"], 1),
            "quantiles": {k: int(v) for k, v in mc["quantiles"].items()},
            "hist": {"x": [int(k) for k in counts.index], "y": [int(v) for v in counts.values]},
            "tornado": tornado.to_dict("records"),
            "opt": {
                "budget_cr": budget_cr,
                "exp_zero": round(opt["exp_zero"], 1),
                "exp_equal": round(opt["exp_equal"], 1),
                "exp_tier": round(opt["exp_tier"], 1),
                "exp_optimal": round(opt["exp_optimal"], 1),
                "seats_funded": int(opt["seats_funded"]),
                "frontier": opt["frontier"].to_dict("records"),
                "top_roi": top_roi[["ac_no", "constituency", "region", "partner", "alloc_cr", "base_prob", "opt_prob", "lift_pts"]].to_dict("records"),
            },
            "pareto": par.to_dict("records"),
            "kingmakers": km[["ac_no", "constituency", "region", "partner", "win_prob", "leverage"]].to_dict("records"),
        }
    )


async def api_seat_sharing(request: Request) -> JSONResponse:
    p = request.query_params
    target = int(_safe_float(p, "target", 75, 46, 90))
    strategy = p.get("strategy", "old_mysuru")
    adjust_by = _safe_bool(p, "adjust_by", False)

    df = wr.apply_swing(BASE_DF, 0.0, adjust_byelections=adjust_by)
    df["sim_partner"] = df["partner"]
    df["is_swap"] = False
    df["swap_reason"] = ""
    base_jds = int((df["partner"] == "JD(S)").sum())
    extra = max(0, target - base_jds)
    if extra > 0:
        pool = df[df["partner"] != "JD(S)"].copy()
        if strategy == "old_mysuru":
            pool["rank"] = (pool["region"] != "Old Mysuru").astype(int) * 4 + pool["ours_base"].astype(int) * 2 + (pool["partner"] == "BJP").astype(int)
            pool = pool.sort_values(["rank", "top2_margin_pct"])
        elif strategy == "weak_bjp":
            pool["rank"] = pool["ours_base"].astype(int) * 2 + (pool["partner"] == "BJP").astype(int)
            pool = pool.sort_values(["rank", "top2_margin_pct"], ascending=[True, False])
        else:
            pool["rank"] = (pool["partner"] != "To be decided").astype(int) * 2 + pool["ours_base"].astype(int)
            pool = pool.sort_values(["rank", "top2_margin_pct"])
        idx = pool.head(extra).index
        df.loc[idx, "swap_reason"] = df.loc[idx, "partner"].map(lambda o: f"From {o} ({strategy})")
        df.loc[idx, "sim_partner"] = "JD(S)"
        df.loc[idx, "is_swap"] = True

    mat = df.groupby(["region", "sim_partner"]).size().unstack(fill_value=0).reset_index()
    for c in ("BJP", "JD(S)", "To be decided"):
        if c not in mat.columns:
            mat[c] = 0
    swaps = df[df["is_swap"]].sort_values(["region", "top2_margin_pct"])
    return JSONResponse(
        {
            "target": target,
            "bjp": int((df["sim_partner"] == "BJP").sum()),
            "jds": int((df["sim_partner"] == "JD(S)").sum()),
            "open": int((df["sim_partner"] == "To be decided").sum()),
            "swaps_count": int(len(swaps)),
            "regional": mat[["region", "BJP", "JD(S)", "To be decided"]].to_dict("records"),
            "swaps": swaps[["ac_no", "constituency", "district", "region", "effective_winner", "top2_margin_pct", "partner", "sim_partner", "swap_reason"]].to_dict("records"),
        }
    )


async def api_news(request: Request) -> JSONResponse:
    sim_thr = _safe_float(request.query_params, "sim", 0.35, 0.15, 0.80)
    ck = f"news:{sim_thr:.2f}"
    cached = _cache_get(ck)
    if cached is not None:
        return JSONResponse(cached)
    payload = news_pipeline.build_full_news_intelligence(sim_thr=sim_thr)
    _cache_set(ck, payload)
    return JSONResponse(payload)


async def api_news_refresh(_request: Request) -> JSONResponse:
    global _LAST_REFRESH_AT
    with _CACHE_LOCK:
        now = time.time()
        wait = _REFRESH_COOLDOWN_S - (now - _LAST_REFRESH_AT)
        if wait > 0:
            return JSONResponse({"error": "rate_limited", "retry_after_s": round(wait, 1)}, status_code=429)
        _LAST_REFRESH_AT = now
    stats = news_pipeline.sync_live_rss()
    _cache_clear()
    return JSONResponse(stats)


async def api_seat_news(request: Request) -> JSONResponse:
    district = str(request.query_params.get("district", "")).strip()
    name = str(request.query_params.get("name", "")).strip()
    items = news_pipeline.news_for_seat(district=district, seat_name=name, limit=6)
    return JSONResponse({"items": items})


async def api_map(request: Request) -> JSONResponse:
    p = request.query_params
    swing = _safe_float(p, "swing", 0.0, -10.0, 10.0)
    adjust_by = _safe_bool(p, "adjust_by", False)
    df = wr.apply_swing(BASE_DF, swing, adjust_byelections=adjust_by)
    pts = []
    for r in df.itertuples():
        cinfo = CANDIDATES_MAP.get(int(r.ac_no), {})
        ginfo = GEO_META_MAP.get(int(r.ac_no), {})
        h18 = HISTORY_2018_MAP.get(int(r.ac_no), {})
        w18 = h18.get("winner_2018")
        pts.append(
            {
                "ac_no": int(r.ac_no),
                "name": r.constituency,
                "district": r.district,
                "region": r.region,
                "pc_no": ginfo.get("pc_no"),
                "pc_name": ginfo.get("pc_name", ""),
                "area_sqkm": ginfo.get("area_sqkm"),
                "winner_2018": w18,
                "flipped_18_23": bool(w18 and w18 != r.winner),
                "flip_path_18_23": f"{w18} → {r.winner}" if (w18 and w18 != r.winner) else (f"Held ({r.winner})" if w18 else ""),
                "lat": float(r.lat),
                "lon": float(r.lon),
                "winner": r.effective_winner,
                "winner_name": cinfo.get("winner_name", ""),
                "runner_up_name": cinfo.get("runner_up_name", ""),
                "turnout_pct": cinfo.get("turnout_pct"),
                "others_pct": cinfo.get("others_pct"),
                "true_margin_pct": round(float(cinfo["winner_pct"]) - float(cinfo["runner_up_pct"]), 2)
                if (cinfo.get("winner_pct") is not None and cinfo.get("runner_up_pct") is not None)
                else None,
                "margin_pct": round(float(r.top2_margin_pct), 2),
                "tier_key": r.effective_tier_key,
                "tier_label": r.effective_tier_label,
                "tier_color": wr.TIERS[r.effective_tier_key]["color"],
                "partner": r.partner,
                "ours_base": bool(r.ours_base),
                "flip_gain": bool(r.flip_gain),
                "flip_loss": bool(r.flip_loss),
                "swing_status": r.swing_status,
                "party_color": wr.PARTY_COLORS.get(r.effective_winner, "#64748B"),
            }
        )
    return JSONResponse({"seats": pts, "count": len(pts)})


async def api_diagnostics(request: Request) -> JSONResponse:
    rho = _safe_float(request.query_params, "rho", 0.6, 0.0, 0.9)
    corr = qe.build_region_corr_matrix(rho)
    lats = list(_LATENCIES_MS)
    p50 = round(float(np.percentile(lats, 50)), 1) if lats else 0.0
    p95 = round(float(np.percentile(lats, 95)), 1) if lats else 0.0
    db_bytes = os.path.getsize(DB_PATH) if os.path.exists(DB_PATH) else 0
    ndf = _load_news_df()
    total_cache = _CACHE_HITS + _CACHE_MISSES
    endpoints = []
    for path, dq in sorted(_ROUTE_LATENCIES.items(), key=lambda kv: _ROUTE_COUNTS[kv[0]], reverse=True):
        arr = list(dq)
        if not arr:
            continue
        endpoints.append(
            {
                "path": path,
                "count": int(_ROUTE_COUNTS[path]),
                "p50_ms": round(float(np.percentile(arr, 50)), 1),
                "p95_ms": round(float(np.percentile(arr, 95)), 1),
            }
        )
    wal_mode = "unknown"
    if os.path.exists(DB_PATH):
        try:
            conn = sqlite3.connect(DB_PATH)
            wal_mode = str(conn.execute("PRAGMA journal_mode;").fetchone()[0]).lower()
            conn.close()
        except Exception:
            wal_mode = "error"
    return JSONResponse(
        {
            "uptime_s": round(time.time() - _STARTED_AT, 1),
            "latency_p50_ms": p50,
            "latency_p95_ms": p95,
            "samples": len(lats),
            "errors_5xx": _ERROR_COUNT,
            "cache_entries": len(_CACHE),
            "cache_hits": _CACHE_HITS,
            "cache_misses": _CACHE_MISSES,
            "cache_hit_rate": round(100.0 * _CACHE_HITS / total_cache, 1) if total_cache else 0.0,
            "db_size_kb": round(db_bytes / 1024.0, 1),
            "news_rows": int(len(ndf)),
            "wal_mode": wal_mode,
            "wal_enabled": wal_mode == "wal",
            "gzip_enabled": True,
            "rate_limit_s": _REFRESH_COOLDOWN_S,
            "feeds_configured": len(news_pipeline.LIVE_FEEDS),
            "results_csv_loaded": os.path.exists(os.path.join(CORE_DIR, "results.csv")),
            "regions": qe.REGION_NAMES,
            "corr_rho": rho,
            "corr_matrix": [[round(float(v), 2) for v in row] for row in corr],
            "min_eigenvalue": round(float(np.linalg.eigvalsh(corr).min()), 4),
            "endpoints": endpoints,
        }
    )


async def api_audit(_request: Request) -> JSONResponse:
    """Real-time production data-integrity & mathematical invariant checks."""
    t0 = time.perf_counter()
    checks = []

    def _rec(name: str, ok: bool, detail: str):
        checks.append({"check": name, "status": "PASS" if ok else "FAIL", "detail": detail})

    ac_ids = sorted(BASE_DF["ac_no"].astype(int).tolist())
    _rec("Assembly IDs 1..224", ac_ids == list(range(1, 225)), f"{len(ac_ids)} seats exact")
    _rec("31 Districts Mapped", int(BASE_DF["district"].nunique()) == 31, f"{int(BASE_DF['district'].nunique())} unique districts")
    _rec("Vote Margin Non-Null", bool(BASE_DF["vote_margin"].notna().all() and BASE_DF["top2_margin_pct"].notna().all()), "0 null vote/margin rows")
    _rec("Candidate Dataset", len(CANDIDATES_MAP) == 224, f"{len(CANDIDATES_MAP)} records, {sum(1 for c in CANDIDATES_MAP.values() if c.get('winner_photo'))} winner photos")
    _rec("GeoJSON 224 Polygons", len(GEO_META_MAP) == 224, f"{len(GEO_META_MAP)} AC polygons, {len({v['pc_name'] for v in GEO_META_MAP.values() if v.get('pc_name')})} LS PCs")
    _rec("2018 History Dataset", len(HISTORY_2018_MAP) == 224, f"{len(HISTORY_2018_MAP)} seats (BJP 104 / INC 80 / JDS 37)")
    cal = ce.run_empirical_calibration(BASE_DF, HISTORY_2018_MAP, CANDIDATES_MAP)
    _rec("Empirical 2018→2023 Fit", cal["n_paired"] >= 200 and cal["logistic"]["loro_auc"] > 0.5, f"n={cal['n_paired']} · ICC={cal['variance_components']['icc']} · LORO AUC={cal['logistic']['loro_auc']}")

    min_eig = float(np.linalg.eigvalsh(qe.build_region_corr_matrix(0.6)).min())
    _rec("Covariance PD (ρ=0.6)", min_eig > 0.0, f"min λ = {min_eig:.4f}")

    wal_ok, wal_str = False, "missing"
    if os.path.exists(DB_PATH):
        try:
            conn = sqlite3.connect(DB_PATH)
            wal_str = str(conn.execute("PRAGMA journal_mode;").fetchone()[0]).lower()
            rows = int(conn.execute("SELECT COUNT(*) FROM items;").fetchone()[0])
            conn.close()
            wal_ok = wal_str == "wal" and rows > 0
            wal_str = f"mode={wal_str}, rows={rows}"
        except Exception as exc:
            wal_str = str(exc)
    _rec("SQLite WAL Store", wal_ok, wal_str)

    passed = sum(1 for c in checks if c["status"] == "PASS")
    return JSONResponse({
        "passed": passed,
        "total": len(checks),
        "all_ok": passed == len(checks),
        "duration_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        "checks": checks,
    })


async def api_metrics(_request: Request) -> PlainTextResponse:
    """Prometheus text exposition endpoint."""
    lats = list(_LATENCIES_MS)
    p50 = float(np.percentile(lats, 50)) if lats else 0.0
    p95 = float(np.percentile(lats, 95)) if lats else 0.0
    ndf = _load_news_df()
    lines = [
        "# HELP ka_uptime_seconds Server uptime in seconds.",
        "# TYPE ka_uptime_seconds gauge",
        f"ka_uptime_seconds {time.time() - _STARTED_AT:.2f}",
        "# HELP ka_api_requests_total Total API requests served.",
        "# TYPE ka_api_requests_total counter",
        f"ka_api_requests_total {sum(_ROUTE_COUNTS.values())}",
        "# HELP ka_api_errors_5xx_total Total HTTP 5xx API errors.",
        "# TYPE ka_api_errors_5xx_total counter",
        f"ka_api_errors_5xx_total {_ERROR_COUNT}",
        "# HELP ka_cache_hits_total TTL cache hits.",
        "# TYPE ka_cache_hits_total counter",
        f"ka_cache_hits_total {_CACHE_HITS}",
        "# HELP ka_cache_misses_total TTL cache misses.",
        "# TYPE ka_cache_misses_total counter",
        f"ka_cache_misses_total {_CACHE_MISSES}",
        "# HELP ka_latency_p50_ms Rolling API p50 latency in ms.",
        "# TYPE ka_latency_p50_ms gauge",
        f"ka_latency_p50_ms {p50:.2f}",
        "# HELP ka_latency_p95_ms Rolling API p95 latency in ms.",
        "# TYPE ka_latency_p95_ms gauge",
        f"ka_latency_p95_ms {p95:.2f}",
        "# HELP ka_news_items_total Live articles in SQLite store.",
        "# TYPE ka_news_items_total gauge",
        f"ka_news_items_total {len(ndf)}",
    ]
    for path, cnt in sorted(_ROUTE_COUNTS.items()):
        lines.append(f'ka_route_requests_total{{path="{path}"}} {cnt}')
    return PlainTextResponse("\n".join(lines) + "\n", media_type="text/plain; version=0.0.4")


async def api_clear_cache(_request: Request) -> JSONResponse:
    return JSONResponse({"cleared": _cache_clear(), "remaining": 0})


async def api_calibration(_request: Request) -> JSONResponse:
    cached = _cache_get("calibration:v1")
    if cached is not None:
        return JSONResponse(cached)
    payload = ce.run_empirical_calibration(BASE_DF, HISTORY_2018_MAP, CANDIDATES_MAP)
    _cache_set("calibration:v1", payload)
    return JSONResponse(payload)


async def api_openapi(_request: Request) -> JSONResponse:
    """OpenAPI 3.1.0 machine-readable API specification."""
    paths = {}
    specs = [
        ("get", "/api/health", "Liveness check and row count"),
        ("get", "/api/war-room", "224 seats, swing curve, Cholesky P(113+), regions, field notes"),
        ("get", "/api/map", "224 constituency coordinates and swing status"),
        ("get", "/api/geojson/ac", "Official 224 AC GeoJSON polygons"),
        ("get", "/api/geojson/districts", "30 pre-Vijayanagara district overlay GeoJSON"),
        ("get", "/api/history-summary", "2018→2023 seat transition matrix & Sankey flow"),
        ("get", "/api/calibration", "Empirical 2018→2023 ANOVA variance components, IRLS logistic regression & LORO CV"),
        ("get", "/api/bayesian", "Normal–Normal conjugate poll updater, LORO stress test & calibration"),
        ("get", "/api/quant", "3,000-run Cholesky MC, tornado, concave water-filling optimizer & Pareto frontier"),
        ("get", "/api/seat-sharing", "BJP–JD(S) seat-sharing swap simulator"),
        ("get", "/api/contestant-sentiment", "Candidate-level live headline sentiment & scope breakdown"),
        ("get", "/api/news", "TF-IDF clustering, aspect sentiment, anomalies, leaders & publishers"),
        ("post", "/api/news/refresh", "Pull 14 regional + Kannada RSS feeds (10s cooldown)"),
        ("get", "/api/seat-news", "Matched live headlines for constituency/district"),
        ("get", "/api/field-notes", "Read SQLite-persisted constituency field notes"),
        ("post", "/api/field-notes", "Upsert constituency field note into SQLite WAL"),
        ("post", "/api/data/upload", "Schema-validated CSV upload (5 MB cap)"),
        ("get", "/api/data-completeness", "Populated vs missing dataset ledger"),
        ("get", "/api/briefing", "Executive presentation-ready snapshot"),
        ("get", "/api/diagnostics", "Per-route p50/p95 latency, cache stats, WAL mode & correlation matrix"),
        ("get", "/api/audit", "9-point live mathematical & dataset integrity audit"),
        ("get", "/api/metrics", "Prometheus text exposition metrics"),
        ("post", "/api/ops/clear-cache", "Flush TTL cache"),
    ]
    for method, route, desc in specs:
        paths.setdefault(route, {})[method] = {"summary": desc, "responses": {"200": {"description": "OK"}}}
    return JSONResponse({
        "openapi": "3.1.0",
        "info": {"title": "Karnataka 2028 Election Intelligence API", "version": "4.0.0"},
        "paths": paths,
    })


async def api_data_completeness(_request: Request) -> JSONResponse:
    """Explicit ledger of populated vs missing/optional datasets across the desk."""
    fnotes = _load_field_notes_map()
    has_results = os.path.exists(os.path.join(CORE_DIR, "results.csv"))
    has_budgets = os.path.exists(os.path.join(CORE_DIR, "constituency_budgets.csv"))
    has_demo = os.path.exists(os.path.join(CORE_DIR, "demographics.csv"))
    ndf = _load_news_df()
    items = [
        {"key": "ac_geo", "label": "224 AC Boundary Polygons", "ready": len(GEO_META_MAP) == 224, "coverage": f"{len(GEO_META_MAP)}/224", "source": "HindustanTimesLabs / ECI"},
        {"key": "hist_2018", "label": "2018 Assembly Results", "ready": len(HISTORY_2018_MAP) == 224, "coverage": f"{len(HISTORY_2018_MAP)}/224", "source": "Wikipedia 2018 table"},
        {"key": "cand_2023", "label": "2023 MLAs, Turnout & Nominees", "ready": len(CANDIDATES_MAP) == 224, "coverage": f"{len(CANDIDATES_MAP)}/224", "source": "Wikipedia 2023 + 87 Wikimedia photos"},
        {"key": "live_news", "label": "Live Multi-Region & Kannada News", "ready": len(ndf) > 0, "coverage": f"{len(ndf)} articles", "source": "14 Google News RSS feeds"},
        {"key": "field_notes", "label": "Ground-Team Field Notes (SQLite)", "ready": len(fnotes) > 0, "coverage": f"{len(fnotes)}/224 logged", "source": "Writable via Drawer or Field Ops"},
        {"key": "budgets", "label": "Actual MLALAD Spent CSV", "ready": has_budgets, "coverage": "Uploaded" if has_budgets else "Pending upload", "source": "Upload in Field Ops & Hub"},
        {"key": "demo", "label": "Verified Community / Caste Survey CSV", "ready": has_demo, "coverage": "Uploaded" if has_demo else "Pending upload", "source": "No official ECI caste rolls"},
        {"key": "full_eci", "label": "Full 3rd+ Candidate ECI CSV", "ready": has_results, "coverage": "Uploaded" if has_results else "Top-2 baseline", "source": "Upload results.csv in Field Ops"},
    ]
    return JSONResponse({"ready_count": sum(1 for x in items if x["ready"]), "total": len(items), "items": items})


async def api_history_summary(_request: Request) -> JSONResponse:
    """Exact 2018 -> 2023 Assembly seat transition matrix, Sankey links & flipped seats."""
    trans = Counter()
    flips = []
    by_region = defaultdict(lambda: {"region": "", "inc18": 0, "bjp18": 0, "jds18": 0, "inc23": 0, "bjp23": 0, "jds23": 0, "flipped": 0, "total": 0})
    for r in BASE_DF.itertuples():
        h18 = HISTORY_2018_MAP.get(int(r.ac_no), {})
        w18 = h18.get("winner_2018", "Other")
        w23 = r.winner
        g18 = w18 if w18 in ("BJP", "Congress", "JD(S)") else "Other"
        g23 = w23 if w23 in ("BJP", "Congress", "JD(S)") else "Other"
        trans[(g18, g23)] += 1
        br = by_region[r.region]
        br["region"] = r.region
        br["total"] += 1
        if g18 == "Congress": br["inc18"] += 1
        elif g18 == "BJP": br["bjp18"] += 1
        elif g18 == "JD(S)": br["jds18"] += 1
        if g23 == "Congress": br["inc23"] += 1
        elif g23 == "BJP": br["bjp23"] += 1
        elif g23 == "JD(S)": br["jds23"] += 1
        if w18 != w23:
            br["flipped"] += 1
            flips.append(
                {
                    "ac_no": int(r.ac_no),
                    "name": r.constituency,
                    "district": r.district,
                    "region": r.region,
                    "from_2018": w18,
                    "to_2023": w23,
                    "winner_2018_name": h18.get("winner_name_2018", ""),
                    "margin_pct_2018": h18.get("margin_pct_2018"),
                    "margin_pct_2023": round(float(r.top2_margin_pct), 2),
                }
            )
    sankey_nodes = [{"name": f"2018 {p}"} for p in ("BJP", "Congress", "JD(S)", "Other")] + [{"name": f"2023 {p}"} for p in ("BJP", "Congress", "JD(S)", "Other")]
    sankey_links = [{"source": f"2018 {a}", "target": f"2023 {b}", "value": int(v)} for (a, b), v in trans.items() if v > 0]
    matrix = [
        {"from": a, "BJP": int(trans[(a, "BJP")]), "Congress": int(trans[(a, "Congress")]), "JD(S)": int(trans[(a, "JD(S)")]), "Other": int(trans[(a, "Other")])}
        for a in ("BJP", "Congress", "JD(S)", "Other")
    ]
    return JSONResponse(
        {
            "total_flipped": len(flips),
            "held": 224 - len(flips),
            "sankey": {"nodes": sankey_nodes, "links": sankey_links},
            "matrix": matrix,
            "regional": sorted(by_region.values(), key=lambda x: x["region"]),
            "flips": sorted(flips, key=lambda x: x["margin_pct_2023"]),
            "tally_2018": dict(Counter(v["winner_2018"] for v in HISTORY_2018_MAP.values())),
            "tally_2023": dict(BASE_DF["winner"].value_counts().astype(int).to_dict()),
        }
    )


async def api_field_notes_get(_request: Request) -> JSONResponse:
    _ensure_ops_tables()
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    try:
        rows = conn.execute(
            "SELECT ac_no, status, readiness, booth_cov_pct, caste_note, owner, notes, updated_at FROM field_notes ORDER BY ac_no"
        ).fetchall()
    finally:
        conn.close()
    items = [
        {
            "ac_no": int(r[0]), "status": r[1], "readiness": int(r[2]), "booth_cov_pct": float(r[3]),
            "caste_note": r[4] or "", "owner": r[5] or "", "notes": r[6] or "", "updated_at": r[7] or "",
        }
        for r in rows
    ]
    avg_ready = round(sum(x["readiness"] for x in items) / len(items), 1) if items else 0.0
    avg_cov = round(sum(x["booth_cov_pct"] for x in items) / len(items), 1) if items else 0.0
    return JSONResponse({"count": len(items), "avg_readiness": avg_ready, "avg_booth_cov": avg_cov, "items": items})


async def api_field_notes_post(request: Request) -> JSONResponse:
    try:
        body = await request.json()
        ac_no = int(body.get("ac_no", 0))
        if not (1 <= ac_no <= 224):
            return JSONResponse({"error": "ac_no must be 1..224"}, status_code=400)
        status = str(body.get("status", "Scouting"))[:40]
        readiness = max(1, min(10, int(body.get("readiness", 5))))
        booth_cov = max(0.0, min(100.0, float(body.get("booth_cov_pct", 0.0))))
        caste_note = str(body.get("caste_note", ""))[:180]
        owner = str(body.get("owner", ""))[:80]
        notes = str(body.get("notes", ""))[:600]
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)
    ts = datetime.now(timezone.utc).isoformat(timespec="seconds")
    _ensure_ops_tables()
    with _db() as conn:
        conn.execute(
            """INSERT INTO field_notes(ac_no, status, readiness, booth_cov_pct, caste_note, owner, notes, updated_at)
               VALUES(?,?,?,?,?,?,?,?)
               ON CONFLICT(ac_no) DO UPDATE SET
                 status=excluded.status, readiness=excluded.readiness, booth_cov_pct=excluded.booth_cov_pct,
                 caste_note=excluded.caste_note, owner=excluded.owner, notes=excluded.notes, updated_at=excluded.updated_at""",
            (ac_no, status, readiness, booth_cov, caste_note, owner, notes, ts),
        )
        conn.commit()
    _cache_clear()
    return JSONResponse({"ok": True, "ac_no": ac_no, "updated_at": ts})


_UPLOAD_SCHEMAS = {
    "constituency_budgets": ("constituency_budgets.csv", {"ac_no", "mlalad_allocated_cr", "special_grant_cr", "spent_cr"}),
    "demographics": ("demographics.csv", {"ac_no"}),
    "results": ("results.csv", {"ac_no", "party", "votes"}),
}


async def api_data_upload(request: Request) -> JSONResponse:
    try:
        body = await request.json()
        dataset = str(body.get("dataset", "")).strip()
        csv_text = str(body.get("csv_text", ""))
        if len(csv_text.encode("utf-8")) > _MAX_UPLOAD_BYTES:
            return JSONResponse({"error": "CSV exceeds 5 MB upload limit"}, status_code=413)
        if dataset not in _UPLOAD_SCHEMAS:
            return JSONResponse({"error": f"Unknown dataset '{dataset}'. Allowed: {list(_UPLOAD_SCHEMAS)}"}, status_code=400)
        fname, req_cols = _UPLOAD_SCHEMAS[dataset]
        reader = csv.DictReader(io.StringIO(csv_text))
        cols = {c.strip() for c in (reader.fieldnames or []) if c}
        missing = sorted(req_cols - cols)
        if missing:
            return JSONResponse({"error": f"Missing required columns: {missing}", "found": sorted(cols)}, status_code=400)
        rows = list(reader)
        if not rows:
            return JSONResponse({"error": "CSV contains zero data rows"}, status_code=400)
        dest = os.path.join(CORE_DIR, fname)
        with open(dest, "w", encoding="utf-8", newline="") as f:
            f.write(csv_text)
        _cache_clear()
        return JSONResponse({"ok": True, "dataset": dataset, "saved_as": fname, "rows": len(rows), "columns": sorted(cols), "preview": rows[:5]})
    except Exception as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)


async def api_briefing(request: Request) -> JSONResponse:
    p = request.query_params
    swing = _safe_float(p, "swing", 0.0, -10.0, 10.0)
    adjust_by = _safe_bool(p, "adjust_by", True)
    df = wr.apply_swing(BASE_DF, swing, adjust_byelections=adjust_by)
    req_swing, base_seats, need_seats = wr.swing_to_majority(BASE_DF, adjust_byelections=adjust_by)
    mc = qe.run_correlated_mc(BASE_DF, swing=swing, adjust_byelections=adjust_by, sims=1200, seed=42)
    targets = df[(~df["ours_base"]) & (~df["third_or_lower"])].sort_values("top2_margin_pct").head(10)
    news_info = news_pipeline.build_full_news_intelligence(sim_thr=0.35)
    flips_n = sum(1 for r in BASE_DF.itertuples() if HISTORY_2018_MAP.get(int(r.ac_no), {}).get("winner_2018") not in (None, r.winner))
    _ensure_ops_tables()
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    try:
        fn_count = int(conn.execute("SELECT COUNT(*) FROM field_notes;").fetchone()[0])
    finally:
        conn.close()
    return JSONResponse(
        {
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "swing": swing,
            "adjust_by": adjust_by,
            "base_seats": base_seats,
            "need_seats": need_seats,
            "req_swing": round(req_swing, 2) if pd.notna(req_swing) else None,
            "projected_seats": int(df["projected_ours"].sum()),
            "gains": int(df["flip_gain"].sum()),
            "losses": int(df["flip_loss"].sum()),
            "p_majority": round(mc["p_maj"] * 100.0, 1),
            "flips_2018_2023": flips_n,
            "field_notes_logged": fn_count,
            "top_targets": [
                {"ac_no": int(r.ac_no), "name": r.constituency, "district": r.district, "winner": r.effective_winner, "margin_pct": round(float(r.top2_margin_pct), 2), "vote_margin": int(r.vote_margin), "partner": r.partner}
                for r in targets.itertuples()
            ],
            "news_heat": news_info.get("heat_index", 0),
            "news_total": news_info.get("total", 0),
            "briefing_bullets": news_info.get("briefing_bullets", []),
            "top_headlines": news_info.get("latest", [])[:5],
        }
    )


async def api_contestant_sentiment(request: Request) -> JSONResponse:
    p = request.query_params
    ndf = news_pipeline.load_enriched_news()
    party_df = qe.party_aspect_sentiment(ndf) if not ndf.empty else pd.DataFrame()
    a = _sentiment_for_contestant(ndf, party_df, p.get("name_a", ""), p.get("party_a", ""), p.get("district_a", ""))
    b = _sentiment_for_contestant(ndf, party_df, p.get("name_b", ""), p.get("party_b", ""), p.get("district_b", ""))
    return JSONResponse({"a": a, "b": b, "delta_mean": round(a["mean"] - b["mean"], 3), "total_articles": int(len(ndf))})


async def api_candidates(_request: Request) -> JSONResponse:
    turnouts = [float(c["turnout_pct"]) for c in CANDIDATES_MAP.values() if c.get("turnout_pct") is not None]
    others = [float(c["others_pct"]) for c in CANDIDATES_MAP.values() if c.get("others_pct") is not None]
    w_photos = sum(1 for c in CANDIDATES_MAP.values() if c.get("winner_photo"))
    r_photos = sum(1 for c in CANDIDATES_MAP.values() if c.get("runner_up_photo"))
    plurality = sum(1 for c in CANDIDATES_MAP.values() if c.get("winner_pct") is not None and float(c["winner_pct"]) < 50.0)
    spoilers = sum(
        1
        for c in CANDIDATES_MAP.values()
        if c.get("winner_pct") is not None
        and c.get("runner_up_pct") is not None
        and c.get("others_pct") is not None
        and float(c["winner_pct"]) < 50.0
        and float(c["others_pct"]) >= 15.0
        and (float(c["winner_pct"]) - float(c["runner_up_pct"])) < 10.0
    )
    tossups_5pt = sum(
        1
        for c in CANDIDATES_MAP.values()
        if c.get("winner_pct") is not None
        and c.get("runner_up_pct") is not None
        and (float(c["winner_pct"]) - float(c["runner_up_pct"])) < 5.0
    )
    three_way = sum(1 for c in CANDIDATES_MAP.values() if c.get("others_pct") is not None and float(c["others_pct"]) >= 15.0)
    return JSONResponse(
        {
            "count": len(CANDIDATES_MAP),
            "winner_photos": w_photos,
            "runner_up_photos": r_photos,
            "avg_turnout": round(sum(turnouts) / len(turnouts), 2) if turnouts else None,
            "min_turnout": round(min(turnouts), 2) if turnouts else None,
            "max_turnout": round(max(turnouts), 2) if turnouts else None,
            "avg_others_pct": round(sum(others) / len(others), 2) if others else None,
            "plurality_wins": plurality,
            "three_way_seats": three_way,
            "tossups_5pt": tossups_5pt,
            "spoiler_risk_seats": spoilers,
            "source": "https://en.wikipedia.org/wiki/2023_Karnataka_Legislative_Assembly_election",
        }
    )


async def api_geojson_ac(_request: Request) -> FileResponse | JSONResponse:
    if AC_GEOJSON_PATH and os.path.exists(AC_GEOJSON_PATH):
        return FileResponse(AC_GEOJSON_PATH, media_type="application/geo+json", headers={"Cache-Control": "public, max-age=3600"})
    return JSONResponse({"type": "FeatureCollection", "features": []}, status_code=404)


async def api_geojson_districts(_request: Request) -> FileResponse | JSONResponse:
    if DIST_GEOJSON_PATH and os.path.exists(DIST_GEOJSON_PATH):
        return FileResponse(DIST_GEOJSON_PATH, media_type="application/geo+json", headers={"Cache-Control": "public, max-age=3600"})
    return JSONResponse({"type": "FeatureCollection", "features": []}, status_code=404)


async def api_bayesian(request: Request) -> JSONResponse:
    p = request.query_params
    kw = {
        "prior_mean": _safe_float(p, "prior_mean", 0.0, -6.0, 6.0),
        "prior_sd": _safe_float(p, "prior_sd", 3.5, 0.5, 6.0),
        "poll_swing": _safe_float(p, "poll_swing", 2.0, -8.0, 8.0),
        "sample_size": int(_safe_float(p, "n", 1200, 200, 6000)),
        "house_bias": _safe_float(p, "bias", 0.0, -4.0, 4.0),
        "deff": _safe_float(p, "deff", 1.5, 1.0, 2.8),
        "rho": _safe_float(p, "rho", 0.6, 0.0, 0.9),
        "adjust_by": _safe_bool(p, "adjust_by", True),
    }
    ck = "bayes:" + ":".join(f"{k}={v}" for k, v in sorted(kw.items()))
    cached = _cache_get(ck)
    if cached is not None:
        return JSONResponse(cached)
    payload = be.run_full_bayesian_suite(BASE_DF, **kw)
    _cache_set(ck, payload)
    return JSONResponse(payload)


async def api_spending(_request: Request) -> JSONResponse:
    if not os.path.exists(SPENDING_CSV):
        return JSONResponse({"rows": []})
    df = pd.read_csv(SPENDING_CSV)
    df["percent"] = (100.0 * df["later_cr"] / df["planned_cr"]).round(1)
    return JSONResponse({"rows": df.to_dict("records")})


async def index(_request: Request) -> FileResponse:
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


async def _json_error_handler(request: Request, exc: Exception) -> JSONResponse:
    global _ERROR_COUNT
    _ERROR_COUNT += 1
    return JSONResponse(
        {"error": "internal_server_error", "detail": type(exc).__name__, "path": request.url.path},
        status_code=500,
    )


app = Starlette(
    middleware=[Middleware(TimingMiddleware), Middleware(GZipMiddleware, minimum_size=500)],
    exception_handlers={Exception: _json_error_handler},
    routes=[
        Route("/", index),
        Route("/api/health", api_health),
        Route("/api/war-room", api_war_room),
        Route("/api/quant", api_quant),
        Route("/api/seat-sharing", api_seat_sharing),
        Route("/api/news", api_news),
        Route("/api/news/refresh", api_news_refresh, methods=["POST"]),
        Route("/api/seat-news", api_seat_news),
        Route("/api/map", api_map),
        Route("/api/diagnostics", api_diagnostics),
        Route("/api/audit", api_audit),
        Route("/api/metrics", api_metrics),
        Route("/api/ops/clear-cache", api_clear_cache, methods=["POST"]),
        Route("/api/data-completeness", api_data_completeness),
        Route("/api/calibration", api_calibration),
        Route("/api/openapi.json", api_openapi),
        Route("/api/history-summary", api_history_summary),
        Route("/api/field-notes", api_field_notes_get, methods=["GET"]),
        Route("/api/field-notes", api_field_notes_post, methods=["POST"]),
        Route("/api/data/upload", api_data_upload, methods=["POST"]),
        Route("/api/briefing", api_briefing),
        Route("/api/contestant-sentiment", api_contestant_sentiment),
        Route("/api/candidates", api_candidates),
        Route("/api/bayesian", api_bayesian),
        Route("/api/geojson/ac", api_geojson_ac),
        Route("/api/geojson/districts", api_geojson_districts),
        Route("/api/spending", api_spending),
        Mount("/static", StaticFiles(directory=STATIC_DIR), name="static"),
    ],
)

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="warning")
