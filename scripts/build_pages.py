"""Reproducible builder for the docs/ GitHub Pages static snapshot bundle.

Runs purely in-process against Starlette via zero-dep ASGI invocation (no running server required!).
Usage:
    py -3 scripts/build_pages.py
"""
from __future__ import annotations

import asyncio
import json
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
DATA = DOCS / "data"
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
os.environ.setdefault(
    "TRACKER_DB",
    r"C:\Users\user\.gemini\antigravity\scratch\karnataka-tracker-v3\tracker.db",
)

import server  # noqa: E402


async def _asgi_get(path_with_qs: str) -> bytes:
    path, _, qs = path_with_qs.partition("?")
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("utf-8"),
        "query_string": qs.encode("utf-8"),
        "headers": [(b"host", b"127.0.0.1:8000")],
        "client": ("127.0.0.1", 0),
        "server": ("127.0.0.1", 8000),
    }
    body_chunks: list[bytes] = []
    status_code = 500

    sent = False
    disconnect_event = asyncio.Event()

    async def receive():
        nonlocal sent
        if sent:
            await disconnect_event.wait()
            return {"type": "http.disconnect"}
        sent = True
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = int(message["status"])
        elif message["type"] == "http.response.body":
            body_chunks.append(message.get("body", b""))

    await server.app(scope, receive, send)
    if status_code != 200:
        raise RuntimeError(f"GET {path_with_qs} returned HTTP {status_code}")
    return b"".join(body_chunks)


ENDPOINTS = [
    ("war-room.json", "/api/war-room?swing=0&adjust_by=true"),
    ("map.json", "/api/map?swing=0&adjust_by=true"),
    ("geojson_ac.json", "/api/geojson/ac"),
    ("geojson_districts.json", "/api/geojson/districts"),
    ("history-summary.json", "/api/history-summary"),
    ("calibration.json", "/api/calibration"),
    ("quant.json", "/api/quant?swing=1.5&inc=0&blr=0&rho=0.6&bjp_pen=0.5&jds_pen=0.5&budget=250&adjust_by=true"),
    ("bayesian.json", "/api/bayesian?prior_mean=0&prior_sd=3.5&poll_swing=2.5&n=1500&bias=0&deff=1.5&rho=0.6&adjust_by=true"),
    ("seat-sharing.json", "/api/seat-sharing?target=75&strategy=old_mysuru&adjust_by=true"),
    ("news.json", "/api/news?sim=0.35"),
    ("spending.json", "/api/spending"),
    ("diagnostics.json", "/api/diagnostics?rho=0.6"),
    ("audit.json", "/api/audit"),
    ("data-completeness.json", "/api/data-completeness"),
    ("briefing.json", "/api/briefing?swing=0&adjust_by=true"),
    ("openapi.json", "/api/openapi.json"),
]


async def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    for fname, path in ENDPOINTS:
        raw = await _asgi_get(path)
        obj = json.loads(raw.decode("utf-8"))
        out = DATA / fname
        out.write_text(json.dumps(obj, separators=(",", ":")), encoding="utf-8")
        print(f"Built {fname}: {out.stat().st_size // 1024} KB")

    shutil.copy2(ROOT / "static" / "styles.css", DOCS / "styles.css")
    shutil.copy2(ROOT / "static" / "app.js", DOCS / "app.js")
    (DOCS / ".nojekyll").write_text("", encoding="utf-8")
    print("Synchronized docs/ bundle cleanly.")


if __name__ == "__main__":
    asyncio.run(main())
