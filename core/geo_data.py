"""Karnataka 31-district mapping and approximate constituency coordinates for AC #1..224.

Coordinates represent district headquarters with a deterministic radial offset per seat
so all 224 constituencies are individually visible and hoverable on st.pydeck_chart.
Replace with official KGIS/DataMeet GeoJSON polygons for exact boundary rendering.
"""
from __future__ import annotations

import math

import pandas as pd

# Real approximate district HQ coordinates (lat, lon) for Karnataka's 31 districts
DISTRICT_COORDS: dict[str, tuple[float, float]] = {
    "Belagavi": (15.8497, 74.4977),
    "Bagalkot": (16.1691, 75.6615),
    "Vijayapura": (16.8302, 75.7100),
    "Kalaburagi": (17.3297, 76.8343),
    "Yadgir": (16.7700, 77.1376),
    "Bidar": (17.9104, 77.5199),
    "Raichur": (16.2120, 77.3439),
    "Koppal": (15.3547, 76.1548),
    "Gadag": (15.4319, 75.6350),
    "Dharwad": (15.4589, 75.0078),
    "Uttara Kannada": (14.8000, 74.1300),
    "Haveri": (14.7951, 75.3991),
    "Vijayanagara": (15.2689, 76.3909),
    "Ballari": (15.1394, 76.9214),
    "Chitradurga": (14.2251, 76.3980),
    "Davanagere": (14.4644, 75.9218),
    "Shivamogga": (13.9299, 75.5681),
    "Udupi": (13.3409, 74.7421),
    "Chikkamagaluru": (13.3161, 75.7720),
    "Tumakuru": (13.3379, 77.1173),
    "Chikkaballapur": (13.4355, 77.7315),
    "Kolar": (13.1367, 78.1292),
    "Bengaluru Urban": (12.9716, 77.5946),
    "Bengaluru Rural": (13.2257, 77.5750),
    "Ramanagara": (12.7150, 77.2813),
    "Mandya": (12.5218, 76.8951),
    "Hassan": (13.0033, 76.1004),
    "Dakshina Kannada": (12.9141, 74.8560),
    "Kodagu": (12.4244, 75.7382),
    "Mysuru": (12.2958, 76.6394),
    "Chamarajanagar": (11.9261, 76.9437),
}


def district_for_ac(ac_no: int) -> str:
    """Return Karnataka district name for Assembly Constituency number 1..224."""
    if 1 <= ac_no <= 18:
        return "Belagavi"
    if 19 <= ac_no <= 25:
        return "Bagalkot"
    if 26 <= ac_no <= 33:
        return "Vijayapura"
    if ac_no in (34, 35) or 40 <= ac_no <= 46:
        return "Kalaburagi"
    if 36 <= ac_no <= 39:
        return "Yadgir"
    if 47 <= ac_no <= 52:
        return "Bidar"
    if 53 <= ac_no <= 59:
        return "Raichur"
    if 60 <= ac_no <= 64:
        return "Koppal"
    if 65 <= ac_no <= 68:
        return "Gadag"
    if 69 <= ac_no <= 75:
        return "Dharwad"
    if 76 <= ac_no <= 81:
        return "Uttara Kannada"
    if 82 <= ac_no <= 87:
        return "Haveri"
    if ac_no in (88, 89, 90, 96, 104):
        return "Vijayanagara"
    if 91 <= ac_no <= 95:
        return "Ballari"
    if 97 <= ac_no <= 102:
        return "Chitradurga"
    if ac_no == 103 or 105 <= ac_no <= 110:
        return "Davanagere"
    if 111 <= ac_no <= 117:
        return "Shivamogga"
    if 118 <= ac_no <= 122:
        return "Udupi"
    if 123 <= ac_no <= 127:
        return "Chikkamagaluru"
    if 128 <= ac_no <= 138:
        return "Tumakuru"
    if 139 <= ac_no <= 143:
        return "Chikkaballapur"
    if 144 <= ac_no <= 149:
        return "Kolar"
    if 150 <= ac_no <= 177:
        return "Bengaluru Urban"
    if 178 <= ac_no <= 181:
        return "Bengaluru Rural"
    if 182 <= ac_no <= 185:
        return "Ramanagara"
    if 186 <= ac_no <= 192:
        return "Mandya"
    if 193 <= ac_no <= 199:
        return "Hassan"
    if 200 <= ac_no <= 207:
        return "Dakshina Kannada"
    if 208 <= ac_no <= 209:
        return "Kodagu"
    if 210 <= ac_no <= 220:
        return "Mysuru"
    if 221 <= ac_no <= 224:
        return "Chamarajanagar"
    raise ValueError(f"Unknown ac_no: {ac_no}")


def attach_geo(df: pd.DataFrame) -> pd.DataFrame:
    """Attach district, lat, and lon with radial offsets inside each district."""
    out = df.copy()
    out["district"] = out["ac_no"].map(district_for_ac)
    lats, lons = [], []
    # Deterministic golden-angle sunflower spiral inside each district
    counts: dict[str, int] = {}
    for _, grp in out.groupby("district"):
        counts[grp["district"].iloc[0]] = len(grp)
    seen: dict[str, int] = {}
    for d in out["district"]:
        idx = seen.get(d, 0)
        seen[d] = idx + 1
        base_lat, base_lon = DISTRICT_COORDS[d]
        total = counts[d]
        if total == 1:
            lats.append(base_lat)
            lons.append(base_lon)
        else:
            radius = (0.045 if d == "Bengaluru Urban" else 0.085) * math.sqrt((idx + 0.5) / max(1, total)) * (
                1.8 if total >= 15 else 1.4
            )
            angle = idx * 2.399963229728653  # golden angle in radians
            lats.append(round(base_lat + radius * math.sin(angle), 5))
            lons.append(round(base_lon + radius * math.cos(angle), 5))
    out["lat"] = lats
    out["lon"] = lons
    return out
