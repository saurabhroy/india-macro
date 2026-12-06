"""Read statistical press releases from the RBI website (www.rbi.org.in).

The RBI publishes its regular data releases as HTML press releases with plain tables:
  * "Reserve Bank of India – Bulletin Weekly Statistical Supplement – Extract" (weekly):
    foreign exchange reserves, scheduled commercial banks' credit and deposits, money stock;
  * "Developments in India's Balance of Payments during the ... Quarter" (quarterly);
  * "Monthly Data on India's International Trade in Services" (monthly).

The press-release archive is browsed month by month through the page's own archive form
(the same request a visitor's click sends). Nothing here needs a login.
"""
import html
import http.cookiejar
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime

UA = "Mozilla/5.0 (compatible; india-macro-dashboard; +https://github.com/saurabhroy/india-macro)"
LIST = "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx"
PAUSE = 0.6  # seconds between requests, to be polite

MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def _opener():
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = [("User-Agent", UA)]
    return op


def _open(op, url, data=None, tries=4):
    last = None
    for i in range(tries):
        try:
            time.sleep(PAUSE)
            return op.open(url, data=data, timeout=120).read().decode("utf-8", "replace")
        except Exception as e:
            last = e
            time.sleep(3 * (i + 1))
    raise RuntimeError(f"RBI request failed: {url}: {last}")


def _clean(s):
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s))).strip()


def _index(page):
    """(prid, title) pairs listed on a press-release list page."""
    out = []
    for prid, title in re.findall(r'prid=(\d+)[^>]*>(.*?)</a>', page, flags=re.S | re.I):
        t = _clean(title)
        if t:
            out.append((int(prid), t))
    return out


def list_month(year, month, op=None):
    """Press releases of one calendar month (newest first)."""
    op = op or _opener()
    page = _open(op, LIST)
    form = dict(re.findall(r'<input type="hidden" name="([^"]+)" id="[^"]+" value="([^"]*)"', page))
    form.update({"hdnYear": str(year), "hdnMonth": str(month), "UsrFontCntr$btn": ""})
    page = _open(op, LIST, data=urllib.parse.urlencode(form).encode())
    return _index(page)


def list_recent(op=None):
    """Press releases on the default (most recent) list page."""
    return _index(_open(op or _opener(), LIST))


def fetch(prid, op=None):
    """Return (date_iso, title, text, tables) for one press release."""
    page = _open(op or _opener(), f"{LIST}?prid={prid}")
    tables = []
    for tb in re.findall(r"<table.*?</table>", page, flags=re.S | re.I):
        rows = []
        for tr in re.findall(r"<tr.*?</tr>", tb, flags=re.S | re.I):
            rows.append([_clean(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, flags=re.S | re.I)])
        tables.append(rows)
    text = _clean(re.sub(r"<script.*?</script>|<style.*?</style>", " ", page, flags=re.S))
    m = re.search(r"Date\s*:\s*([A-Z][a-z]{2})\w*\.? (\d{1,2}), (\d{4})", text)
    d = None
    if m:
        d = f"{int(m.group(3)):04d}-{MONTHS[m.group(1).lower()[:3]]:02d}-{int(m.group(2)):02d}"
    tm = re.search(r"Date\s*:\s*\S+ \d{1,2}, \d{4}\s+(.*?)\s{0,2}(?:\(|1\.|Preliminary|The values|Data on|$)", text)
    return d, (tm.group(1) if tm else ""), text, tables


def num(s):
    s = (s or "").replace(",", "").replace("−", "-").strip()
    try:
        return float(s)
    except ValueError:
        return None


def parse_date_words(s):
    """'November 27, 2026' or 'Nov. 15, 2026' -> ISO date."""
    m = re.search(r"([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4})", s)
    if not m:
        return None
    return f"{int(m.group(3)):04d}-{MONTHS[m.group(1).lower()]:02d}-{int(m.group(2)):02d}"


# ----------------------------------------------------------------------------- parsers

