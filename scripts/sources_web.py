"""Small fetchers for public market and macro data used by the markets and US builders.

  * Yahoo Finance chart endpoint (no key): daily closes for indices, futures and FX.
  * FRED fredgraph.csv (no key): US macro and rates series, plus a few OECD series for India.
  * U.S. Treasury daily par yield curve CSV (no key).

Standard library only. Every fetcher retries with back-off and raises on failure, so callers
can keep the last good copy of whatever could not be refreshed.
"""
import csv
import io
import json
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

UA = "Mozilla/5.0 (compatible; india-macro-dashboard; +https://github.com/saurabhroy/india-macro)"


def _get(url, tries=4, timeout=60, ua=UA):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "*/*"})
            return urllib.request.urlopen(req, timeout=timeout).read().decode("utf-8", "replace")
        except Exception as e:  # network error, 429, 5xx
            last = e
            time.sleep(2 + 4 * i)
    raise RuntimeError(f"request failed: {url}: {last}")


# ----------------------------------------------------------------------------- Yahoo

def yahoo_daily(ticker, start="2015-01-01"):
    """Daily closes as [(YYYY-MM-DD, close)], oldest first, dates in the exchange's own time zone.

    Yahoo sometimes leaves the most recent bar's close empty while the session's last price sits
    in `meta.regularMarketPrice`; that price is used for the latest trading day when it is missing.
    """
    p1 = int(datetime.fromisoformat(start).replace(tzinfo=timezone.utc).timestamp())
    p2 = int(time.time()) + 86400
    q = urllib.parse.quote(ticker)
    last = None
    for host in ("query1", "query2"):
        url = f"https://{host}.finance.yahoo.com/v8/finance/chart/{q}?period1={p1}&period2={p2}&interval=1d&includePrePost=false"
        try:
            doc = json.loads(_get(url, tries=3, ua="Mozilla/5.0"))
            res = doc["chart"]["result"][0]
            break
        except Exception as e:
            last = e
    else:
        raise RuntimeError(f"Yahoo {ticker}: {last}")
    meta = res.get("meta", {})
    off = meta.get("gmtoffset") or 0
    ts = res.get("timestamp") or []
    closes = (res.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    out = {}
    for t, c in zip(ts, closes):
        d = datetime.fromtimestamp(t + off, tz=timezone.utc).date().isoformat()
        if c is not None:
            out[d] = round(float(c), 4)
    rmp, rmt = meta.get("regularMarketPrice"), meta.get("regularMarketTime")
    if rmp is not None and rmt:
        d = datetime.fromtimestamp(rmt + off, tz=timezone.utc).date().isoformat()
        # only fill a day that has a bar but no close, or the day after the last bar
        bar_days = {datetime.fromtimestamp(t + off, tz=timezone.utc).date().isoformat() for t in ts}
        if d not in out and (d in bar_days or (out and d > max(out))):
            out[d] = round(float(rmp), 4)
    if not out:
        raise RuntimeError(f"Yahoo {ticker}: no data")
    return sorted(out.items())


def yahoo_last(ticker):
    """Latest price and its date for a futures contract (used for the fed funds futures strip)."""
    s = yahoo_daily(ticker, start=(datetime.now(timezone.utc) - timedelta(days=15)).date().isoformat())
    return s[-1]


# ----------------------------------------------------------------------------- FRED

def fred(series_id, start="2000-01-01"):
    """A FRED series as [(YYYY-MM-DD, value)], oldest first, missing values ('.') dropped.
    `cosd` must be given: without it the full-history download is often refused."""
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}&cosd={start}"
    text = _get(url)
    if not text.startswith("observation_date"):
        raise RuntimeError(f"FRED {series_id}: unexpected response (not CSV)")
    out = []
    for row in csv.DictReader(io.StringIO(text)):
        v = row.get(series_id)
        if v in (None, "", "."):
            continue
        try:
            out.append((row["observation_date"], float(v)))
        except ValueError:
            continue
    if not out:
        raise RuntimeError(f"FRED {series_id}: empty")
    return out


# ----------------------------------------------------------------------------- U.S. Treasury

TREASURY_TENORS = [("1 Mo", 1 / 12), ("2 Mo", 2 / 12), ("3 Mo", 0.25), ("4 Mo", 4 / 12), ("6 Mo", 0.5),
                   ("1 Yr", 1), ("2 Yr", 2), ("3 Yr", 3), ("5 Yr", 5), ("7 Yr", 7), ("10 Yr", 10),
                   ("20 Yr", 20), ("30 Yr", 30)]


def treasury_par_curve(year):
    """Daily Treasury par yield curve rates for one calendar year: {date: {tenor_label: yield}}."""
    url = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"
           f"{year}/all?type=daily_treasury_yield_curve&field_tdr_date_value={year}&page&_format=csv")
    text = _get(url)
    if not text.startswith("Date"):
        raise RuntimeError(f"Treasury {year}: unexpected response")
    out = {}
    for row in csv.DictReader(io.StringIO(text)):
        m, d, y = row["Date"].split("/")
        day = f"{y}-{m}-{d}"
        out[day] = {lab: float(row[lab]) for lab, _ in TREASURY_TENORS if row.get(lab) not in (None, "")}
    return out
