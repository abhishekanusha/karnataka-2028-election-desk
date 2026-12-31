"""Embedded 2023 Karnataka assembly data and strategy playbook for the 2028 war room.

Source: Wikipedia's 2023 Karnataka Legislative Assembly election summary and Malavalli
constituency page (winner and runner-up votes only). Verify against official ECI
records and load full candidate-level results.csv before campaign use.
"""
from __future__ import annotations

import re

import numpy as np
import pandas as pd

MAJORITY = 113

RAW_SEATS = (
    "1 Nippani B73348 N66056;2 Chikkodi-Sadalga I128349 B49840;3 Athani I131404 B55282;"
    "4 Kagwad I83887 B74560;5 Kudachi I85321 B60078;6 Raibag B57500 O54930;"
    "7 Hukkeri B103574 I42551;8 Arabhavi B115402 O43862;9 Gokak B105313 I79901;"
    "10 Yemkanmardi I100290 B43079;11 Belgaum Uttar I69184 B64953;12 Belgaum Dakshin B77094 O64786;"
    "13 Belgaum Rural I107619 B51603;14 Khanapur B91834 I37205;15 Kittur I77536 B74543;"
    "16 Bailhongal I58408 B55630;17 Saundatti Yellamma I71224 B56529;18 Ramdurg I80294 B68564;"
    "19 Mudhol I77298 B59963;20 Terdal B77265 I66529;21 Jamkhandi B81937 I77221;"
    "22 Bilgi I95652 B84523;23 Badami I65845 B56120;24 Bagalkot I79336 B73458;"
    "25 Hungund I78434 B48427;26 Muddebihal I79483 B71846;27 Devar Hippargi J65952 B45777;"
    "28 Basavana Bagevadi I68126 B43263;29 Babaleshwar I93923 B78707;30 Bijapur City B94211 I85978;"
    "31 Nagathan I78990 B48275;32 Indi I71785 J61456;33 Sindagi I87621 B79813;"
    "34 Afzalpur I55598 O51719;35 Jevargi I70810 J60532;36 Shorapur I113559 B88336;"
    "37 Shahapur I78353 B52326;38 Yadgir I53802 B50129;39 Gurmitkal J72297 I69718;"
    "40 Chittapur I81323 B67683;41 Sedam I93377 B49816;42 Chincholi B69963 I69105;"
    "43 Gulbarga Rural B84466 I71839;44 Gulbarga Dakshin I87345 B66297;45 Gulbarga Uttar I80973 B78261;"
    "46 Aland I89508 B79160;47 Basavakalyan B92920 I78505;48 Humnabad B75515 I73921;"
    "49 Bidar South B49872 I48609;50 Bidar I69165 J58385;51 Bhalki I99451 B71745;"
    "52 Aurad B81382 I71813;53 Raichur Rural I89140 B75283;54 Raichur B69655 I65923;"
    "55 Manvi I66922 B59203;56 Devadurga J99544 B65288;57 Lingsugur B58769 I55960;"
    "58 Sindhanur I73645 B51703;59 Maski I79566 B66513;60 Kushtagi B92915 I83269;"
    "61 Kanakagiri I106164 B63532;62 Gangawati K66213 I57947;63 Yelburga I94330 B77149;"
    "64 Koppal I90430 B54170;65 Shirahatti B74489 O45969;66 Gadag I89958 B74828;"
    "67 Ron I94865 B70177;68 Nargund B72835 I71044;69 Navalgund I86081 B63882;"
    "70 Kundgol B76105 I40764;71 Dharwad I89333 B71296;72 Hubli-Dharwad East I85426 B53056;"
    "73 Hubli-Dharwad Central B95064 I60775;74 Hubli-Dharwad West B101410 I62717;"
    "75 Kalghatgi I85761 B71404;76 Haliyal I57240 B53617;77 Karwar I77445 B75307;"
    "78 Kumta B59965 J59289;79 Bhatkal I100442 B67771;80 Sirsi I76887 B68175;"
    "81 Yellapur B74699 I70695;82 Hangal I94590 B72645;83 Shiggaon B100016 I64038;"
    "84 Haveri I93827 B81912;85 Byadgi I97740 B73899;86 Hirekerur I85378 B70358;"
    "87 Ranebennur I71830 B62030;88 Hoovina Hadagali B73200 I71756;89 Hagaribommanahalli J84023 I72679;"
    "90 Vijayanagara I104863 B71140;91 Kampli I100424 B76333;92 Siruguppa I90862 B53830;"
    "93 Bellary I103836 B74536;94 Bellary City I86440 K48577;95 Sandur I85223 B49701;"
    "96 Kudligi I104753 B50403;97 Molakalmuru I109459 B87310;98 Challakere I67952 J51502;"
    "99 Chitradurga I122021 B68721;100 Hiriyur I92050 B61728;101 Hosadurga I81050 B48234;"
    "102 Holalkere B88732 I83050;103 Jagalur I50765 B49891;104 Harapanahalli O70194 B56349;"
    "105 Harihar B63924 I59620;106 Davanagere North I94019 B69547;107 Davanagere South I84298 B56410;"
    "108 Mayakonda I70916 O37614;109 Channagiri I78263 O61828;110 Honnali I92392 B74832;"
    "111 Shimoga Rural J86340 B71198;112 Bhadravati I66208 J63503;113 Shimoga B96490 I68816;"
    "114 Tirthahalli B84563 I72322;115 Shikaripura B81810 O70802;116 Sorab I98912 B54650;"
    "117 Sagar I88988 B72966;118 Byndoor B98628 I82475;119 Kundapura B102424 I60868;"
    "120 Udupi B97079 I64303;121 Kapu B80559 I67555;122 Karkala B77028 I72426;"
    "123 Sringeri I59171 B58970;124 Mudigere I50843 B50121;125 Chikmagalur I85054 B79128;"
    "126 Tarikere I63086 B50955;127 Kadur I75476 B63469;128 Chiknayakanhalli J71036 B60994;"
    "129 Tiptur I71999 B54347;130 Turuvekere J68163 B58240;131 Kunigal I74724 B48151;"
    "132 Tumkur City B59165 J55967;133 Tumkur Rural B89191 J84597;134 Koratagere I79099 J64752;"
    "135 Gubbi I60520 B51979;136 Sira I86084 J56834;137 Pavagada I83062 J72181;"
    "138 Madhugiri I91166 J55643;139 Gauribidanur O83837 I46551;140 Bagepalli I82128 B62949;"
    "141 Chikkaballapur I86224 B75582;142 Sidlaghatta J68932 O52160;143 Chintamani I97324 J68272;"
    "144 Srinivaspur J95463 I85020;145 Mulbagal J94254 I67986;146 Kolar Gold Field I81569 B31102;"
    "147 Bangarapet I77292 J72581;148 Kolar I83990 J53229;149 Malur I50955 B50707;"
    "150 Yelahanka B141538 I77428;151 K R Puram B139925 I115624;152 Byatarayanapura I160182 B121978;"
    "153 Yeshwantpur B169149 J154031;154 Rajarajeshwarinagar B127980 I116138;"
    "155 Dasarahalli B91289 J82095;156 Mahalakshmi Layout B96424 I45259;"
    "157 Malleshwaram B80606 I39304;158 Hebbal I91838 B61084;159 Pulakeshinagar I87316 O25106;"
    "160 Sarvagnanagar I118783 B63015;161 C V Raman Nagar B69228 I52833;"
    "162 Shivajinagar I64913 B41719;163 Shanti Nagar I61030 B53905;164 Gandhi Nagar I54118 B54013;"
    "165 Rajaji Nagar B58624 I50564;166 Govindraj Nagar I82134 B69618;167 Vijay Nagar I80157 B72833;"
    "168 Chamrajpet I77631 B23678;169 Chickpet B57299 I45186;170 Basavanagudi B78854 I23876;"
    "171 Padmanabhanagar B98750 I43575;172 BTM Layout I68557 B59335;173 Jayanagar B57797 I57781;"
    "174 Mahadevapura B181731 I137230;175 Bommanahalli B113574 I89359;"
    "176 Bangalore South B196220 I146521;177 Anekal I134797 B103472;178 Hoskote I107220 B102145;"
    "179 Devanahalli I73058 J68427;180 Doddaballapur B85144 I53391;181 Nelamangala I84229 J52251;"
    "182 Magadi I94650 J82811;183 Ramanagara I87690 J76975;184 Kanakapura I143023 J20631;"
    "185 Channapatna J96592 B80677;186 Malavalli I106498 J59652;187 Maddur I87019 J62906;"
    "188 Melukote K91151 J80289;189 Mandya I61411 J59392;190 Shrirangapattana I72817 J61680;"
    "191 Nagamangala I90634 J86220;192 Krishnarajapet J80646 I58302;"
    "193 Shravanabelagola J85668 I79023;194 Arsikere I98375 J78198;195 Belur B63571 I55835;"
    "196 Hassan J85176 B77322;197 Holenarasipur J88103 I84951;198 Arkalgud J74643 O55038;"
    "199 Sakleshpur B58604 J56548;200 Belthangady B101004 I82788;201 Moodabidri B86925 I64457;"
    "202 Mangalore City North B103531 I70609;203 Mangalore City South B91437 I67475;"
    "204 Mangalore I83219 B60429;205 Bantval B93324 I85042;206 Puttur I66607 O62458;"
    "207 Sullia B93911 I53037;208 Madikeri I84879 B80466;209 Virajpet I83791 B79500;"
    "210 Periyapatna I85944 J66269;211 Krishnarajanagara I104502 J78863;212 Hunsur J94666 I92254;"
    "213 Heggadadevankote I84359 B49420;214 Nanjangud I109125 B61518;"
    "215 Chamundeshwari J104873 I79373;216 Krishnaraja B73670 I66457;217 Chamaraja I72931 B68837;"
    "218 Narasimharaja I83480 B52360;219 Varuna I116856 B70811;220 T Narasipur I77884 J59265;"
    "221 Hanur J75632 I57978;222 Kollegal I108363 B48844;223 Chamarajanagar I83858 B76325;"
    "224 Gundlupet I107794 B71119"
)

