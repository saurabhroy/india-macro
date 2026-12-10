"""Build data/markets.json: daily market data for the India and United States pages.

Run from the repository root:  python scripts/build_markets.py

Sources (all public, no keys):
  * Yahoo Finance: equity indices, volatility indices, exchange rates, commodity and fed funds futures.
  * FRED: US Treasury, TIPS and breakeven yields, corporate bond spreads, fed funds rate and target,
    mortgage rate, financial conditions; OECD long-term government bond yield for India (monthly).
  * U.S. Treasury: daily par yield curve (the official source behind FRED's DGS series).
  * data/history/rbi_daily.csv: benchmark G-sec yields and T-bill cut-offs recorded each day from the
    RBI home page by scripts/build_data.py.

Each series is fetched on its own. If one fails, the previous copy is kept and listed as stale.
Changes (1 day, 1 week, 1 month, year to date, 12 months) are computed here so the page shows
exactly what was calculated: percent changes for prices, basis points for yields and spreads,
points for volatility and index levels.
"""
import csv
import json
import os
import sys
import traceback
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(__file__))
import sources_web as W  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "markets.json")
RBI_DAILY = os.path.join(ROOT, "data", "history", "rbi_daily.csv")

TODAY = datetime.now(timezone.utc).date()
LONG = "2016-01-01"                                   # history kept for headline series
SHORT = (TODAY - timedelta(days=3 * 366)).isoformat()  # history kept for the rest

