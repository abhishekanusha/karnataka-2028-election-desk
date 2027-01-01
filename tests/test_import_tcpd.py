"""Importer checks, using a tiny invented two-seat table."""
import os
import sys
import unittest

import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import import_tcpd as it  # noqa: E402

TALLY = {2023: {"INC": 1, "BJP": 1}}


def table():
    rows = [(1, "INC", 60), (1, "BJP", 40), (2, "BJP", 70), (2, "JD (S)", 30)]
    return pd.DataFrame([
        {"Year": 2023, "Constituency_No": ac, "Poll_No": 0, "Candidate": f"C{i}", "Party": p, "Votes": v, "Valid_Votes": 100}
        for i, (ac, p, v) in enumerate(rows)
    ])


class TestImport(unittest.TestCase):
    def test_orders_by_votes_and_ignores_byelections(self):
        extra = table().iloc[[0]].assign(Poll_No=1, Votes=999)
        out = it.convert(pd.concat([table(), extra]), TALLY, seats=2)
        self.assertEqual(out["2023"]["1"][0]["party"], "INC")
        self.assertEqual(out["2023"]["2"][1], {"name": "C3", "party": "JD(S)", "votes": 30, "pct": 30.0})

    def test_rejects_bad_input(self):
        for bad in (table().drop(columns="Votes"), table()[table()["Constituency_No"] == 1], table().assign(Party="IND")):
            with self.assertRaises(it.ImportError_):
                it.convert(bad, TALLY, seats=2)


if __name__ == "__main__":
    unittest.main()
