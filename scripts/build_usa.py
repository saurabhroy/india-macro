"""Build data/usa.json: the US macro data behind the United States page.

Run from the repository root:  python scripts/build_usa.py

Every series comes from FRED (St. Louis Fed), which republishes the statistical agencies'
releases (BEA, BLS, Census, Treasury, Federal Reserve) and the Atlanta Fed's GDPNow. Market
data for the page (yields, spreads, equities, the fed funds futures strip) are in
data/markets.json, built by scripts/build_markets.py.

Growth rates are computed here from the published levels so the method is the same for every
series: q/q annualised = ((x_t / x_{t-1})^4 - 1) * 100; 12-month = (x_t / x_{t-12} - 1) * 100;
3-month annualised = ((x_t / x_{t-3})^4 - 1) * 100. Seasonally adjusted series, except that
12-month CPI changes use the unadjusted index, as BLS reports them. Each series is fetched on its own; a failure keeps the previous copy.
"""
import json
import os
import sys
from datetime import date, datetime, timezone

sys.path.insert(0, os.path.dirname(__file__))
import sources_web as W  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "usa.json")
RAW = os.path.join(ROOT, "data", "history", "usa_fred.json")
START = "2012-01-01"   # fetched (so 12-month and 4-quarter changes exist from 2013)
KEEP = "2015-01-01"    # kept for charts

FRED_IDS = {
    # output
    "gdp_saar": "A191RL1Q225SBEA",      # real GDP, % change q/q SAAR (BEA's published rate)
    "gdpc1": "GDPC1",                   # real GDP, chained 2017 $bn SAAR
    "gdp_nom": "GDP",                   # nominal GDP, $bn SAAR
    "fspdp": "LB0000031Q020SBEA",       # real final sales to private domestic purchasers, level
    "gdpnow": "GDPNOW",                 # Atlanta Fed GDPNow, current-quarter nowcast
    # labour
    "payems": "PAYEMS", "unrate": "UNRATE", "u6": "U6RATE", "epop_prime": "LNS12300060",
    "jolts": "JTSJOL", "unemploy": "UNEMPLOY", "icsa": "ICSA", "ahe": "CES0500000003", "eci": "ECIWAG",
    # prices
    "cpi": "CPIAUCSL", "core_cpi": "CPILFESL",
    "pce": "PCEPI", "core_pce": "PCEPILFE", "mich": "MICH",
    "cpi_nsa": "CPIAUCNS", "core_cpi_nsa": "CPILFENS",  # BLS states 12-month CPI changes before seasonal adjustment
    # activity and households
    "retail": "RSAFS", "indpro": "INDPRO", "houst": "HOUST", "permit": "PERMIT", "umcsent": "UMCSENT",
    "psavert": "PSAVERT", "real_pce": "PCEC96",
    # federal budget
    "mts": "MTSDS133FMS",               # monthly federal surplus (+) or deficit (-), $ millions, NSA
    "debt_gdp": "FYGFGDQ188S",          # federal debt held by the public, % of GDP
}


def pct(a, b):
    return None if a is None or not b else (a / b - 1) * 100


def r(x, dp=2):
    return None if x is None else round(x, dp)


def _mi(d):
    """Month index of an ISO date, for matching observations by calendar position."""
    return int(d[:4]) * 12 + int(d[5:7]) - 1


def lagged(series, lag_months, fn):
    """fn(x_t, x_{t-lag}) matched by date, so a missing month (e.g. October 2025, when the
    federal shutdown stopped the CPI and jobs surveys) leaves a gap instead of a wrong lag."""
    idx = {_mi(d): v for d, v in series}
    out = []
    for d, v in series:
        b = idx.get(_mi(d) - lag_months)
        if b is None:
            continue
        x = fn(v, b)
        if x is not None:
            out.append([d, r(x)])
    return out


def yoy_m(s):
    return lagged(s, 12, pct)


def ann3m(s):
    return lagged(s, 3, lambda a, b: ((a / b) ** 4 - 1) * 100 if b else None)


def mom(s):
    return lagged(s, 1, pct)


def saar_q(s):
    return lagged(s, 3, lambda a, b: ((a / b) ** 4 - 1) * 100 if b else None)


def yoy_q(s):
    return lagged(s, 12, pct)


def keep(s, start=KEEP):
    return [[d, v] for d, v in s if d >= start]


def rolling(series, n, fn, step=1):
    """fn over n consecutive periods (step months apart, matched by date); skipped if any is missing."""
    idx = {_mi(d): v for d, v in series}
    out = []
    for d, _ in series:
        vals = [idx.get(_mi(d) - k * step) for k in range(n)]
        if all(x is not None for x in vals):
            out.append([d, fn(vals)])
    return out


