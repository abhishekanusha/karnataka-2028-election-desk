"""Deep live news intelligence pipeline for Karnataka 2028.

Upgrades raw headlines in tracker.db with:
1. Expanded English + Kannada + region-targeted Google News RSS ingestion
2. Publisher extraction, constituency/district/leader NER, and media heat index (0-100)
3. Rapid-response briefing generator backed strictly by collected source links.
"""
from __future__ import annotations

import hashlib
import math
import os
import re
import sqlite3
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

import numpy as np
import pandas as pd

CORE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "core")
if not os.path.isdir(CORE_DIR):
    CORE_DIR = r"C:\Users\user\.gemini\antigravity\scratch\karnataka-tracker-v3"
if CORE_DIR not in sys.path:
    sys.path.insert(0, CORE_DIR)

import geo_data
import quant_engine as qe
import war_room_data as wr

_LOCAL_DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "tracker.db")
_V3_DB = r"C:\Users\user\.gemini\antigravity\scratch\karnataka-tracker-v3\tracker.db"
DB_PATH = os.getenv("TRACKER_DB") or (_LOCAL_DB if os.path.exists(_LOCAL_DB) else (_V3_DB if os.path.exists(_V3_DB) else _LOCAL_DB))

# Expanded multi-region & Kannada RSS query bank (Google News RSS)
LIVE_FEEDS: list[tuple[str, str, str, str]] = [
    # (query, hl, gl, ceid)
    ("Karnataka government when:2d", "en-IN", "IN", "IN:en"),
    ("Karnataka BJP JDS alliance when:2d", "en-IN", "IN", "IN:en"),
    ("Karnataka drought farmers irrigation when:2d", "en-IN", "IN", "IN:en"),
    ("Karnataka guarantee scheme Gruha Lakshmi Shakti when:2d", "en-IN", "IN", "IN:en"),
    ("Karnataka KPSC recruitment unemployment when:2d", "en-IN", "IN", "IN:en"),
    ("Karnataka price hike milk bus fare when:2d", "en-IN", "IN", "IN:en"),
    ("Karnataka Lokayukta corruption scam when:2d", "en-IN", "IN", "IN:en"),
    ("Bengaluru potholes traffic garbage water when:2d", "en-IN", "IN", "IN:en"),
    ("Belagavi Hubballi Dharwad Bagalkot politics when:2d", "en-IN", "IN", "IN:en"),
    ("Kalaburagi Raichur Bidar Ballari Karnataka when:2d", "en-IN", "IN", "IN:en"),
    ("Mysuru Mandya Hassan Ramanagara Cauvery when:2d", "en-IN", "IN", "IN:en"),
    ("Mangaluru Udupi Shivamogga Davanagere Karnataka when:2d", "en-IN", "IN", "IN:en"),
    ("ಕರ್ನಾಟಕ ರಾಜಕೀಯ when:2d", "kn", "IN", "IN:kn"),
    ("ಬೆಂಗಳೂರು ರೈತರು ನೀರು ಬೆಲೆ ಏರಿಕೆ when:2d", "kn", "IN", "IN:kn"),
]

ISSUES_TABLE = {
    "drought": ["drought", "crop loss", "farmer", "farmers", "ಬರ", "ರೈತ"],
    "price_rise": ["price hike", "bus fare", "milk price", "inflation", "ಬೆಲೆ ಏರಿಕೆ"],
    "guarantees": ["guarantee", "gruha lakshmi", "gruha jyothi", "shakti scheme", "anna bhagya", "ಗ್ಯಾರಂಟಿ"],
    "jobs_recruitment": ["kpsc", "recruitment", "unemployment", "vacancy", "jobs", "ನೇಮಕಾತಿ", "ನಿರುದ್ಯೋಗ"],
    "corruption": ["corruption", "scam", "bribe", "lokayukta", "muda", "ಭ್ರಷ್ಟಾಚಾರ", "ಹಗರಣ"],
    "water": ["cauvery", "mahadayi", "krishna water", "drinking water", "irrigation", "ಕಾವೇರಿ", "ನೀರು"],
    "roads_bengaluru": ["pothole", "traffic", "garbage", "metro", "flooding", "ರಸ್ತೆ ಗುಂಡಿ"],
    "alliance": ["seat sharing", "seat-sharing", "alliance", "coalition", "ಮೈತ್ರಿ"],
}