PARTY_NAMES = {
    "I": "Congress",
    "B": "BJP",
    "J": "JD(S)",
    "N": "NCP",
    "K": "Other party",
    "O": "Independent",
}
PARTY_CODES = {
    "I": "INC",
    "B": "BJP",
    "J": "JDS",
    "N": "NCP",
    "K": "OTH",
    "O": "IND",
}
PARTY_COLORS = {
    "Congress": "#2563EB",
    "BJP": "#EA580C",
    "JD(S)": "#059669",
    "NCP": "#7C3AED",
    "Other party": "#D97706",
    "Independent": "#64748B",
}
PARTY_CODE_COLORS = {
    "INC": "#2563EB",
    "BJP": "#EA580C",
    "JDS": "#059669",
    "NCP": "#7C3AED",
    "OTH": "#D97706",
    "IND": "#64748B",
}

BY_ELECTION_LOST_2024 = {
    83: "Shiggaon (BJP → Congress in 2024 by-election)",
    185: "Channapatna (JD(S) → Congress in 2024 by-election)",
}

REGIONS = [
    {
        "name": "Kittur and north-west",
        "match": lambda n: n <= 33 or 65 <= n <= 87,
        "message": "Drought, irrigation water and crop prices",
        "proof": "Ask for dated plans on Krishna and Mahadayi works",
        "color": "#2563EB",
        "icon": ":material/water_drop:",
    },
    {
        "name": "Kalyana Karnataka",
        "match": lambda n: 34 <= n <= 64 or 88 <= n <= 96,
        "message": "Jobs and development funds owed to the region",
        "proof": "Show funds promised against funds spent",
        "color": "#7C3AED",
        "icon": ":material/work:",
    },
    {
        "name": "Central and Malnad",
        "match": lambda n: 97 <= n <= 117 or 123 <= n <= 127,
        "message": "Farm income, areca and drought relief",
        "proof": "Collect unpaid relief and procurement cases",
        "color": "#0D9488",
        "icon": ":material/agriculture:",
    },
    {
        "name": "Coast",
        "match": lambda n: 118 <= n <= 122 or 200 <= n <= 207,
        "message": "Local jobs, fisheries and roads",
        "proof": "Pledge named local projects",
        "color": "#0284C7",
        "icon": ":material/sailing:",
    },
    {
        "name": "Old Mysuru",
        "match": lambda n: 128 <= n <= 149 or 178 <= n <= 199 or n >= 208,
        "message": "Cauvery water, farm distress and vote transfer",
        "proof": "Joint village meetings by both partners",
        "color": "#059669",
        "icon": ":material/handshake:",
    },
    {
        "name": "Bengaluru",
        "match": lambda n: 150 <= n <= 177,
        "message": "Roads, traffic, garbage, water and prices",
        "proof": "Ward-wise fix list with dates",
        "color": "#EA580C",
        "icon": ":material/location_city:",
    },
]