def main():
    prev_raw = {}
    if os.path.exists(RAW):
        with open(RAW) as fh:
            prev_raw = json.load(fh)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    raw, stale = {}, []
    for k, sid in FRED_IDS.items():
        try:
            raw[k] = [[d, v] for d, v in W.fred(sid, START)]
            print(f"[ok] {k} {sid}: last {raw[k][-1]}", flush=True)
        except Exception as e:
            print(f"[stale] {k} {sid}: {e}", flush=True)
            stale.append(k)
            if k in prev_raw:
                raw[k] = prev_raw[k]
    g = lambda k: raw.get(k, [])  # noqa: E731

    S = {}
    # ---- GDP
    S["gdp"] = {
        "real_saar": keep(g("gdp_saar")),
        "real_yoy": keep(yoy_q(g("gdpc1"))),
        "fspdp_saar": keep(saar_q(g("fspdp"))),
        "fspdp_yoy": keep(yoy_q(g("fspdp"))),
        "gdpnow": g("gdpnow")[-1] if g("gdpnow") else None,
        "gdpnow_hist": keep(g("gdpnow"), "2022-01-01"),
    }
    # ---- labour
    pay = g("payems")
    chg = [[d, round(v)] for d, v in lagged(pay, 1, lambda a, b: a - b)]
    avg3 = rolling(chg, 3, lambda v: round(sum(v) / 3))
    ju = dict(g("unemploy"))
    vu = [[d, r(v / ju[d], 2)] for d, v in g("jolts") if ju.get(d)]
    ic = g("icsa")
    ic4 = [[ic[i][0], round(sum(x[1] for x in ic[i - 3:i + 1]) / 4)] for i in range(3, len(ic))]
    ahe = g("ahe")
    S["labor"] = {
        "payrolls_chg": keep(chg), "payrolls_3m": keep(avg3), "payrolls_level": g("payems")[-1] if pay else None,
        "unrate": keep(g("unrate")), "u6": keep(g("u6")), "epop_prime": keep(g("epop_prime")),
        "vu": keep(vu), "claims": keep(ic, "2022-01-01"), "claims_4wk": keep(ic4, "2022-01-01"),
        "ahe_yoy": keep(yoy_m(ahe)), "ahe_3m": keep(ann3m(ahe)),
        "eci_yoy": keep(yoy_q(g("eci"))),
    }
    # ---- prices
    P = {}
    for k in ("cpi", "core_cpi", "pce", "core_pce"):
        s = g(k)
        # 12-month CPI changes use the unadjusted index, as BLS publishes them; PCE is only published SA
        s12 = g(k + "_nsa") if k in ("cpi", "core_cpi") and g(k + "_nsa") else s
        P[k] = {"yoy": keep(yoy_m(s12)), "ann3m": keep(ann3m(s)), "mom": keep(mom(s), "2022-01-01")}
    P["mich"] = keep(g("mich"))
    S["inflation"] = P
    # ---- activity
    rs, ip, rp = g("retail"), g("indpro"), g("real_pce")
    S["activity"] = {
        "retail_yoy": keep(yoy_m(rs)), "retail_mom": keep(mom(rs), "2022-01-01"),
        "real_pce_yoy": keep(yoy_m(rp)), "real_pce_mom": keep(mom(rp), "2022-01-01"),
        "indpro_yoy": keep(yoy_m(ip)), "indpro_mom": keep(mom(ip), "2022-01-01"),
        "houst": keep(g("houst")), "permit": keep(g("permit")),
        "umcsent": keep(g("umcsent")), "psavert": keep(g("psavert")),
    }
    # ---- federal budget: 12-month rolling deficit, $bn and % of nominal GDP
    roll = rolling(g("mts"), 12, lambda v: round(sum(v) / 1000, 1))
    gdpq = g("gdp_nom")
    roll_pct = []
    for d, v in roll:
        # nominal GDP over the same 12 months: average of the four quarters ending in or before month d
        qs = [x for x in gdpq if x[0] <= d][-4:]
        if len(qs) == 4 and (date.fromisoformat(d) - date.fromisoformat(qs[-1][0])).days < 190:
            roll_pct.append([d, r(v / (sum(x[1] for x in qs) / 4) * 100, 2)])
    S["budget"] = {"deficit_12m_bn": keep(roll), "deficit_12m_pct_gdp": keep(roll_pct),
                   "debt_held_by_public_pct_gdp": keep(g("debt_gdp"), "2000-01-01")}

    # The raw series are kept outside the page's file, as the fallback when FRED cannot be reached.
    with open(RAW, "w") as fh:
        json.dump(raw, fh, separators=(",", ":"))
    doc = {"generated_at": now, "stale": stale, "sections": S,
           "last_obs": {k: (v[-1][0] if v else None) for k, v in raw.items()}}
    with open(OUT, "w") as fh:
        json.dump(doc, fh, separators=(",", ":"))
    print(f"wrote {OUT} ({os.path.getsize(OUT) // 1024} KB); stale: {stale or 'none'}")
    return 0 if len(stale) < len(FRED_IDS) else 1


if __name__ == "__main__":
    sys.exit(main())