PARTIES_TABLE = {
    "INC": ["congress", "shivakumar", "siddaramaiah", "inc", "ಕಾಂಗ್ರೆಸ್"],
    "BJP": ["bjp", "ashoka", "vijayendra", "yediyurappa", "nda", "ಬಿಜೆಪಿ"],
    "JDS": ["jd(s)", "jds", "kumaraswamy", "deve gowda", "ಜೆಡಿಎಸ್"],
}

LEADERS_TABLE = {
    "Siddaramaiah": ["siddaramaiah", "ಸಿದ್ದರಾಮಯ್ಯ"],
    "D.K. Shivakumar": ["shivakumar", "dks", "ಶಿವಕುಮಾರ್"],
    "B.Y. Vijayendra": ["vijayendra", "ವಿಜಯೇಂದ್ರ"],
    "H.D. Kumaraswamy": ["kumaraswamy", "hdk", "ಕುಮಾರಸ್ವಾಮಿ"],
    "R. Ashoka": ["r ashoka", "ashoka", "ಅಶೋಕ"],
    "B.S. Yediyurappa": ["yediyurappa", "bs y", "bsyediyurappa", "ಯಡಿಯೂರಪ್ಪ"],
    "H.D. Deve Gowda": ["deve gowda", "devegowda", "ದೇವೇಗೌಡ"],
    "G. Parameshwara": ["parameshwara", "ಪರಮೇಶ್ವರ"],
    "Priyank Kharge": ["priyank kharge", "ಖರ್ಗೆ"],
}

DISTRICT_ALIASES = {
    "Belagavi": ["belagavi", "belgaum", "ಬೆಳಗಾವಿ"],
    "Bagalkot": ["bagalkot", "ಬಾಗಲಕೋಟೆ"],
    "Vijayapura": ["vijayapura", "bijapur", "ವಿಜಯಪುರ"],
    "Kalaburagi": ["kalaburagi", "gulbarga", "ಕಲಬುರಗಿ"],
    "Yadgir": ["yadgir", "ಯಾದಗಿರಿ"],
    "Bidar": ["bidar", "ಬೀದರ್"],
    "Raichur": ["raichur", "ರಾಯಚೂರು"],
    "Koppal": ["koppal", "ಕೊಪ್ಪಳ"],
    "Gadag": ["gadag", "ಗದಗ"],
    "Dharwad": ["dharwad", "hubballi", "hubli", "ಧಾರವಾಡ", "ಹುಬ್ಬಳ್ಳಿ"],
    "Uttara Kannada": ["uttara kannada", "karwar", "sirsi", "ಕಾರವಾರ"],
    "Haveri": ["haveri", "ಹಾವೇರಿ"],
    "Vijayanagara": ["vijayanagara", "hospet", "hosapete", "ವಿಜಯನಗರ"],
    "Ballari": ["ballari", "bellary", "ಬಳ್ಳಾರಿ"],
    "Chitradurga": ["chitradurga", "ಚಿತ್ರದುರ್ಗ"],
    "Davanagere": ["davanagere", "davangere", "ದಾವಣಗೆರೆ"],
    "Shivamogga": ["shivamogga", "shimoga", "ಶಿವಮೊಗ್ಗ"],
    "Udupi": ["udupi", "ಉಡುಪಿ"],
    "Chikkamagaluru": ["chikkamagaluru", "chikmagalur", "ಚಿಕ್ಕಮಗಳೂರು"],
    "Tumakuru": ["tumakuru", "tumkur", "ತುಮಕೂರು"],
    "Chikkaballapur": ["chikkaballapur", "ಚಿಕ್ಕಬಳ್ಳಾಪುರ"],
    "Kolar": ["kolar", "ಕೋಲಾರ"],
    "Bengaluru Urban": ["bengaluru", "bangalore", "bbmp", "ಬೆಂಗಳೂರು"],
    "Bengaluru Rural": ["devanahalli", "hoskote", "doddaballapur", "nelamangala"],
    "Ramanagara": ["ramanagara", "channapatna", "kanakapura", "ರಾಮನಗರ"],
    "Mandya": ["mandya", "ಮಂಡ್ಯ"],
    "Hassan": ["hassan", "ಹಾಸನ"],
    "Dakshina Kannada": ["dakshina kannada", "mangaluru", "mangalore", "ಮಂಗಳೂರು"],
    "Kodagu": ["kodagu", "coorg", "madikeri", "ಕೊಡಗು"],
    "Mysuru": ["mysuru", "mysore", "ಮೈಸೂರು"],
    "Chamarajanagar": ["chamarajanagar", "ಚಾಮರಾಜನಗರ"],
}