TIER_ORDER = ["thin", "first", "fight", "build", "hold", "far"]
TIERS = {
    "thin": {
        "label": "Thin hold",
        "rule": "Alliance won by under 5 points",
        "action": "Visit every booth, settle local complaints, watch for rebels",
        "effort_pct": 18,
        "color": "#7C3AED",
        "badge_color": "violet",
    },
    "first": {
        "label": "Win first",
        "rule": "Lost by under 5 points",
        "action": "Early candidate, full booth teams, monthly survey",
        "effort_pct": 35,
        "color": "#EA580C",
        "badge_color": "orange",
    },
    "fight": {
        "label": "Fight hard",
        "rule": "Lost by 5 to 12 points",
        "action": "Build a local issue campaign, then survey again before adding money",
        "effort_pct": 30,
        "color": "#D97706",
        "badge_color": "yellow",
    },
    "build": {
        "label": "Build",
        "rule": "Lost by 12 to 25 points, or finished third or lower",
        "action": "Recruit booth workers and develop a new local face",
        "effort_pct": 7,
        "color": "#0D9488",
        "badge_color": "blue",
    },
    "hold": {
        "label": "Safe hold",
        "rule": "Alliance won by 5 points or more",
        "action": "Keep the sitting team working, lend workers to nearby seats",
        "effort_pct": 10,
        "color": "#059669",
        "badge_color": "green",
    },
    "far": {
        "label": "Long shot",
        "rule": "Lost by over 25 points",
        "action": "Hold a basic presence only",
        "effort_pct": 0,
        "color": "#64748B",
        "badge_color": "gray",
    },
}