def parse_wss(tables):
    """Weekly Statistical Supplement extract -> dict with reserves and bank business rows."""
    out = {}
    for tb in tables:
        flat = " ".join(" ".join(r) for r in tb[:3])
        if "Foreign Exchange Reserves" in flat:
            asof = next((parse_date_words(c) for r in tb[:3] for c in r if "As on" in c), None)
            vals = {}
            for r in tb:
                if len(r) >= 3 and re.match(r"^\d(\.\d)? ", r[0]):
                    key = re.sub(r"^[\d.]+ ", "", r[0]).replace("#", "").strip()
                    vals[key] = {"inr_cr": num(r[1]), "usd_mn": num(r[2]),
                                 "yoy_usd_mn": num(r[8]) if len(r) > 8 else None}
            if asof and "Total Reserves" in vals:
                out["reserves"] = {"date": asof, **{k: v for k, v in vals.items()}}
        elif "Scheduled Commercial Banks - Business in India" in flat:
            asof = next((parse_date_words(c) for r in tb[:4] for c in r if "Outstanding as on" in c), None)
            rows = {}
            for r in tb:
                if len(r) >= 7 and r[0]:
                    rows[r[0]] = r
            def row(prefix):
                return next((v for k, v in rows.items() if k.startswith(prefix)), None)
            dep, depg, cred, credg, nonfood = row("2.1 Aggregate"), row("2.1a"), row("7 Bank Credit"), row("7.1a"), row("7a.2")
            if asof and cred:
                rec = {"date": asof,
                       "deposits_cr": num(dep[1]) if dep else None,
                       "deposits_yoy": num(depg[-1]) if depg else None,
                       "credit_cr": num(cred[1]),
                       "credit_yoy": num(credg[-1]) if credg else None}
                if nonfood and num(nonfood[1]) is not None and num(nonfood[-1]) is not None:
                    lvl, chg = num(nonfood[1]), num(nonfood[-1])
                    rec["nonfood_cr"] = lvl
                    rec["nonfood_yoy"] = round(chg / (lvl - chg) * 100, 1) if lvl - chg else None
                out["banks"] = rec
        elif "Money Stock" in flat:
            for r in tb:
                if r and r[0] == "M3" and len(r) >= 13:
                    asof = None
                    for rr in tb[:6]:
                        for c in rr:
                            m = re.match(r"([A-Z][a-z]{2})[a-z]*\.? (\d{1,2})\*?$", c)
                            if m:
                                asof = m.groups()
                    out["m3"] = {"level_cr": num(r[2]), "yoy": num(r[-1]), "month_day": asof}
    return out


BOP_ROWS = {
    "A. Current Account": "current_account", "1. Goods": "goods", "2. Services": "services",
    "3. Primary Income": "primary_income", "4. Secondary Income": "secondary_income",
    "1. Direct Investment": "fdi", "2. Portfolio Investment": "portfolio",
    "NRI Deposits": "nri_deposits", "ECBs to India": "ecb",
    "4. Reserve Assets": "reserve_change", "Change in Reserves": "reserve_change", "C. Errors": "errors",
}
FYQ = {"April-June": ("Q1", 6), "July-September": ("Q2", 9), "October-December": ("Q3", 12), "January-March": ("Q4", 3)}


def _dash(s):
    return re.sub(r"\s*[–—-]\s*", "-", s or "")