def _match_table(text: str, table: dict[str, list[str]]) -> list[str]:
    low = text.lower()
    hits = []
    for label, words in table.items():
        for w in words:
            pat = rf"(?<!\w){re.escape(w)}s?(?!\w)" if w.isascii() else re.escape(w)
            if re.search(pat, low):
                hits.append(label)
                break
    return hits


def _extract_publisher(title: str) -> str:
    m = re.search(r"\s[-–|]\s*([^-–|]{2,45})$", str(title).strip())
    return m.group(1).strip() if m else "Unknown"


def _ensure_db() -> sqlite3.Connection:
    parent = os.path.dirname(os.path.abspath(DB_PATH))
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=5000;")
    conn.execute(
        """CREATE TABLE IF NOT EXISTS items(
            id TEXT PRIMARY KEY, source TEXT, published TEXT, fetched TEXT, title TEXT,
            text TEXT, url TEXT, issues TEXT, parties TEXT, tone TEXT, tagger TEXT)"""
    )
    return conn


def sync_live_rss() -> dict:
    """Pull all 14 regional + Kannada Google News RSS feeds into tracker.db."""
    conn = _ensure_db()
    added = 0
    failed_feeds = 0
    now_iso = datetime.now(timezone.utc).isoformat()
    for q, hl, gl, ceid in LIVE_FEEDS:
        params = urllib.parse.urlencode({"q": q, "hl": hl, "gl": gl, "ceid": ceid})
        url = "https://news.google.com/rss/search?" + params
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "karnataka-intel/2.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                xml_bytes = resp.read()
            for item in ET.fromstring(xml_bytes).iter("item"):
                title = (item.findtext("title") or "").strip()
                link = (item.findtext("link") or "").strip()
                if not title or not link:
                    continue
                pub_raw = item.findtext("pubDate")
                published = (
                    parsedate_to_datetime(pub_raw).astimezone(timezone.utc).isoformat()
                    if pub_raw
                    else now_iso
                )
                key = hashlib.sha256(f"news|{link}|{title}".encode("utf-8")).hexdigest()
                if conn.execute("SELECT 1 FROM items WHERE id=?", (key,)).fetchone():
                    continue
                issues = ",".join(_match_table(title, ISSUES_TABLE))
                parties = ",".join(_match_table(title, PARTIES_TABLE))
                conn.execute(
                    "INSERT INTO items VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                    (key, "news", published, now_iso, title, title, link, issues, parties, "unknown", "intel_v2"),
                )
                added += 1
        except Exception:
            failed_feeds += 1
    conn.commit()
    total = int(conn.execute("SELECT COUNT(*) FROM items").fetchone()[0])
    conn.close()
    return {"added": added, "total": total, "feeds": len(LIVE_FEEDS), "failed_feeds": failed_feeds}


def load_enriched_news() -> pd.DataFrame:
    """Load tracker.db enriched with publisher, districts, region, leaders, and clean headline."""
    conn = _ensure_db()
    try:
        df = pd.read_sql("SELECT * FROM items", conn)
    finally:
        conn.close()
    if df.empty:
        return df
    df["when"] = pd.to_datetime(df["published"], utc=True, errors="coerce", format="ISO8601")
    df["shown"] = np.where(df["source"] == "news", df["title"], df["text"])
    df = df[df["shown"].fillna("") != ""].copy()
    df["publisher"] = df["shown"].map(_extract_publisher)
    df["districts"] = df["shown"].map(lambda t: _match_table(t, DISTRICT_ALIASES))
    df["leaders"] = df["shown"].map(lambda t: _match_table(t, LEADERS_TABLE))
    return df.sort_values("when", ascending=False).reset_index(drop=True)


