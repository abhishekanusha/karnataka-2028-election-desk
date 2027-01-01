"""Zero-dependency ASGI integration tests for Karnataka 2028 Election Desk.

Invokes Starlette app directly via ASGI protocol — runs cleanly in CI & Windows sandboxes
without requiring httpx or a listening TCP port.
"""
from __future__ import annotations

import asyncio
import gzip
import json
import os
import sys
import tempfile
import unittest

WEB_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if WEB_DIR not in sys.path:
    sys.path.insert(0, WEB_DIR)

# Isolate test DB so integration tests never pollute real tracker.db
_TMP_DIR = tempfile.TemporaryDirectory()
os.environ["TRACKER_DB"] = os.path.join(_TMP_DIR.name, "test_tracker.db")

import server  # noqa: E402


async def _call(method: str, path_qs: str, body: bytes = b"", headers: list[tuple[bytes, bytes]] | None = None):
    path, _, qs = path_qs.partition("?")
    hdrs = [(b"host", b"testserver")] + (headers or [])
    if body:
        hdrs.append((b"content-type", b"application/json"))
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("utf-8"),
        "query_string": qs.encode("utf-8"),
        "headers": hdrs,
        "client": ("127.0.0.1", 0),
        "server": ("testserver", 80),
    }
    sent = False
    disconnect_event = asyncio.Event()

    async def receive():
        nonlocal sent
        if sent:
            await disconnect_event.wait()
            return {"type": "http.disconnect"}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    status = 500
    resp_headers: dict[str, str] = {}
    chunks: list[bytes] = []

    async def send(msg):
        nonlocal status
        if msg["type"] == "http.response.start":
            status = int(msg["status"])
            for k, v in msg.get("headers", []):
                resp_headers[k.decode("latin1").lower()] = v.decode("latin1")
        elif msg["type"] == "http.response.body":
            chunks.append(msg.get("body", b""))

    await server.app(scope, receive, send)
    raw = b"".join(chunks)
    if resp_headers.get("content-encoding") == "gzip":
        raw = gzip.decompress(raw)
    return status, resp_headers, raw


class TestApiIntegration(unittest.TestCase):
    def _run(self, coro):
        return asyncio.run(coro)

    def test_health_and_security_headers(self) -> None:
        st, hdr, raw = self._run(_call("GET", "/api/health"))
        self.assertEqual(st, 200)
        self.assertTrue(json.loads(raw)["ok"])
        self.assertIn("x-request-id", hdr)
        self.assertEqual(hdr.get("x-content-type-options"), "nosniff")
        self.assertEqual(hdr.get("x-frame-options"), "DENY")

    def test_war_room_gzip_and_bounds_clamping(self) -> None:
        st, hdr, raw = self._run(_call("GET", "/api/war-room?swing=999&adjust_by=true", headers=[(b"accept-encoding", b"gzip")]))
        self.assertEqual(st, 200)
        self.assertEqual(hdr.get("content-encoding"), "gzip")
        data = json.loads(raw)
        self.assertEqual(data["swing"], 10.0)
        self.assertEqual(len(data["seats"]), 224)

    def test_calibration_and_openapi(self) -> None:
        st, _, raw = self._run(_call("GET", "/api/calibration"))
        self.assertEqual(st, 200)
        cal = json.loads(raw)
        self.assertGreaterEqual(cal["n_paired"], 200)
        self.assertIn("variance_components", cal)
        self.assertIn("roc_curve", cal["logistic"])

        st, _, raw = self._run(_call("GET", "/api/openapi.json"))
        self.assertEqual(st, 200)
        spec = json.loads(raw)
        self.assertEqual(spec["openapi"], "3.1.0")
        self.assertIn("/api/calibration", spec["paths"])

    def test_history_and_geojson(self) -> None:
        st, _, raw = self._run(_call("GET", "/api/history-summary"))
        self.assertEqual(st, 200)
        h = json.loads(raw)
        self.assertEqual(h["total_flipped"] + h["held"], 224)
        self.assertEqual(h["tally_2018"]["BJP"], 104)

        st, _, raw = self._run(_call("GET", "/api/geojson/ac"))
        self.assertEqual(st, 200)
        self.assertEqual(len(json.loads(raw)["features"]), 224)

    def test_field_notes_roundtrip_and_validation(self) -> None:
        bad = json.dumps({"ac_no": 999}).encode()
        st, _, _ = self._run(_call("POST", "/api/field-notes", body=bad))
        self.assertEqual(st, 400)

        good = json.dumps({"ac_no": 173, "status": "Scouting", "readiness": 8, "booth_cov_pct": 60, "owner": "CI", "notes": "Test"}).encode()
        st, _, raw = self._run(_call("POST", "/api/field-notes", body=good))
        self.assertEqual(st, 200)
        self.assertTrue(json.loads(raw)["ok"])

        st, _, raw = self._run(_call("GET", "/api/field-notes"))
        self.assertEqual(st, 200)
        items = json.loads(raw)["items"]
        self.assertTrue(any(x["ac_no"] == 173 and x["owner"] == "CI" for x in items))

    def test_upload_schema_and_size_cap(self) -> None:
        bad = json.dumps({"dataset": "results", "csv_text": "a,b\n1,2\n"}).encode()
        st, _, _ = self._run(_call("POST", "/api/data/upload", body=bad))
        self.assertEqual(st, 400)

        huge = json.dumps({"dataset": "results", "csv_text": "a" * (5 * 1024 * 1024 + 50)}).encode()
        st, _, _ = self._run(_call("POST", "/api/data/upload", body=huge))
        self.assertEqual(st, 413)

    def test_metrics_completeness_and_cache_clear(self) -> None:
        st, _, raw = self._run(_call("GET", "/api/metrics"))
        self.assertEqual(st, 200)
        self.assertIn(b"ka_api_requests_total", raw)

        st, _, raw = self._run(_call("GET", "/api/data-completeness"))
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(raw)["total"], 8)

        st, _, raw = self._run(_call("POST", "/api/ops/clear-cache"))
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(raw)["remaining"], 0)

    def test_audit_passes_all_invariants_with_populated_db(self) -> None:
        # Ensure test DB has 1 row so SQLite WAL check succeeds deterministically
        with server._db() as conn:
            conn.execute(
                """CREATE TABLE IF NOT EXISTS items(
                    id TEXT PRIMARY KEY, source TEXT, published TEXT, fetched TEXT, title TEXT,
                    text TEXT, url TEXT, issues TEXT, parties TEXT, tone TEXT, tagger TEXT)"""
            )
            conn.execute("INSERT OR IGNORE INTO items VALUES('t1','news','2026-12-31T00:00:00+00:00','2026-12-31T00:00:00+00:00','t','t','https://example.com','','','neutral','t')")
            conn.commit()
        st, _, raw = self._run(_call("GET", "/api/audit"))
        self.assertEqual(st, 200)
        ad = json.loads(raw)
        self.assertTrue(ad["all_ok"], ad["checks"])
        self.assertEqual(ad["total"], 9)


if __name__ == "__main__":
    unittest.main(verbosity=2)
