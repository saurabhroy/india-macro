"""Keep history files built from RBI statistical press releases up to date.

Files in data/history/:
  rbi_releases.json   which press releases have been read (so each is fetched once)
  fx_reserves.csv     weekly foreign exchange reserves (US$ million)
  bank_business.csv   fortnightly scheduled commercial banks' credit and deposits
  money_m3.csv        fortnightly broad money (M3)
  bop_quarterly.csv   quarterly balance of payments, major items (US$ billion, net)
  services_trade.csv  monthly services exports and imports (US$ million)

Run `python scripts/rbi_history.py 2019-01` once to backfill from a start month;
the daily build calls update() for the current and previous month.
"""
import csv
import json
import os
import sys
from datetime import date

sys.path.insert(0, os.path.dirname(__file__))
import rbi_pr  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HIST = os.environ.get("INDIA_MACRO_HIST") or os.path.join(ROOT, "data", "history")
SEEN = os.path.join(HIST, "rbi_releases.json")

FILES = {
    "fx_reserves": ["date", "total_usd_mn", "fca_usd_mn", "gold_usd_mn", "sdr_usd_mn", "imf_usd_mn", "total_inr_cr"],
    "bank_business": ["date", "credit_cr", "credit_yoy", "nonfood_cr", "nonfood_yoy", "deposits_cr", "deposits_yoy"],
    "money_m3": ["date", "m3_cr", "m3_yoy"],
    "bop_quarterly": ["quarter_end", "label", "status", "current_account", "ca_pct_gdp", "goods", "goods_exports",
                      "goods_imports", "services", "services_exports", "services_imports", "primary_income",
                      "secondary_income", "fdi", "portfolio", "nri_deposits", "ecb", "reserve_change", "errors",
                      "release_date"],
    "services_trade": ["month", "exports_usd_mn", "imports_usd_mn", "release_date"],
}
KEY = {"fx_reserves": "date", "bank_business": "date", "money_m3": "date", "bop_quarterly": "quarter_end",
       "services_trade": "month"}


def kind(title):
    t = title.lower()
    if "weekly statistical supplement" in t:
        return "wss"
    if "balance of payments" in t and "quarter" in t and t.startswith("developments in india"):
        return "bop"
    if "international trade in services" in t and "monthly data" in t:
        return "services"
    return None


def load(name):
    path = os.path.join(HIST, name + ".csv")
    if not os.path.exists(path):
        return {}
    with open(path, newline="") as fh:
        return {r[KEY[name]]: r for r in csv.DictReader(fh)}


def save(name, rows):
    os.makedirs(HIST, exist_ok=True)
    with open(os.path.join(HIST, name + ".csv"), "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=FILES[name])
        w.writeheader()
        for k in sorted(rows):
            w.writerow({f: rows[k].get(f, "") for f in FILES[name]})


def _m3_date(release_date, month_day):
    """The M3 table gives 'Nov. 15' without a year: take the latest such date on or before the release."""
    if not month_day:
        return None
    mon, day = rbi_pr.MONTHS[month_day[0].lower()], int(month_day[1])
    y = int(release_date[:4])
    d = date(y, mon, day)
    if d.isoformat() > release_date:
        d = date(y - 1, mon, day)
    return d.isoformat()


def ingest(prid, k, op, data):
    d, title, text, tables = rbi_pr.fetch(prid, op)
    if k == "wss":
        w = rbi_pr.parse_wss(tables)
        r = w.get("reserves")
        if r:
            g = lambda key, f: (r.get(key) or {}).get(f)
            data["fx_reserves"][r["date"]] = {
                "date": r["date"], "total_usd_mn": g("Total Reserves", "usd_mn"),
                "fca_usd_mn": g("Foreign Currency Assets", "usd_mn"), "gold_usd_mn": g("Gold", "usd_mn"),
                "sdr_usd_mn": g("SDRs", "usd_mn"), "imf_usd_mn": g("Reserve Position in the IMF", "usd_mn"),
                "total_inr_cr": g("Total Reserves", "inr_cr")}
        b = w.get("banks")
        if b:
            data["bank_business"][b["date"]] = {k2: b.get(k2) for k2 in FILES["bank_business"]}
        m = w.get("m3")
        if m and d:
            md = _m3_date(d, m.get("month_day"))
            if md:
                data["money_m3"][md] = {"date": md, "m3_cr": m.get("level_cr"), "m3_yoy": m.get("yoy")}
        return bool(r or b)
    if k == "bop":
        recs = rbi_pr.parse_bop(title, text, tables)
        for rec in recs:
            old = data["bop_quarterly"].get(rec["quarter_end"])
            # a later release revises earlier quarters: keep the most recent release's numbers
            new = {k2: v for k2, v in rec.items() if v not in (None, "")}
            if not old or (old.get("release_date") or "") <= (d or ""):
                # newer release wins; fields it lacks (e.g. share of GDP) keep the older value
                data["bop_quarterly"][rec["quarter_end"]] = {**(old or {}), **new, "release_date": d}
            else:
                data["bop_quarterly"][rec["quarter_end"]] = {**new, **old}
        return bool(recs)
    if k == "services":
        s = rbi_pr.parse_services(tables)
        for mth, (ex, im) in s.items():
            old = data["services_trade"].get(mth)
            if not old or (old.get("release_date") or "") <= (d or ""):
                data["services_trade"][mth] = {"month": mth, "exports_usd_mn": ex, "imports_usd_mn": im, "release_date": d}
        return bool(s)
    return False


def update(months, log=print):
    """months: list of (year, month). Reads any new statistical releases listed in those months."""
    seen = json.load(open(SEEN)) if os.path.exists(SEEN) else {}
    data = {n: load(n) for n in FILES}
    op = rbi_pr._opener()
    new = 0
    for y, m in months:
        try:
            listing = rbi_pr.list_month(y, m, op)
        except Exception as e:
            log(f"  list {y}-{m:02d} failed: {e}")
            continue
        for prid, title in listing:
            k = kind(title)
            if not k or str(prid) in seen:
                continue
            try:
                ok = ingest(prid, k, op, data)
                seen[str(prid)] = {"kind": k, "parsed": ok}
                new += 1
                if not ok:
                    log(f"  {prid} ({k}) parsed nothing: {title[:80]}")
            except Exception as e:
                log(f"  {prid} ({k}) failed: {e}")
        log(f"  {y}-{m:02d}: {len(listing)} releases listed")
        # save as we go so a long backfill can resume
        for n in FILES:
            save(n, data[n])
        with open(SEEN, "w") as fh:
            json.dump(seen, fh, indent=0, sort_keys=True)
    return new


def recent_months(today=None, back=1):
    t = today or date.today()
    out = []
    y, m = t.year, t.month
    for _ in range(back + 1):
        out.append((y, m))
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return out


if __name__ == "__main__":
    start = sys.argv[1] if len(sys.argv) > 1 else None
    if start:
        y, m = map(int, start.split("-"))
        t = date.today()
        end = tuple(map(int, sys.argv[2].split("-"))) if len(sys.argv) > 2 else (t.year, t.month)
        months = []
        while (y, m) <= end:
            months.append((y, m))
            m += 1
            if m == 13:
                y, m = y + 1, 1
    else:
        months = recent_months()
    print(f"new releases read: {update(months)}")