COUNTER_MOVES = [
    {
        "topic": "Drought relief",
        "move": "Blames the Centre for thin drought relief",
        "answer": "Set out what was released and when, then ask what reached each farmer",
        "prepare": "Village-level payment records",
        "color": "orange",
    },
    {
        "topic": "Guarantees",
        "move": "Says the alliance will stop the guarantees",
        "answer": "State early and in writing which schemes continue",
        "prepare": "A costed welfare pledge both parties sign",
        "color": "blue",
    },
    {
        "topic": "New schemes",
        "move": "Announces new schemes before the polls",
        "answer": "Ask what is funded and what earlier promise is still unpaid",
        "prepare": "A promise-versus-payment tracker",
        "color": "violet",
    },
    {
        "topic": "Seat sharing",
        "move": "Targets alliance seat quarrels",
        "answer": "Publish the seat split early with one joint campaign",
        "prepare": "A dispute panel in each district",
        "color": "green",
    },
    {
        "topic": "Past scandals",
        "move": "Raises past BJP government scandals",
        "answer": "Answer with facts and field candidates with clean records",
        "prepare": "A background check on every aspirant",
        "color": "red",
    },
]

CALENDAR_PHASES = [
    {
        "phase": "1. District committees",
        "window": "Jan to Mar 2027",
        "start": "2027-01-01",
        "end": "2027-03-31",
        "color": "#2563EB",
        "goal": "Agree a joint committee per district; survey the 'Win first' and 'Thin hold' seats.",
    },
    {
        "phase": "2. Seat split & booths",
        "window": "Apr to Jun 2027",
        "start": "2027-04-01",
        "end": "2027-06-30",
        "color": "#7C3AED",
        "goal": "Settle the seat split in principle; appoint a booth team in every priority booth.",
    },
    {
        "phase": "3. Early candidates",
        "window": "Jul to Sep 2027",
        "start": "2027-07-01",
        "end": "2027-09-30",
        "color": "#0D9488",
        "goal": "Name candidates early in clear seats; run the region campaigns.",
    },
    {
        "phase": "4. Re-survey & pivot",
        "window": "Oct to Dec 2027",
        "start": "2027-10-01",
        "end": "2027-12-31",
        "color": "#D97706",
        "goal": "Re-survey; move effort from seats that are not responding to those that are.",
    },
    {
        "phase": "5. Manifesto & full list",
        "window": "Jan to Mar 2028",
        "start": "2028-01-01",
        "end": "2028-03-31",
        "color": "#EA580C",
        "goal": "Release the manifesto; finish all candidates.",
    },
    {
        "phase": "6. Turnout & polling",
        "window": "Apr to May 2028",
        "start": "2028-04-01",
        "end": "2028-05-31",
        "color": "#059669",
        "goal": "Turnout plan booth by booth; follow silence-period and exit poll rules.",
    },
]