# key: (source, id, name, kind, keep_from)
# kind: price -> % changes; yield/spread -> bp changes; level -> point changes
CATALOG = {
    # ---- India: equities
    "nifty50": ("yahoo", "^NSEI", "Nifty 50", "price", LONG),
    "sensex": ("yahoo", "^BSESN", "BSE Sensex", "price", LONG),
    "niftybank": ("yahoo", "^NSEBANK", "Nifty Bank", "price", LONG),
    "niftynext50": ("yahoo", "^NSMIDCP", "Nifty Next 50", "price", SHORT),
    "midcap150": ("yahoo", "NIFTYMIDCAP150.NS", "Nifty Midcap 150", "price", LONG),
    "smallcap250": ("yahoo", "NIFTYSMLCAP250.NS", "Nifty Smallcap 250", "price", LONG),
    "nifty500": ("yahoo", "^CRSLDX", "Nifty 500", "price", SHORT),
    "sec_it": ("yahoo", "^CNXIT", "IT", "price", SHORT),
    "sec_psubank": ("yahoo", "^CNXPSUBANK", "PSU banks", "price", SHORT),
    "sec_auto": ("yahoo", "^CNXAUTO", "Auto", "price", SHORT),
    "sec_fmcg": ("yahoo", "^CNXFMCG", "FMCG", "price", SHORT),
    "sec_pharma": ("yahoo", "^CNXPHARMA", "Pharma", "price", SHORT),
    "sec_metal": ("yahoo", "^CNXMETAL", "Metal", "price", SHORT),
    "sec_energy": ("yahoo", "^CNXENERGY", "Energy", "price", SHORT),
    "sec_realty": ("yahoo", "^CNXREALTY", "Realty", "price", SHORT),
    "indiavix": ("yahoo", "^INDIAVIX", "India VIX", "level", LONG),
    # ---- India: currency
    "usdinr": ("yahoo", "INR=X", "₹ per US dollar", "price", LONG),
    "eurinr": ("yahoo", "EURINR=X", "₹ per euro", "price", SHORT),
    "gbpinr": ("yahoo", "GBPINR=X", "₹ per pound", "price", SHORT),
    "jpyinr": ("yahoo", "JPYINR=X", "₹ per yen", "price", SHORT),
    "in10y_oecd": ("fred", "INDIRLTLT01STM", "India 10-year government bond yield (OECD, monthly average)", "yield", "2010-01-01"),
    # ---- United States: equities and volatility
    "spx": ("yahoo", "^GSPC", "S&P 500", "price", LONG),
    "nasdaq": ("yahoo", "^IXIC", "Nasdaq Composite", "price", SHORT),
    "russell2000": ("yahoo", "^RUT", "Russell 2000", "price", SHORT),
    "vix": ("yahoo", "^VIX", "VIX", "level", LONG),
    # ---- currencies and commodities
    "dxy": ("yahoo", "DX-Y.NYB", "Dollar index (DXY)", "price", LONG),
    "broad_dollar": ("fred", "DTWEXBGS", "Broad dollar index (Fed)", "price", SHORT),
    "eurusd": ("yahoo", "EURUSD=X", "EUR/USD", "price", SHORT),
    "usdjpy": ("yahoo", "JPY=X", "USD/JPY", "price", SHORT),
    "usdcny": ("yahoo", "CNY=X", "USD/CNY", "price", SHORT),
    "brent": ("yahoo", "BZ=F", "Brent crude ($/bbl)", "price", LONG),
    "wti": ("yahoo", "CL=F", "WTI crude ($/bbl)", "price", SHORT),
    "gold": ("yahoo", "GC=F", "Gold ($/oz)", "price", LONG),
    "copper": ("yahoo", "HG=F", "Copper ($/lb)", "price", SHORT),
    # ---- United States: rates and credit (FRED)
    "ust3m_fred": ("fred", "DGS3MO", "3-month Treasury", "yield", LONG),
    "ust2y_fred": ("fred", "DGS2", "2-year Treasury", "yield", LONG),
    "ust5y_fred": ("fred", "DGS5", "5-year Treasury", "yield", SHORT),
    "ust10y_fred": ("fred", "DGS10", "10-year Treasury", "yield", LONG),
    "ust30y_fred": ("fred", "DGS30", "30-year Treasury", "yield", SHORT),
    "gs10_monthly": ("fred", "GS10", "10-year Treasury (monthly average)", "yield", "2010-01-01"),
    "real10y": ("fred", "DFII10", "10-year TIPS (real) yield", "yield", LONG),
    "be10y": ("fred", "T10YIE", "10-year breakeven inflation", "yield", LONG),
    "fwd5y5y": ("fred", "T5YIFR", "5-year, 5-year forward breakeven", "yield", LONG),
    "ig_oas": ("fred", "BAMLC0A0CM", "Investment-grade corporate spread (OAS)", "spread", SHORT),
    "hy_oas": ("fred", "BAMLH0A0HYM2", "High-yield corporate spread (OAS)", "spread", SHORT),
    "mort30": ("fred", "MORTGAGE30US", "30-year fixed mortgage rate", "yield", LONG),
    "nfci": ("fred", "NFCI", "Chicago Fed financial conditions (NFCI)", "level", LONG),
    "effr": ("fred", "DFF", "Effective federal funds rate", "yield", SHORT),
    "fed_upper": ("fred", "DFEDTARU", "Fed funds target, upper", "yield", LONG),
    "fed_lower": ("fred", "DFEDTARL", "Fed funds target, lower", "yield", LONG),
}

TSY = {"ust1m": ("1 Mo", "1-month Treasury bill"), "ust3m": ("3 Mo", "3-month Treasury bill"),
       "ust6m": ("6 Mo", "6-month Treasury bill"), "ust1y": ("1 Yr", "1-year Treasury"),
       "ust2y": ("2 Yr", "2-year Treasury"), "ust5y": ("5 Yr", "5-year Treasury"),
       "ust10y": ("10 Yr", "10-year Treasury"), "ust30y": ("30 Yr", "30-year Treasury")}

FUT_CODES = "FGHJKMNQUVXZ"
# step series whose full daily history the page does not need (fed_mid_steps carries the changes)
STATS_ONLY = {"fed_upper", "fed_lower", "fed_mid"}


# ----------------------------------------------------------------------------- helpers