def parse_bop(title, text, tables):
    """Quarterly BoP press release -> list of quarter records (net values, US$ bn)."""
    text = re.sub(r"(Q\d):\s+(\d{4})", r"\1:\2", text)
    tables = [[[_dash(c) if i == 0 or "-" in c or "–" in c else c for i, c in enumerate(r)] for r in tb] for tb in tables]
    m = re.search(r"(First|Second|Third|Fourth) Quarter \(([A-Za-z]+-[A-Za-z]+)\) of (\d{4})-(\d{2})", title + " " + text)
    if not m:
        return []
    for tb in tables:
        hdr = next((r for r in tb if any("Credit" == c for c in r)), None)
        if not hdr:
            continue
        period_row = tb[tb.index(hdr) - 1]
        periods = [c for c in period_row if c]
        recs = []
        for pi, p in enumerate(periods):
            pm = re.match(r"([A-Za-z]+-[A-Za-z]+) (\d{4})", p)
            if not pm or pm.group(1) not in FYQ:
                continue  # half-year and other cumulative columns are skipped
            q, end_m = FYQ[pm.group(1)]
            cal_year = int(pm.group(2))
            rec = {"quarter_end": f"{cal_year:04d}-{end_m:02d}", "status": p.split()[-1] if p.split()[-1] in ("P", "PR") else ""}
            fy_start = cal_year - (1 if end_m == 3 else 0)
            rec["label"] = f"{q} FY{str(fy_start + 1)[2:]}"
            for r in tb:
                if not r or not r[0]:
                    continue
                key = next((v for k, v in BOP_ROWS.items() if r[0].startswith(k)), None)
                if key and len(r) >= 1 + 3 * (pi + 1):
                    rec[key] = num(r[1 + 3 * pi + 2])
                    if key in ("goods", "services"):
                        rec[key + "_exports"] = num(r[1 + 3 * pi])
                        rec[key + "_imports"] = num(r[1 + 3 * pi + 1])
            if "current_account" in rec:
                recs.append(rec)
        # CA as % of GDP is stated in the text for the latest quarter and the year-ago quarter
        for amt, pctv, qlab in re.findall(
                r"current account (?:deficit|surplus|balance)[^.]*?US\$ ([\d.]+) billion \(([\d.]+) per cent of GDP\) in (Q\d:\d{4}-\d{2})", text):
            for rec in recs:
                if rec["label"] == f"{qlab[:2]} FY{qlab[-2:]}":
                    sign = -1 if (rec.get("current_account") or 0) < 0 else 1
                    rec["ca_pct_gdp"] = sign * float(pctv)
        # any "US$ x billion (y per cent of GDP) in Qn:YYYY-YY" in the text refers to the current account
        found = re.findall(r"US\$ ([\d.]+) billion \(([\d.]+) per cent of GDP\) in (Q\d:\d{4}-\d{2})", text)
        found += re.findall(r"US\$ ([\d.]+) billion \(([\d.]+) per cent of GDP\) a year ago \[i\.e\.,? (Q\d:\d{4}-\d{2})\]", text)
        for amt, pctv, qlab in found:
            for rec in recs:
                if rec["label"] == f"{qlab[:2]} FY{qlab[-2:]}" and "ca_pct_gdp" not in rec:
                    sign = -1 if (rec.get("current_account") or 0) < 0 else 1
                    rec["ca_pct_gdp"] = sign * float(pctv)
        return recs
    return []


def parse_services(tables):
    """Monthly services trade release -> {YYYY-MM: (exports, imports)} in US$ million."""
    out = {}
    for tb in tables:
        # layout 1: one row per month, "September – 2026 | exports (growth) | imports (growth)"
        for r in tb:
            if len(r) == 3:
                m = re.match(r"^([A-Za-z]+)\s*[–-]\s*(\d{4})", r[0] or "")
                if m and m.group(1)[:3].lower() in MONTHS:
                    ex = num(re.sub(r"\(.*?\)", "", r[1]))
                    im = num(re.sub(r"\(.*?\)", "", r[2]))
                    if ex is not None and im is not None:
                        out[f"{int(m.group(2)):04d}-{MONTHS[m.group(1)[:3].lower()]:02d}"] = (ex, im)
        # layout 2: months down the side, two fiscal years across
        hdr = next((r for r in tb if len(r) == 4 and all(re.match(r"^\d{4}-\d{2}$", c or "") for c in r)), None)
        if not hdr:
            continue
        fys = [int(c[:4]) for c in hdr[0:2]]
        for r in tb:
            if not r or len(r) < 5:
                continue
            mname = r[0].split()[0] if r[0] else ""
            if mname[:3].lower() not in MONTHS or "-" in r[0]:
                continue
            mo = MONTHS[mname[:3].lower()]
            for j, fy in enumerate(fys):
                y = fy + (1 if mo <= 3 else 0)
                ex = num(re.sub(r"\(.*?\)", "", r[1 + j]))
                im = num(re.sub(r"\(.*?\)", "", r[3 + j]))
                if ex is not None and im is not None:
                    out[f"{y:04d}-{mo:02d}"] = (ex, im)
    return out
