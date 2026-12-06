"""Monthly merchandise exports and imports from the Ministry of Commerce's Export Import Data Bank
(tradestat.commerce.gov.in, monthly "meidb" pages). One form request returns, for the chosen month,
India's total exports (or imports) for that month and the same month a year earlier, in US$ million.

History is kept in data/history/merch_trade.csv:  month, exports_usd_mn, imports_usd_mn, status.
"""
import csv
import html
import http.cookiejar
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date

UA = "india-macro-dashboard (+https://github.com/saurabhroy/india-macro)"
URL = {"exports": "https://tradestat.commerce.gov.in/meidb/commoditywise_export",
       "imports": "https://tradestat.commerce.gov.in/meidb/commoditywise_import"}
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, "data", "history", "merch_trade.csv")
FIELDS = ["month", "exports_usd_mn", "imports_usd_mn", "exports_status", "imports_status"]
PAUSE = 1.0


def _opener():
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = [("User-Agent", UA)]
    return op


def _open(op, url, data=None, tries=4):
    last = None
    for i in range(tries):
        try:
            time.sleep(PAUSE)
            return op.open(url, data=data, timeout=180).read().decode("utf-8", "replace")
        except Exception as e:
            last = e
            time.sleep(4 * (i + 1))
    raise RuntimeError(f"tradestat request failed: {url}: {last}")


def _num(s):
    try:
        return float(s.replace(",", ""))
    except (ValueError, AttributeError):
        return None


def month_total(kind, year, month, op=None):
    """{'YYYY-MM': (value, status)} for the month asked and the same month a year earlier."""
    op = op or _opener()
    url = URL[kind]
    page = _open(op, url)
    tok = re.search(r'name="_token"[^>]*value="([^"]+)"', page).group(1)
    pre = "" if kind == "exports" else "im"  # the import form prefixes its field names with "im"
    form = {"_token": tok, pre + "ddMonth": str(month), pre + "ddYear": str(year), "comlev": "all",
            pre + "ddCommodityLevel": "2", pre + "ddReportVal": "1", pre + "ddReportYear": "1"}
    page = _open(op, url, data=urllib.parse.urlencode(form).encode())
    head = total = None
    for tr in re.findall(r"<tr.*?</tr>", page, flags=re.S):
        cells = [html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", c))).strip()
                 for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, flags=re.S)]
        if len(cells) >= 5 and cells[2] == "Commodity":
            head = cells
        if len(cells) >= 5 and re.match(r"India's Total (Export|Import)", cells[2]):
            total = cells
    if not head or not total:
        raise RuntimeError(f"tradestat {kind} {year}-{month:02d}: total row not found")
    out = {}
    for col in (3, 4):
        m = re.match(r"([A-Z][a-z]{2})-(\d{4})\s*\(?(\w*)\)?", head[col])
        v = _num(total[col])
        if m and v:  # a month not yet loaded shows 0.00
            mon = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].index(m.group(1).lower()) + 1
            out[f"{int(m.group(2)):04d}-{mon:02d}"] = (v, m.group(3))
    return out


def load():
    if not os.path.exists(PATH):
        return {}
    with open(PATH, newline="") as fh:
        return {r["month"]: r for r in csv.DictReader(fh)}


def save(rows):
    os.makedirs(os.path.dirname(PATH), exist_ok=True)
    with open(PATH, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS)
        w.writeheader()
        for k in sorted(rows):
            w.writerow({f: rows[k].get(f, "") for f in FIELDS})


def update(months, log=print):
    rows = load()
    op = _opener()
    for y, m in months:
        for kind in ("exports", "imports"):
            try:
                got = month_total(kind, y, m, op)
            except Exception as e:
                log(f"  tradestat {kind} {y}-{m:02d}: {e}")
                continue
            for mth, (v, st) in got.items():
                r = rows.setdefault(mth, {"month": mth})
                # the requested month's own column is the newest estimate; the year-ago column fills gaps only
                if mth == f"{y:04d}-{m:02d}" or not r.get(f"{kind}_usd_mn"):
                    r[f"{kind}_usd_mn"] = v
                    r[f"{kind}_status"] = st
        save(rows)
    return rows


def months_back(n, today=None):
    t = today or date.today()
    y, m = t.year, t.month
    out = []
    for _ in range(n):
        out.append((y, m))
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return out


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 4
    update(months_back(n))
    print(f"{len(load())} months in {PATH}")