def on_or_before(series, day):
    """Last observation dated on or before `day` (ISO string), or None."""
    lo, hi = 0, len(series) - 1
    best = None
    while lo <= hi:
        mid = (lo + hi) // 2
        if series[mid][0] <= day:
            best = series[mid]
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def shift(d, days=0, months=0, years=0):
    dt = date.fromisoformat(d)
    if months or years:
        y, m = dt.year + years, dt.month + months
        while m <= 0:
            m += 12
            y -= 1
        while m > 12:
            m -= 12
            y += 1
        last = (date(y + (m // 12), m % 12 + 1, 1) - timedelta(days=1)).day
        dt = date(y, m, min(dt.day, last))
    return (dt + timedelta(days=days)).isoformat()


def change(kind, now, then):
    if now is None or then is None:
        return None
    if kind == "price":
        return round((now / then - 1) * 100, 2) if then else None
    if kind in ("yield", "spread"):
        return round((now - then) * 100, 1)  # basis points
    return round(now - then, 2)            # points


def stats(series, kind, stale_after_days=10):
    """Latest value and changes. A comparison point must be at most `stale_after_days` older than
    the target date, so a series with a gap does not report a misleading change."""
    if not series:
        return None
    d, v = series[-1]
    out = {"last": v, "date": d}
    prev = series[-2] if len(series) > 1 else None
    out["d1"] = change(kind, v, prev[1]) if prev else None
    out["d1_from"] = prev[0] if prev else None
    targets = {"w1": shift(d, days=-7), "m1": shift(d, months=-1), "ytd": f"{int(d[:4]) - 1}-12-31",
               "y1": shift(d, years=-1)}
    for k, t in targets.items():
        ref = on_or_before(series, t)
        ok = ref is not None and (date.fromisoformat(t) - date.fromisoformat(ref[0])).days <= stale_after_days
        out[k] = change(kind, v, ref[1]) if ok else None
    return out


def freq(series):
    gaps = sorted((date.fromisoformat(b[0]) - date.fromisoformat(a[0])).days for a, b in zip(series[-21:], series[-20:]))
    g = gaps[len(gaps) // 2] if gaps else 1
    return "daily" if g <= 4 else "weekly" if g <= 10 else "monthly" if g <= 45 else "quarterly"


def trim(series, start, daily_from=None):
    """Keep observations from `start`. Daily data older than `daily_from` are thinned to the last
    observation of each week, which keeps the file small without changing what a chart shows."""
    daily_from = daily_from or (TODAY - timedelta(days=400)).isoformat()
    out = []
    for i, (d, v) in enumerate(series):
        if d < start:
            continue
        if d < daily_from and i + 1 < len(series) and series[i + 1][0] < daily_from:
            if date.fromisoformat(d).isocalendar()[:2] == date.fromisoformat(series[i + 1][0]).isocalendar()[:2]:
                continue
        out.append([d, rnd(v)])
    return out


def rnd(v):
    a = abs(v)
    return round(v, 4 if a < 10 else 3 if a < 1000 else 2 if a < 100000 else 0)


def ratio(a, b, scale=1.0, dp=2):
    """Pointwise a/b on matching dates (b carried forward up to 4 days for holidays)."""
    out = []
    j = 0
    for d, va in a:
        while j + 1 < len(b) and b[j + 1][0] <= d:
            j += 1
        if b and b[j][0] <= d and (date.fromisoformat(d) - date.fromisoformat(b[j][0])).days <= 4 and b[j][1]:
            out.append((d, round(va / b[j][1] * scale, dp)))
    return out


def product(a, b, scale=1.0, dp=0):
    out = []
    j = 0
    for d, va in a:
        while j + 1 < len(b) and b[j + 1][0] <= d:
            j += 1
        if b and b[j][0] <= d and (date.fromisoformat(d) - date.fromisoformat(b[j][0])).days <= 4:
            out.append((d, round(va * b[j][1] * scale, dp)))
    return out


def diff(a, b, dp=3):
    """a - b on dates present in both."""
    bi = dict(b)
    return [(d, round(v - bi[d], dp)) for d, v in a if d in bi]


def read_rbi_daily():
    if not os.path.exists(RBI_DAILY):
        return []
    with open(RBI_DAILY, newline="") as fh:
        return list(csv.DictReader(fh))


def fnum(x):
    try:
        return None if x in (None, "") else float(x)
    except ValueError:
        return None


# ----------------------------------------------------------------------------- build

def main():
    prev = {}
    if os.path.exists(OUT):
        with open(OUT) as fh:
            prev = json.load(fh)
    prev_series = prev.get("series", {})
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    raw, failed = {}, []

    for key, (src, sid, name, kind, keep) in CATALOG.items():
        try:
            fetch_from = min(keep, (TODAY - timedelta(days=400)).isoformat())
            raw[key] = W.yahoo_daily(sid, fetch_from) if src == "yahoo" else W.fred(sid, fetch_from)
            print(f"[ok] {key} {sid}: {len(raw[key])} obs, last {raw[key][-1]}", flush=True)
        except Exception as e:
            print(f"[stale] {key} {sid}: {e}", flush=True)
            failed.append(key)
            if key in prev_series:
                raw[key] = [tuple(x) for x in prev_series[key]["data"]]

    # Treasury par curve: official daily yields, merged over FRED's copy of the same data
    curves = {}
    try:
        for y in (TODAY.year - 1, TODAY.year):
            curves.update(W.treasury_par_curve(y))
        print(f"[ok] treasury par curve: {len(curves)} days, last {max(curves)}", flush=True)
    except Exception as e:
        print(f"[stale] treasury: {e}", flush=True)
        failed.append("treasury")
        curves = {d: c for d, c in (prev.get("us_curve_raw") or {}).items()}
    for key, (lab, name) in TSY.items():
        merged = dict(raw.get(key + "_fred", []))
        for d, c in curves.items():
            if lab in c:
                merged[d] = c[lab]
        if merged:
            raw[key] = sorted(merged.items())

    # India: RBI daily snapshots (benchmark G-secs, T-bills, policy and call rates)
    rbi = read_rbi_daily()
    gsec_cols = sorted({k for r in rbi for k in r if k.startswith("gsec_") and any(r.get(k) for r in rbi)})
    for col in ["repo", "tbill_91", "tbill_182", "tbill_364"] + gsec_cols:
        s = [(r["date"], fnum(r.get(col))) for r in rbi if fnum(r.get(col)) is not None]
        if s:
            raw["in_" + col] = s
    # 10-year benchmark: the listed G-sec maturing closest to ten years after its observation date
    in10 = []
    for r in rbi:
        yr = int(r["date"][:4])
        cands = [(abs(int(c[5:]) - (yr + 10)), c) for c in gsec_cols if fnum(r.get(c)) is not None]
        if cands:
            c = min(cands)[1]
            in10.append((r["date"], fnum(r[c]), c[5:]))
    raw["in10y"] = [(d, v) for d, v, _ in in10]
    in10_bond = in10[-1][2] if in10 else None

    # Derived series
    if raw.get("nifty50") and raw.get("usdinr"):
        raw["nifty50_usd"] = ratio(raw["nifty50"], raw["usdinr"], dp=3)
    if raw.get("brent") and raw.get("usdinr"):
        raw["brent_inr"] = product(raw["brent"], raw["usdinr"], dp=0)
    if raw.get("gold") and raw.get("usdinr"):
        # international price converted at the market rate, per 10 grams; excludes duty and GST
        raw["gold_inr10g"] = product(raw["gold"], raw["usdinr"], scale=10 / 31.1034768, dp=0)
    if raw.get("ust10y") and raw.get("ust2y"):
        raw["us2s10s"] = diff(raw["ust10y"], raw["ust2y"])
    if raw.get("ust10y") and raw.get("ust3m"):
        raw["us3m10y"] = diff(raw["ust10y"], raw["ust3m"])
    if raw.get("in10y") and raw.get("ust10y"):
        # same calendar date; the RBI and Treasury closes are hours apart, so read daily moves with care
        raw["in_us_10y"] = diff(raw["in10y"], raw["ust10y"])
    if raw.get("in10y_oecd") and raw.get("gs10_monthly"):
        raw["in_us_10y_monthly"] = diff(raw["in10y_oecd"], raw["gs10_monthly"])
    if raw.get("in10y") and raw.get("in_repo"):
        raw["in_term"] = diff(raw["in10y"], raw["in_repo"])
    if raw.get("in_tbill_91") and raw.get("in_repo"):
        raw["in_tb91_repo"] = diff(raw["in_tbill_91"], raw["in_repo"])
    if raw.get("in_tbill_364") and raw.get("in_repo"):
        raw["in_tb364_repo"] = diff(raw["in_tbill_364"], raw["in_repo"])
    if raw.get("fed_upper") and raw.get("fed_lower"):
        raw["fed_mid"] = diff(raw["fed_upper"], [(d, -v) for d, v in raw["fed_lower"]])
        raw["fed_mid"] = [(d, round(v / 2, 4)) for d, v in raw["fed_mid"]]
        # a step series: keep only the days the target changed (and the latest day)
        fm = raw["fed_mid"]
        raw["fed_mid_steps"] = [x for i, x in enumerate(fm) if i == 0 or i == len(fm) - 1 or x[1] != fm[i - 1][1]]

    # Trend and drawdown, computed on the full daily history before it is thinned for the page
    for k in ("nifty50", "spx"):
        if raw.get(k):
            xs = raw[k]
            raw[k + "_ma200"] = [(xs[i][0], round(sum(v for _, v in xs[i - 199:i + 1]) / 200, 2)) for i in range(199, len(xs))]
            peak, dd = None, []
            for d, v in xs:
                peak = v if peak is None or v > peak else peak
                dd.append((d, round((v / peak - 1) * 100, 2)))
            raw[k + "_drawdown"] = dd

    derived = {
        "nifty50_ma200": ("Nifty 50, 200-day moving average", "price", LONG),
        "spx_ma200": ("S&P 500, 200-day moving average", "price", LONG),
        "nifty50_drawdown": ("Nifty 50, percent below its previous high (since 2016)", "level", LONG),
        "spx_drawdown": ("S&P 500, percent below its previous high (since 2016)", "level", LONG),
        "nifty50_usd": ("Nifty 50 in US dollars", "price", LONG),
        "brent_inr": ("Brent crude (₹/bbl)", "price", SHORT),
        "gold_inr10g": ("Gold, international price (₹ per 10 g)", "price", SHORT),
        "us2s10s": ("2s10s Treasury slope", "spread", LONG),
        "us3m10y": ("3m10y Treasury slope", "spread", LONG),
        "in_us_10y": ("India–US 10-year spread", "spread", "2000-01-01"),
        "in_us_10y_monthly": ("India–US 10-year spread (monthly averages)", "spread", "2010-01-01"),
        "in_term": ("10-year G-sec minus repo rate", "spread", "2000-01-01"),
        "in_tb91_repo": ("91-day T-bill minus repo rate", "spread", "2000-01-01"),
        "in_tb364_repo": ("364-day T-bill minus repo rate", "spread", "2000-01-01"),
        "fed_mid": ("Fed funds target, midpoint", "yield", LONG),
        "fed_mid_steps": ("Fed funds target, midpoint (changes only)", "yield", LONG),
        "in10y": (f"10-year benchmark G-sec{' (' + in10_bond + ' bond)' if in10_bond else ''}", "yield", "2000-01-01"),
        "in_repo": ("Policy repo rate", "yield", "2000-01-01"),
        "in_tbill_91": ("91-day T-bill (cut-off)", "yield", "2000-01-01"),
        "in_tbill_182": ("182-day T-bill (cut-off)", "yield", "2000-01-01"),
        "in_tbill_364": ("364-day T-bill (cut-off)", "yield", "2000-01-01"),
    }
    for col in gsec_cols:
        derived["in_" + col] = (f"G-sec maturing {col[5:]}", "yield", "2000-01-01")
    for key, (lab, name) in TSY.items():
        derived[key] = (name, "yield", LONG if key in ("ust2y", "ust10y", "ust3m") else SHORT)

    series = {}
    for key, s in raw.items():
        if key.endswith("_fred"):
            continue
        if key in CATALOG:
            src, sid, name, kind, keep = CATALOG[key]
        elif key in derived:
            name, kind, keep = derived[key]
            src, sid = "derived", None
        else:
            continue
        s = sorted(s)
        series[key] = {"name": name, "kind": kind, "src": src, "id": sid, "stale": key in failed,
                       "stats": stats(s, kind, stale_after_days=45 if key.endswith("monthly") or key == "in10y_oecd" else 10),
                       "freq": freq(s), "data": [] if key in STATS_ONLY else trim(s, keep)}
        if series[key]["freq"] != "daily" and series[key]["stats"]:
            series[key]["stats"]["d1"] = None  # a "1-day" change means nothing for weekly or monthly data
            if series[key]["freq"] == "monthly":
                series[key]["stats"]["w1"] = None

    # US curve snapshots: latest, one month and one year earlier
    us_curve = {}
    if curves:
        days = sorted(curves)
        last = days[-1]
        picks = {"latest": last, "m1": on_or_before([(d, 0) for d in days], shift(last, months=-1)),
                 "y1": on_or_before([(d, 0) for d in days], shift(last, years=-1))}
        for k, p in picks.items():
            if p is None:
                continue
            d = p if isinstance(p, str) else p[0]
            us_curve[k] = {"date": d, "points": [[t, curves[d][lab]] for lab, t in W.TREASURY_TENORS if lab in curves[d]]}

    # India curve snapshots: latest and about a week / a month earlier, when collected
    in_curve = {}
    if rbi:
        def curve_of(r):
            pts = []
            for n, t in (("tbill_91", 0.25), ("tbill_182", 0.5), ("tbill_364", 1.0)):
                if fnum(r.get(n)) is not None:
                    pts.append([t, fnum(r[n]), n.replace("tbill_", "") + "-day T-bill"])
            yr = int(r["date"][:4])
            for c in gsec_cols:
                if fnum(r.get(c)) is not None:
                    pts.append([max(int(c[5:]) - yr, 0.5), fnum(r[c]), f"GS {c[5:]}"])
            return sorted(pts)
        last = rbi[-1]
        in_curve["latest"] = {"date": last["date"], "points": curve_of(last)}
        for k, t in (("w1", shift(last["date"], days=-7)), ("m1", shift(last["date"], months=-1))):
            ref = [r for r in rbi if r["date"] <= t]
            if ref and (date.fromisoformat(t) - date.fromisoformat(ref[-1]["date"])).days <= 7:
                in_curve[k] = {"date": ref[-1]["date"], "points": curve_of(ref[-1])}

    # Fed funds futures strip: implied average effective fed funds rate for each contract month
    fed_path = prev.get("fed_path")
    try:
        rows = []
        for k in range(0, 15):
            m0 = TODAY.month - 1 + k
            y, m = TODAY.year + m0 // 12, m0 % 12 + 1
            tick = f"ZQ{FUT_CODES[m - 1]}{str(y)[2:]}.CBT"
            try:
                d, px = W.yahoo_last(tick)
                rows.append({"month": f"{y:04d}-{m:02d}", "ticker": tick, "price": px, "rate": round(100 - px, 3), "date": d})
            except Exception as e:
                print(f"  fed funds future {tick}: {e}", flush=True)
        if len(rows) < 6:
            raise RuntimeError(f"only {len(rows)} fed funds futures contracts available")
        effr = raw.get("effr", [])[-1] if raw.get("effr") else None
        fed_path = {"as_of": max(r["date"] for r in rows), "contracts": rows,
                    "effr": {"date": effr[0], "value": effr[1]} if effr else None,
                    "target": {"lower": raw["fed_lower"][-1][1], "upper": raw["fed_upper"][-1][1],
                               "date": raw["fed_upper"][-1][0]} if raw.get("fed_upper") and raw.get("fed_lower") else None}
        print(f"[ok] fed funds futures: {len(rows)} contracts", flush=True)
    except Exception as e:
        traceback.print_exc()
        failed.append("fed_futures")

    doc = {"generated_at": now, "failed": failed, "series": series, "us_curve": us_curve, "in_curve": in_curve,
           "fed_path": fed_path, "us_curve_raw": {d: curves[d] for d in sorted(curves)[-30:]} if curves else prev.get("us_curve_raw")}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as fh:
        json.dump(doc, fh, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {OUT} ({os.path.getsize(OUT) // 1024} KB); stale: {failed or 'none'}")
    ok = len([k for k in series if not series[k]["stale"]])
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
