"""Import all-candidate Assembly results from a TCPD Lok Dhaba CSV.

    python import_tcpd.py Karnataka_AE.csv

Writes core/results_all.json for 2013, 2018 and 2023, and refuses to write if
the file disagrees with the known seat tallies or does not cover all 224 seats.
By-elections (Poll_No > 0) are excluded.
"""
from __future__ import annotations

import json
import os
import sys

import pandas as pd

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "core", "results_all.json")
REQUIRED = ["Year", "Constituency_No", "Poll_No", "Candidate", "Party", "Votes", "Valid_Votes"]
KNOWN_TALLIES = {
    2013: {"INC": 122, "BJP": 40, "JD(S)": 40},
    2018: {"BJP": 104, "INC": 80, "JD(S)": 37},
    2023: {"INC": 135, "BJP": 66, "JD(S)": 19},
}
PARTY_ALIASES = {"JD (S)": "JD(S)", "JDS": "JD(S)"}


class ImportError_(ValueError):
    pass


def convert(df: pd.DataFrame, tallies: dict = KNOWN_TALLIES, seats: int = 224) -> dict:
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        raise ImportError_(f"Missing columns {missing}. Found: {list(df.columns)}")
    if "State_Name" in df.columns:
        df = df[df["State_Name"].astype(str).str.startswith(("Karnataka", "Mysore"))]
    df = df[df["Year"].isin(tallies) & (df["Poll_No"].fillna(0) == 0)].copy()
    df["Party"] = df["Party"].astype(str).str.strip().replace(PARTY_ALIASES)

    out, problems = {}, []
    for year, expected in tallies.items():
        sub = df[df["Year"] == year]
        found = sorted(sub["Constituency_No"].dropna().astype(int).unique())
        if found != list(range(1, seats + 1)):
            problems.append(f"{year}: {len(found)} of {seats} constituencies")
            continue
        rows = {}
        for ac, g in sub.groupby(sub["Constituency_No"].astype(int)):
            g = g.sort_values("Votes", ascending=False)
            valid = float(g["Valid_Votes"].iloc[0])
            if not valid > 0 or g["Votes"].sum() > valid * 1.001:
                problems.append(f"{year} AC {ac}: candidate votes exceed valid votes")
            rows[str(ac)] = [
                {"name": str(r.Candidate), "party": r.Party, "votes": int(r.Votes),
                 "pct": round(100.0 * float(r.Votes) / valid, 2) if valid > 0 else None}
                for r in g.itertuples()
            ]
        winners = pd.Series([c[0]["party"] for c in rows.values()]).value_counts()
        for party, n in expected.items():
            if int(winners.get(party, 0)) != n:
                problems.append(f"{year}: {party} won {int(winners.get(party, 0))} in file, expected {n}")
        out[str(year)] = rows
    if problems:
        raise ImportError_("Import rejected:\n  " + "\n  ".join(problems[:20]))
    return out


def main(path: str) -> None:
    data = convert(pd.read_csv(path, low_memory=False))
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"source": "TCPD Lok Dhaba", "file": os.path.basename(path), "years": data}, f, ensure_ascii=False)
    print(f"Wrote {OUT}: {sum(len(c) for y in data.values() for c in y.values())} candidate rows")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    try:
        main(sys.argv[1])
    except ImportError_ as exc:
        sys.exit(str(exc))
