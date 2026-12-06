"""Scrapers for public pages on the Reserve Bank of India website (rbi.org.in).

Two sources:
  * the home page's "Current Rates" box: policy rates, reserve ratios, FBIL reference
    rates, benchmark G-sec yields, T-bill cut-offs, call money range, Sensex and Nifty;
  * the Reference Rate Archive: the daily FBIL INR/USD reference rate back to 2015.
"""
import html
import http.cookiejar
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime

UA = "Mozilla/5.0 (compatible; india-macro-dashboard; +https://github.com/saurabhroy/india-macro)"
HOME = "https://www.rbi.org.in/home.aspx"
REFRATE = "https://www.rbi.org.in/scripts/ReferenceRateArchive.aspx"


def _opener():
    cj = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    op.addheaders = [("User-Agent", UA)]
    return op


def _open(op, url, data=None, tries=4):
    last = None
    for i in range(tries):
        try:
            return op.open(url, data=data, timeout=120).read().decode("utf-8", "replace")
        except Exception as e:
            last = e
            time.sleep(3 * (i + 1))
    raise RuntimeError(f"RBI request failed: {url}: {last}")


def _text(page):
    t = re.sub(r"<script.*?</script>|<style.*?</style>", " ", page, flags=re.S)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    return re.sub(r"\s+", " ", t)


def _num(s):
    return float(s.replace(",", ""))


def _date(s):
    # "December 03, 2026"
    return datetime.strptime(s.strip(), "%B %d, %Y").date().isoformat()


def current_rates():
    """Parse the 'Current Rates' box on the RBI home page into a flat dict."""
    t = _text(_open(_opener(), HOME))
    i = t.find("Current Rates")
    if i < 0:
        raise RuntimeError("RBI home page: 'Current Rates' box not found")
    box = t[i:i + 3000]
    out = {}

    def grab(key, pattern, conv=_num):
        m = re.search(pattern, box)
        if m:
            out[key] = conv(m.group(1))

    grab("repo", r"Policy Repo Rate\s*:\s*([\d.]+)%")
    grab("sdf", r"Standing Deposit Facility Rate\s*:\s*([\d.]+)%")
    grab("msf", r"Marginal Standing Facility Rate\s*:\s*([\d.]+)%")
    grab("bank_rate", r"Bank Rate\s*:\s*([\d.]+)%")
    grab("crr", r"CRR\s*:\s*([\d.]+)%")
    grab("slr", r"SLR\s*:\s*([\d.]+)%")
    grab("usdinr", r"INR / 1 USD\s*:\s*([\d.]+)")
    grab("eurinr", r"INR / 1 EUR\s*:\s*([\d.]+)")
    grab("gbpinr", r"INR / 1 GBP\s*:\s*([\d.]+)")
    grab("jpyinr100", r"INR / 100 JPY\s*:\s*([\d.]+)")
    m = re.search(r"As at 1\.00pm of ([A-Z][a-z]+ \d{1,2}, \d{4})", box)
    if m:
        out["fx_date"] = _date(m.group(1))
    m = re.search(r"Call Rates\s*:\s*([\d.]+)%\s*-\s*([\d.]+)%", box)
    if m:
        out["call_low"], out["call_high"] = _num(m.group(1)), _num(m.group(2))
    # Benchmark government securities: "6.94% GS 2036 : 7.2927% #"
    gsecs = []
    for coupon, year, yld in re.findall(r"([\d.]+)% GS (\d{4})\s*:\s*([\d.]+)%", box):
        gsecs.append({"name": f"{coupon}% GS {year}", "maturity_year": int(year), "yield": _num(yld)})
    out["gsecs"] = gsecs
    for days in ("91", "182", "364"):
        grab(f"tbill_{days}", days + r" day T-bills\s*:\s*([\d.]+)%")
    m = re.search(r"# as on ([A-Z][a-z]+ \d{1,2}, \d{4})", box)
    if m:
        out["gsec_date"] = _date(m.group(1))
    grab("sensex", r"Sensex\s*:\s*([\d,.]+)")
    grab("nifty", r"Nifty 50\s*:\s*([\d,.]+)")
    m = re.search(r"Nifty 50\s*:\s*[\d,.]+\s*\*\s*\*\s*as on ([A-Z][a-z]+ \d{1,2}, \d{4})", box)
    if m:
        out["equity_date"] = _date(m.group(1))
    if "repo" not in out:
        raise RuntimeError("RBI home page: policy repo rate not parsed")
    return out


def _usdinr_range(start, end):
    op = _opener()
    page = _open(op, REFRATE)
    form = dict(re.findall(r'<input type="hidden" name="([^"]+)" id="[^"]+" value="([^"]*)"', page))
    form.update({"chkUSD": "on", "txtFromDate": start, "txtToDate": end, "btnSubmit": " GO "})
    page = _open(op, REFRATE, data=urllib.parse.urlencode(form).encode())
    rows = re.findall(r"(\d\d)/(\d\d)/(\d{4})\s*</td>\s*<td[^>]*>\s*([\d.]+)", page)
    return {f"{y}-{m}-{d}": float(v) for d, m, y, v in rows}


def usdinr_history(first_year=2015):
    """Daily FBIL INR per USD reference rate from the RBI archive, oldest first.
    The archive truncates long queries, so it is read one calendar year at a time."""
    today = datetime.utcnow()
    out = {}
    for y in range(first_year, today.year + 1):
        end = today.strftime("%d/%m/%Y") if y == today.year else f"31/12/{y}"
        got = _usdinr_range(f"01/01/{y}", end)
        out.update(got)
    # The archive has no rates between mid-2018 and early 2022, so only the total is checked.
    if len(out) < 1500:
        raise RuntimeError(f"RBI reference rate archive returned only {len(out)} rows")
    return sorted(out.items())
