# india-macro

Markets and the economy for India and the United States, one page each, refreshed once a day.

Live site: https://saurabhroy.github.io/india-macro/ (India) and https://saurabhroy.github.io/india-macro/usa/ (United States)

## Pages

Each country is a single long page with a sticky section bar, markets first.

| Page | Sections | Sources |
|---|---|---|
| India (`/`) | At a glance · Markets (equities, sectors, India VIX, rupee, G-secs and T-bills, spreads, commodities) · Rates & policy (repo, real rate, G-sec curve, India–US 10-year spread) · Growth · Inflation · Labour · Activity · External · Credit & money · Sources | MoSPI, RBI, DPIIT, Commerce Ministry; NSE/BSE indices, FX and futures via Yahoo Finance; OECD via FRED |
| United States (`/usa/`) | At a glance · Markets (Treasuries, TIPS and breakevens, credit spreads, VIX, equities, dollar, commodities) · Fed (target, effective rate, fed funds futures path) · Growth · Labor · Inflation · Activity · Budget · Sources | BEA, BLS, Census, Fed, Treasury via FRED; Treasury par yield curve; Yahoo Finance |

The old section URLs (`gdp/`, `labour/`, `inflation/`, `financial/`, `external/`, `activity/`, `sources/`) redirect to the matching section of the India page.

## How it works

Three builders, run once a day by `.github/workflows/update-data.yml` at 00:35 UTC (06:05 IST), after the US close and before the Indian open:

1. `scripts/build_data.py` → `data/dashboard.json`: Indian official statistics (MoSPI API, RBI website and press releases, Commerce Ministry). Also records the day's RBI G-sec yields and T-bill cut-offs in `data/history/rbi_daily.csv`.
2. `scripts/build_markets.py` → `data/markets.json`: daily market series for both pages, with 1-day, 1-week, 1-month, year-to-date and 12-month changes computed in one place (percent for prices, basis points for yields and spreads, points for volatility). Also the US Treasury curve snapshots, the India G-sec curve, and the fed funds futures strip.
3. `scripts/build_usa.py` → `data/usa.json`: US macro series from FRED, with growth rates computed from levels by matching dates (so a month that was never published, such as October 2025, leaves a gap rather than a wrong comparison). The raw series are kept in `data/history/usa_fred.json` as a fallback.

`scripts/sources_web.py` holds the small fetchers (Yahoo Finance chart endpoint, FRED `fredgraph.csv`, Treasury par-yield CSV). Every source is fetched on its own; if one fails, the last good copy is kept and flagged on the page. No API keys are needed.

The front end is plain HTML + JavaScript with Observable Plot and d3 vendored in `assets/vendor/`: `assets/core.js` (shared charts, tables, header), `assets/india.js` and `assets/usa.js`. No build step.

## Run locally

```
python scripts/build_data.py           # India official statistics (about 8 minutes)
python scripts/build_markets.py        # markets, both countries (about 1 minute)
python scripts/build_usa.py            # US macro (about 2 minutes)
python -m http.server 8000             # then open http://localhost:8000
```

Python 3.10+ with the standard library only.
