# india-macro

A running read on the Indian economy: growth, jobs, inflation and financial conditions from Indian official statistics, in one set of charts updated every day.

Live site: https://saurabhroy.github.io/india-macro/

## Pages

| Page | What it shows | Source |
|---|---|---|
| Home | Key indicators, four summary questions, headline charts | all below |
| GDP | Real and nominal growth, demand components, GVA by sector, GDP deflator | MoSPI National Accounts (base 2022-23; 2011-12 for history) |
| Labour | Monthly unemployment, participation and employment; quarterly urban unemployment since 2018 | MoSPI PLFS |
| Inflation | CPI headline, rural/urban, divisions; WPI by major group | MoSPI CPI (base 2024), DPIIT WPI (base 2022-23) |
| Financial | Repo rate, real policy rate, G-sec yield curve, rupee, bank credit and money, market snapshot | RBI, FBIL |
| External | Balance of payments, capital flows, forex reserves, merchandise and services trade | RBI press releases; Commerce Ministry data bank |
| Activity | Industrial production by sector and use | MoSPI IIP (base 2022-23) |
| Sources | Refresh status, methods, data checks | — |

## How it works

* `scripts/build_data.py` pulls everything and writes `data/dashboard.json`.
  * `scripts/mospi.py` reads MoSPI's open API (`api.mospi.gov.in`, the backend of eSankhyiki). No key needed.
  * `scripts/rbi.py` reads the "Current Rates" panel on the RBI home page and the RBI reference-rate archive.
  * `scripts/rbi_pr.py` and `scripts/rbi_history.py` read RBI statistical press releases (weekly supplement, quarterly BoP, monthly services trade) and keep their history in `data/history/*.csv`. Backfill once with `python scripts/rbi_history.py 2017-01`.
  * `scripts/tradestat.py` reads monthly merchandise exports and imports from the Commerce Ministry's Export Import Data Bank into `data/history/merch_trade.csv`.
* Each section is fetched on its own. If a source is down, that section keeps its last good values and is flagged on the Sources page.
* The RBI only shows today's yields, so `data/history/rbi_daily.csv` builds up a daily history over time. `data/history/repo_rate.csv` holds the policy repo rate history (seeded from MPC decisions, extended automatically when the rate changes).
* `.github/workflows/update-data.yml` runs the build twice a day and commits any changes. GitHub Pages serves the static site from the repository root.
* The front end is plain HTML + JavaScript (`assets/app.js`) with Observable Plot and d3 vendored in `assets/vendor/`. No build step.

## Run locally

```
python scripts/build_data.py           # all sections (about 8 minutes)
python scripts/build_data.py cpi rbi   # just some sections
python -m http.server 8000             # then open http://localhost:8000
```

Python 3.10+ with the standard library only.