def build_full_news_intelligence(sim_thr: float = 0.35) -> dict:
    """Return full structured intelligence payload for the React Command Center."""
    df = load_enriched_news()
    if df.empty:
        return {
            "total": 0,
            "news_count": 0,
            "yt_count": 0,
            "heat_index": 0,
            "publisher_count": 0,
            "clusters": [],
            "aspect": [],
            "anomalies": [],
            "nodes": [],
            "links": [],
            "leaders": [],
            "publishers": [],
            "regional_heat": [],
            "briefing_bullets": [],
            "latest": [],
        }

    clusters = qe.cluster_stories(df, sim_threshold=sim_thr)
    aspect = qe.party_aspect_sentiment(df)
    anoms = qe.zscore_anomalies(df)
    nodes, links = qe.build_cooccurrence_graph(df)

    # Leader mentions leaderboard
    lead_c = Counter()
    for llist in df["leaders"]:
        for l in llist:
            lead_c[l] += 1
    leaders = [{"name": k, "mentions": int(v)} for k, v in lead_c.most_common(10)]

    # Publisher diversity
    pub_c = Counter(p for p in df["publisher"] if p and p != "Unknown")
    publishers = [{"name": k, "articles": int(v)} for k, v in pub_c.most_common(10)]

    # Regional news heat (districts -> 6 Karnataka regions)
    dist_to_reg: dict[str, str] = {}
    base_geo = geo_data.attach_geo(wr.load_war_room_seats())
    for r in base_geo.itertuples():
        dist_to_reg[r.district] = r.region
    reg_c = Counter()
    for dlist in df["districts"]:
        seen_r = {dist_to_reg[d] for d in dlist if d in dist_to_reg}
        for rg in seen_r:
            reg_c[rg] += 1
    regional_heat = [
        {"region": rg["name"], "mentions": int(reg_c.get(rg["name"], 0)), "color": rg["color"]}
        for rg in wr.REGIONS
    ]

    # Overall Media Heat Index (0..100): velocity (24h share) + publisher spread + critical pressure
    now = pd.Timestamp.now(tz="UTC")
    n24 = int((df["when"] > now - pd.Timedelta(days=1)).sum())
    vel_score = min(40.0, 40.0 * (n24 / max(1.0, len(df) * 0.55)))
    pub_score = min(30.0, 30.0 * (len(pub_c) / 22.0))
    crit_avg = float(aspect["critical_pct"].mean()) if not aspect.empty else 25.0
    crit_score = min(30.0, crit_avg * 0.55)
    heat_index = int(round(min(100.0, vel_score + pub_score + crit_score)))

    # Evidence-backed briefing bullets
    bullets = []
    if not clusters.empty:
        top_c = clusters.iloc[0]
        bullets.append(
            f"Top converged story ({int(top_c['articles'])} articles): {top_c['lead_headline']}"
        )
    if regional_heat:
        hot_r = max(regional_heat, key=lambda x: x["mentions"])
        if hot_r["mentions"] > 0:
            bullets.append(f"Hottest region in live news: {hot_r['region']} ({hot_r['mentions']} matched articles)")
    if leaders:
        bullets.append(f"Most-cited leader: {leaders[0]['name']} ({leaders[0]['mentions']} mentions)")
    if not anoms.empty:
        top_i = anoms.iloc[0]
        bullets.append(
            f"Top issue today: {str(top_i['issue']).replace('_', ' ')} ({int(top_i['today'])} mentions on latest day)"
        )

    latest = [
        {
            "title": str(r.shown)[:180],
            "publisher": r.publisher,
            "published": r.when.isoformat() if pd.notna(r.when) else "",
            "url": r.url,
            "issues": [x for x in str(r.issues or "").split(",") if x],
            "parties": [x for x in str(r.parties or "").split(",") if x],
            "districts": r.districts,
            "leaders": r.leaders,
        }
        for r in df.head(40).itertuples()
    ]

    return {
        "total": int(len(df)),
        "news_count": int((df["source"] == "news").sum()),
        "yt_count": int((df["source"] == "youtube").sum()),
        "n24": n24,
        "heat_index": heat_index,
        "publisher_count": len(pub_c),
        "clusters": clusters.head(30).to_dict("records"),
        "aspect": aspect.to_dict("records"),
        "anomalies": anoms.replace({np.nan: None}).to_dict("records"),
        "nodes": nodes,
        "links": links,
        "leaders": leaders,
        "publishers": publishers,
        "regional_heat": regional_heat,
        "briefing_bullets": bullets,
        "latest": latest,
    }


def news_for_seat(district: str, seat_name: str, limit: int = 5) -> list[dict]:
    """Return latest real headlines mentioning a specific constituency or its district."""
    df = load_enriched_news()
    if df.empty:
        return []
    sn = seat_name.lower()
    hits = df[
        df["shown"].str.lower().str.contains(sn, regex=False)
        | df["districts"].map(lambda ds: district in ds)
    ].head(limit)
    return [
        {
            "title": str(r.shown)[:150],
            "publisher": r.publisher,
            "url": r.url,
            "published": r.when.strftime("%Y-%m-%d %H:%M") if pd.notna(r.when) else "",
        }
        for r in hits.itertuples()
    ]
