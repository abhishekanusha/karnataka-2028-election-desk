"""Fetch real 2023 Karnataka MLA winners, runners-up, turnout, true vote %,
contested BJP/INC/JD(S) candidates, and Wikimedia Commons photos from Wikipedia API.
"""
from __future__ import annotations

import html
import json
import os
import re
import time
import urllib.parse
import urllib.request

OUT_PATH = r"C:\Users\user\.gemini\antigravity\scratch\karnataka-war-room-web\core\candidates_2023.json"
UA = "karnataka-war-room-edu/1.0 (https://en.wikipedia.org)"


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def strip_html(s: str) -> str:
    s = re.sub(r"<sup.*?</sup>", "", s, flags=re.S)
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def first_wiki_title(cell_html: str) -> str | None:
    m = re.search(r'href="/wiki/([^"#]+)"', cell_html)
    if not m:
        return None
    title = urllib.parse.unquote(m.group(1))
    if title.startswith(("File:", "Help:", "Special:", "Template:")):
        return None
    return title


def parse_num(s: str) -> float | None:
    s = strip_html(s).replace(",", "").replace("%", "").strip()
    try:
        return float(s)
    except ValueError:
        return None


def main() -> None:
    data = fetch_json(
        "https://en.wikipedia.org/w/api.php?action=parse&page=2023_Karnataka_Legislative_Assembly_election&prop=text&format=json"
    )["parse"]["text"]["*"]
    tables = re.findall(r"<table[^>]*>.*?</table>", data, flags=re.S)
    big_tables = [t for t in tables if len(re.findall(r"<tr[^>]*>.*?</tr>", t, flags=re.S)) > 200]
    if len(big_tables) < 2:
        raise RuntimeError(f"Expected >=2 large tables, got {len(big_tables)}")

    t_contested, t_results = big_tables[0], big_tables[1]

    # Parse Table 7: contested BJP/INC/JD(S) candidates per AC
    contested: dict[int, dict[str, str]] = {}
    for row_html in re.findall(r"<tr[^>]*>.*?</tr>", t_contested, flags=re.S)[2:]:
        cells = re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", row_html, flags=re.S)
        texts = [strip_html(c) for c in cells]
        # Detect row start: optional District rowspan cell
        idx = 1 if (len(texts) >= 2 and not texts[0].isdigit() and texts[1].isdigit()) else 0
        if idx >= len(texts) or not texts[idx].isdigit():
            continue
        ac = int(texts[idx])
        # After AC#, Name -> pairs of (empty/swatch, party, candidate) OR (party, candidate)
        rem = [x for x in texts[idx + 2 :] if x]
        # Extract candidate names for BJP, INC, JD(S)
        c_map = {}
        for i, tok in enumerate(rem):
            if tok in ("BJP", "INC", "JD(S)", "JDS") and i + 1 < len(rem):
                key = "JD(S)" if "JD" in tok else tok
                nxt = rem[i + 1]
                if nxt not in ("BJP", "INC", "JD(S)", "JDS", "—", "-"):
                    c_map[key] = nxt
        contested[ac] = c_map

    # Parse Table 17: results (turnout, winner + wiki link + true %, runner-up + wiki link + true %)
    records: dict[int, dict] = {}
    titles_to_fetch: set[str] = set()
    curr_district = ""
    for row_html in re.findall(r"<tr[^>]*>.*?</tr>", t_results, flags=re.S)[2:]:
        raw_cells = re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", row_html, flags=re.S)
        texts = [strip_html(c) for c in raw_cells]
        if not texts:
            continue
        if len(texts) >= 2 and not texts[0].isdigit() and texts[1].isdigit():
            curr_district = texts[0]
            offset = 1
        elif texts[0].isdigit():
            offset = 0
        else:
            continue
        ac = int(texts[offset])
        if ac < 1 or ac > 224:
            continue
        ac_name = texts[offset + 1]
        turnout = parse_num(texts[offset + 2])
        # Winner candidate cell
        w_idx = offset + 3
        w_name = texts[w_idx]
        w_title = first_wiki_title(raw_cells[w_idx])
        # Next cells: swatch(empty), party, votes, pct -> runner-up starts right after pct
        rest_start = w_idx + 1
        # Skip empty swatch cell if present
        if rest_start < len(texts) and texts[rest_start] == "":
            rest_start += 1
        w_party = texts[rest_start] if rest_start < len(texts) else ""
        w_votes = int(parse_num(texts[rest_start + 1]) or 0) if rest_start + 1 < len(texts) else 0
        w_pct = parse_num(texts[rest_start + 2]) if rest_start + 2 < len(texts) else None

        r_idx = rest_start + 3
        r_name = texts[r_idx] if r_idx < len(texts) else ""
        r_title = first_wiki_title(raw_cells[r_idx]) if r_idx < len(raw_cells) else None
        r_rest = r_idx + 1
        if r_rest < len(texts) and texts[r_rest] == "":
            r_rest += 1
        r_party = texts[r_rest] if r_rest < len(texts) else ""
        r_votes = int(parse_num(texts[r_rest + 1]) or 0) if r_rest + 1 < len(texts) else 0
        r_pct = parse_num(texts[r_rest + 2]) if r_rest + 2 < len(texts) else None

        # Check true others share
        others_pct = round(max(0.0, 100.0 - (w_pct or 0.0) - (r_pct or 0.0)), 2) if (w_pct is not None and r_pct is not None) else None

        if w_title:
            titles_to_fetch.add(w_title)
        if r_title:
            titles_to_fetch.add(r_title)

        records[ac] = {
            "ac_no": ac,
            "district_wiki": curr_district,
            "constituency": ac_name,
            "turnout_pct": turnout,
            "winner_name": w_name,
            "winner_party": w_party,
            "winner_votes": w_votes,
            "winner_pct": w_pct,
            "winner_wiki": f"https://en.wikipedia.org/wiki/{urllib.parse.quote(w_title)}" if w_title else None,
            "winner_title": w_title,
            "winner_photo": None,
            "runner_up_name": r_name,
            "runner_up_party": r_party,
            "runner_up_votes": r_votes,
            "runner_up_pct": r_pct,
            "runner_up_wiki": f"https://en.wikipedia.org/wiki/{urllib.parse.quote(r_title)}" if r_title else None,
            "runner_up_title": r_title,
            "runner_up_photo": None,
            "others_pct": others_pct,
            "contested": contested.get(ac, {}),
        }

    # Batch-fetch Wikimedia Commons / Wikipedia thumbnails (50 titles per call!)
    title_list = sorted(titles_to_fetch)
    photo_map: dict[str, str] = {}
    for i in range(0, len(title_list), 45):
        batch = title_list[i : i + 45]
        qs = urllib.parse.urlencode(
            {
                "action": "query",
                "titles": "|".join(batch),
                "prop": "pageimages",
                "piprop": "thumbnail",
                "pithumbsize": "240",
                "redirects": "1",
                "format": "json",
            }
        )
        try:
            resp = fetch_json("https://en.wikipedia.org/w/api.php?" + qs)
            qobj = resp.get("query", {})
            # Resolve redirects & normalizations
            norm = {n["from"]: n["to"] for n in qobj.get("normalized", [])}
            redir = {r["from"]: r["to"] for r in qobj.get("redirects", [])}
            pages_by_title = {
                pg.get("title"): pg.get("thumbnail", {}).get("source")
                for pg in qobj.get("pages", {}).values()
                if pg.get("thumbnail", {}).get("source")
            }
            for t in batch:
                cur = t.replace("_", " ")
                cur = norm.get(cur, cur)
                cur = redir.get(cur, cur)
                if cur in pages_by_title:
                    photo_map[t] = pages_by_title[cur]
        except Exception as err:
            print(f"Batch {i} photo error: {err}")
        time.sleep(0.15)

    w_photos = 0
    r_photos = 0
    for rec in records.values():
        wt = rec.pop("winner_title", None)
        rt = rec.pop("runner_up_title", None)
        if wt and wt in photo_map:
            rec["winner_photo"] = photo_map[wt]
            w_photos += 1
        if rt and rt in photo_map:
            rec["runner_up_photo"] = photo_map[rt]
            r_photos += 1

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(
            {
                "source": "https://en.wikipedia.org/wiki/2023_Karnataka_Legislative_Assembly_election",
                "count": len(records),
                "winner_photos": w_photos,
                "runner_up_photos": r_photos,
                "seats": {str(k): v for k, v in sorted(records.items())},
            },
            f,
            ensure_ascii=False,
            indent=2,
        )
    print(f"SAVED {len(records)} seats -> {OUT_PATH} | winner_photos={w_photos} | runner_up_photos={r_photos}")


if __name__ == "__main__":
    main()