SOURCE_WIKI_2023 = "https://en.wikipedia.org/wiki/2023_Karnataka_Legislative_Assembly_election"
SOURCE_MALAVALLI = "https://en.wikipedia.org/wiki/Malavalli_Assembly_constituency"
SOURCE_JDS_ASK = "https://www.uniindia.com/south-india/politics-jds-bargaining-80-seats-in-ktk-polls/276152"

_ROW_RE = re.compile(r"^(\d+) (.+) ([IBJNKO])(\d+) ([IBJNKO])(\d+)$")


def _find_region(ac_no: int) -> dict:
    for region in REGIONS:
        if region["match"](ac_no):
            return region
    raise ValueError(f"No region matched ac_no={ac_no}")


def load_war_room_seats() -> pd.DataFrame:
    """Parse all 224 constituencies into a structured DataFrame."""
    rows = []
    for entry in RAW_SEATS.split(";"):
        m = _ROW_RE.match(entry.strip())
        if not m:
            raise ValueError(f"Unparseable seat row: {entry!r}")
        ac_no = int(m.group(1))
        name = m.group(2)
        w_raw, w_votes = m.group(3), int(m.group(4))
        r_raw, r_votes = m.group(5), int(m.group(6))
        ours_2023 = w_raw in ("B", "J")
        top2_margin_pct = 100.0 * (w_votes - r_votes) / (w_votes + r_votes)
        third_or_lower = (not ours_2023) and (r_raw not in ("B", "J"))

        if ours_2023:
            tier_key = "thin" if top2_margin_pct < 5 else "hold"
        elif third_or_lower:
            tier_key = "build"
        elif top2_margin_pct < 5:
            tier_key = "first"
        elif top2_margin_pct < 12:
            tier_key = "fight"
        elif top2_margin_pct < 25:
            tier_key = "build"
        else:
            tier_key = "far"

        if w_raw == "J" or ((not ours_2023) and r_raw == "J"):
            partner = "JD(S)"
        elif w_raw == "B" or r_raw == "B":
            partner = "BJP"
        else:
            partner = "To be decided"

        region = _find_region(ac_no)
        tier = TIERS[tier_key]
        rows.append(
            {
                "ac_no": ac_no,
                "constituency": name,
                "region": region["name"],
                "region_message": region["message"],
                "region_proof": region["proof"],
                "region_color": region["color"],
                "winner_code": PARTY_CODES[w_raw],
                "winner": PARTY_NAMES[w_raw],
                "winner_votes": w_votes,
                "runner_up_code": PARTY_CODES[r_raw],
                "runner_up": PARTY_NAMES[r_raw],
                "runner_up_votes": r_votes,
                "vote_margin": w_votes - r_votes,
                "top2_margin_pct": round(top2_margin_pct, 2),
                "top2_total": w_votes + r_votes,
                "ours_2023": ours_2023,
                "by_election_lost_2024": ac_no in BY_ELECTION_LOST_2024,
                "by_election_note": BY_ELECTION_LOST_2024.get(ac_no, ""),
                "third_or_lower": third_or_lower,
                "tier_key": tier_key,
                "tier_label": tier["label"],
                "tier_color": tier["color"],
                "tier_badge": tier["badge_color"],
                "tier_action": tier["action"],
                "partner": partner,
            }
        )
    df = pd.DataFrame(rows).sort_values("ac_no").reset_index(drop=True)
    return df


