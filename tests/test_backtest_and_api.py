"""Backtest integrity and API write protection."""
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "core")]
os.environ.setdefault("TRACKER_DB", os.path.join(tempfile.mkdtemp(), "tracker.db"))

from starlette.testclient import TestClient  # noqa: E402

import backtest  # noqa: E402
import server  # noqa: E402


class TestBacktest(unittest.TestCase):
    def test_uses_all_seats_and_real_outcomes(self):
        r = backtest.run_backtest(server.BASE_DF)
        self.assertEqual((r["seats"], r["actual_seats"]), (224, 135))
        self.assertEqual(sum(f["seats"] for f in r["folds"]), 224)
        self.assertEqual(sum(b["count"] for b in r["reliability"]), 224)

    def test_held_out_outcomes_do_not_affect_their_own_fit(self):
        panel = backtest.load_panel(server.BASE_DF)
        held = panel["region"] == "Coast"
        before = backtest._fit(panel[~held])
        panel.loc[held, "m23"] = 99.0
        self.assertEqual(before, backtest._fit(panel[~held]))


class TestWriteGuard(unittest.TestCase):
    def setUp(self):
        os.environ.pop("ADMIN_TOKEN", None)

    def tearDown(self):
        os.environ.pop("ADMIN_TOKEN", None)

    def test_remote_write_rejected_without_token(self):
        c = TestClient(server.app, client=("203.0.113.5", 1))
        self.assertEqual(c.post("/api/ops/clear-cache").status_code, 401)
        self.assertEqual(c.get("/api/backtest").status_code, 200)

    def test_local_write_allowed_but_not_through_proxy(self):
        c = TestClient(server.app, client=("127.0.0.1", 1))
        self.assertEqual(c.post("/api/field-notes", json={"ac_no": 1}).status_code, 200)
        self.assertEqual(c.post("/api/ops/clear-cache", headers={"X-Forwarded-For": "1.2.3.4"}).status_code, 401)

    def test_token(self):
        os.environ["ADMIN_TOKEN"] = "s3cret"
        c = TestClient(server.app, client=("127.0.0.1", 1))
        self.assertEqual(c.post("/api/ops/clear-cache").status_code, 401)
        self.assertEqual(c.post("/api/ops/clear-cache", headers={"X-Admin-Token": "s3cret"}).status_code, 200)


if __name__ == "__main__":
    unittest.main()
