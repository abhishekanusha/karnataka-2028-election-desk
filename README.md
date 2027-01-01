# Karnataka 2028 Election Intelligence Desk

Editorial newsroom-style election analytics platform built on **Starlette + Uvicorn ASGI**, **React 18 + Tailwind CSS (no-build SPA)**, **Apache ECharts 5**, **Leaflet GeoJSON**, and **SQLite WAL**.

## Run locally

```powershell
cd C:\Users\user\.gemini\antigravity\scratch\karnataka-war-room-web
pip install -r requirements.txt
py -3 server.py
```

Open `http://127.0.0.1:8000`. Run tests with `py -3 tests/test_production.py`.

Write actions (field notes, CSV upload, refresh, clear cache) work from the same machine. For Docker or a hosted deploy, set `ADMIN_TOKEN`; the app asks for it on the first write.

## Model accuracy
`/api/backtest` (shown in the Bayesian Lab) predicts 2023 seats from 2018 margins, leaving one region out at a time. The margin-plus-swing model beats "same winner as 2018" but scores worse than giving every seat the same win rate. Treat seat-level probabilities as scenario tools, not forecasts. The Lab's reliability chart is a simulation self-consistency check, not a measure of accuracy.

## Key Modules & Tabs
- **Overview**: 224-seat Vidhana Soudha hemicycle (`113` centerline), majority odds needle, coalition bar, regional tile matrix, swing curve, closest flips, and **localStorage Scenario Comparison**.
- **Choropleth Map**: Official **224 AC boundary polygons** (`core/karnataka_ac.geojson`), **30 pre-Vijayanagara district overlay**, **28 Lok Sabha PC zoom**, and 6 layers (*Winner, Margin, Turnout, Frag, 18→23 Flips, Swing*).
- **MLAs & Duel**: 224 real 2023 records (`87` Wikimedia portraits, `SC/ST/GEN` reservations), **same-seat or cross-seat Contestant vs Contestant Duel** with live news sentiment, sigmoid win probability, post-mortem flip blueprint, editable caste/community bloc simulator, 4-panel forensics (*OLS, HHI quadrants, split-vote, 28 LS PC roll-up*), Cards/Table views, and CSV export.
- **History 18→23**: All 224 verified 2018 vs 2023 results (`115` flipped seats, `109` held) with Sankey flow, transition matrix, and regional bars.
- **Bayesian Lab**: Normal–Normal conjugate poll updater, seat bridge waterfall, Leave-One-Region-Out `-3 pt` stress test, tipping seat `#113`, and 10-bin calibration curve.
- **Quant & Budget / Seat Sharing**: 3,000-run Cholesky Monte Carlo, tornado, concave water-filling budget optimizer, Pareto frontier, and coalition swap simulator.
- **Field Ops & Hub**: Writable SQLite `field_notes` tracker (also editable directly inside every **Seat Drawer**), schema-validated browser CSV upload (`5 MB` cap), and live **Data Completeness Ledger**.
- **Briefing Deck**: Print-to-PDF (`@media print`) and standalone `.html` strategy briefing export.
- **System & Ops**: GZip compression, security headers, `X-Request-ID`, 10s RSS refresh rate limit, per-endpoint `p50/p95` telemetry, Prometheus `/api/metrics`, and `/api/audit` (`8/8` checks).

## Data Honesty Notes
- **2018 & 2023 results + 2023 portraits**: Wikipedia / Wikimedia Commons (verify final counts and `#83 Shiggaon`, `#185 Channapatna` 2024 by-elections against ECI).
- **Not fabricated / uploadable when you have official sheets**: Form-26 affidavits, constituency-level caste vote counts (ECI does not publish them), actual MLALAD spent amounts, and full 3rd+ vote CSV (`results.csv`).
- **Companion Streamlit app**: remains available separately at `http://127.0.0.1:8501`.