def apply_swing(df: pd.DataFrame, swing: float, adjust_byelections: bool = False) -> pd.DataFrame:
    """Apply a uniform top-two swing (-10 to +10 points) to all 224 seats."""
    out = df.copy()
    if adjust_byelections:
        out["ours_base"] = out["ours_2023"] & (~out["by_election_lost_2024"])
        out["effective_winner"] = np.where(out["by_election_lost_2024"], "Congress", out["winner"])
        out["effective_tier_key"] = np.where(out["by_election_lost_2024"], "first", out["tier_key"])
        out["effective_tier_label"] = np.where(
            out["by_election_lost_2024"], "Win-back (2024 by-poll)", out["tier_label"]
        )
    else:
        out["ours_base"] = out["ours_2023"]
        out["effective_winner"] = out["winner"]
        out["effective_tier_key"] = out["tier_key"]
        out["effective_tier_label"] = out["tier_label"]

    # Positive swing flips non-held, non-third-party seats when 2 * swing > top2 margin.
    # For 2024 by-election win-backs under adjust_byelections, 2024 vote margins are not
    # in the top-2 2023 table, so they are flagged as needing survey rather than auto-flipped.
    known_gap = (~out["third_or_lower"]) & (~(adjust_byelections & out["by_election_lost_2024"]))
    out["flip_gain"] = (~out["ours_base"]) & known_gap & (swing > 0) & (2.0 * swing > out["top2_margin_pct"])
    out["flip_loss"] = out["ours_base"] & (swing < 0) & (2.0 * (-swing) > out["top2_margin_pct"])
    out["projected_ours"] = (out["ours_base"] & (~out["flip_loss"])) | out["flip_gain"]
    out["swing_status"] = np.select(
        [
            out["flip_gain"],
            out["flip_loss"],
            out["ours_base"],
        ],
        [
            "Projected gain",
            "At risk (loss)",
            "Held",
        ],
        default="Opposition lead",
    )
    return out


def swing_to_majority(df: pd.DataFrame, adjust_byelections: bool = False) -> tuple[float, int, int]:
    """Return (required_swing_pts, base_seats, needed_seats)."""
    base = df["ours_2023"] & (~df["by_election_lost_2024"]) if adjust_byelections else df["ours_2023"]
    base_count = int(base.sum())
    need = max(0, MAJORITY - base_count)
    if need == 0:
        return 0.0, base_count, 0
    eligible = df[(~base) & (~df["third_or_lower"]) & (~(adjust_byelections & df["by_election_lost_2024"]))]
    gaps = sorted((eligible["top2_margin_pct"] / 2.0).tolist())
    if len(gaps) < need:
        return float("nan"), base_count, need
    return float(gaps[need - 1]), base_count, need


def build_top2_seat_grid_df(df: pd.DataFrame) -> pd.DataFrame:
    """Adapt the embedded 224-seat DataFrame to match tracker.target_seats() schema."""
    return pd.DataFrame(
        {
            "ac_no": df["ac_no"],
            "constituency": df["constituency"],
            "region": df["region"],
            "winner": df["winner_code"],
            "winner_name": df["winner"],
            "winner_margin": df["vote_margin"],
            "margin_pct": df["top2_margin_pct"],
            "bjp_jds_votes": np.where(
                df["winner_code"].isin(["BJP", "JDS"]),
                df["winner_votes"]
                + np.where(df["runner_up_code"].isin(["BJP", "JDS"]), df["runner_up_votes"], 0),
                np.where(df["runner_up_code"].isin(["BJP", "JDS"]), df["runner_up_votes"], 0),
            ),
            "best_rival_votes": np.where(
                ~df["winner_code"].isin(["BJP", "JDS"]),
                df["winner_votes"],
                np.where(~df["runner_up_code"].isin(["BJP", "JDS"]), df["runner_up_votes"], 0),
            ),
            "group": np.where(df["ours_2023"], "defend", "needs swing"),
            "tier_label": df["tier_label"],
            "partner": df["partner"],
            "by_election_lost_2024": df["by_election_lost_2024"],
        }
    )


def simulate_top2_baseline(df: pd.DataFrame, swing: float, sims: int = 2000, seed: int = 1) -> np.ndarray:
    """Top-two fallback simulation when candidate-level results.csv is absent."""
    lead = np.where(df["ours_2023"], df["top2_margin_pct"], -df["top2_margin_pct"])
    # Exclude third-party seats from swingability with a conservative negative baseline gap
    lead = np.where(df["third_or_lower"], -np.maximum(df["top2_margin_pct"], 25.0), lead)
    rng = np.random.default_rng(seed)
    moves = swing + rng.normal(0, 2, (sims, 1)) + rng.normal(0, 4, (sims, len(lead)))
    return (lead + 2.0 * moves > 0).sum(axis=1)
