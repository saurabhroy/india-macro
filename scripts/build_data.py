"""Build data/dashboard.json for india-macro from Indian official sources.

Run from the repository root:  python scripts/build_data.py

Every section is fetched independently. If a source is down, that section keeps the
values from the previous dashboard.json and is marked stale, so one failing server
never blanks the site.
"""
import csv
import json
import os
import sys
import traceback
from collections import defaultdict
from datetime import date, datetime, timezone

sys.path.insert(0, os.path.dirname(__file__))
import mospi  # noqa: E402
import rbi  # noqa: E402
import rbi_history  # noqa: E402
import tradestat  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
OUT = os.path.join(DATA, "dashboard.json")
HIST = os.path.join(DATA, "history")

MONTHS = {m: i for i, m in enumerate(
    ["January", "February", "March", "April", "May", "June", "July", "August",
     "September", "October", "November", "December"], start=1)}
# Indian fiscal-year quarters: Q1 = Apr-Jun ... Q4 = Jan-Mar of the following calendar year.
FYQ_END_MONTH = {"Q1": 6, "Q2": 9, "Q3": 12, "Q4": 3}


def f(x):
    try:
        return None if x in (None, "", "-", "NA") else float(str(x).replace(",", ""))
    except ValueError:
        return None


def ym(year, month_name):
    return f"{int(year):04d}-{MONTHS[month_name.strip()]:02d}"


def fyq_key(fy, q):
    """'2026-27','Q2' -> sortable key and label."""
    start = int(fy[:4])
    q_n = int(q[1])
    cal_year = start + (1 if q_n == 4 else 0)
    end_month = FYQ_END_MONTH[q]
    return f"{cal_year:04d}-{end_month:02d}", f"{q} FY{str(start + 1)[2:]}"


def yoy(series, lag=12):
    """series: list of (period, value) sorted. Returns list of (period, pct change vs lag periods earlier)."""
    idx = {p: v for p, v in series}
    out = []
    periods = [p for p, _ in series]
    for p, v in series:
        y, m = int(p[:4]), int(p[5:7])
        prev = f"{y - lag // 12:04d}-{m:02d}" if lag % 12 == 0 else None
        if prev in idx and idx[prev] and v is not None:
            out.append((p, round((v / idx[prev] - 1) * 100, 2)))
    return out


def last(series):
    return series[-1] if series else None


# ----------------------------------------------------------------------------- GDP

def build_gdp():
    def get(ind):
        return mospi.fetch_all("nas/getNASData", series="Current", frequency_code="Quarterly",
                               indicator_code=ind, Format="JSON")

    out = {"source": "MoSPI, National Statistics Office (National Accounts, base 2022-23 and 2011-12)"}
    # GDP levels (new base)
    lev = {}
    for r in get(5):
        if r["base_year"] != "2022-23":
            continue
        k, lab = fyq_key(r["year"], r["quarter"])
        lev[k] = {"label": lab, "real": f(r["constant_price"]), "nominal": f(r["current_price"])}
    keys = sorted(lev)
    # Growth: published growth rates (indicator 22) for both bases
    growth = defaultdict(dict)
    for r in get(22):
        k, lab = fyq_key(r["year"], r["quarter"])
        tag = "new" if r["base_year"] == "2022-23" else "old"
        growth[tag][k] = {"label": lab, "real": f(r["constant_price"]), "nominal": f(r["current_price"])}
    out["growth_new"] = [[k, v["label"], v["real"], v["nominal"]] for k, v in sorted(growth["new"].items())
                         if v["real"] is not None]
    out["growth_old"] = [[k, v["label"], v["real"], v["nominal"]] for k, v in sorted(growth["old"].items())
                         if v["real"] is not None]
    # Implicit deflator inflation, new base
    out["deflator"] = []
    for k, lab, real, nom in out["growth_new"]:
        if real is not None and nom is not None:
            out["deflator"].append([k, lab, round(((1 + nom / 100) / (1 + real / 100) - 1) * 100, 2)])
    out["levels"] = [[k, lev[k]["label"], lev[k]["real"], lev[k]["nominal"]] for k in keys]

    # Expenditure components (new base), real y/y growth and nominal shares of GDP
    comps = {10: "Private consumption (PFCE)", 11: "Government consumption (GFCE)",
             9: "Fixed investment (GFCF)", 14: "Exports", 15: "Imports"}
    comp_out = {}
    for ind, name in comps.items():
        ser = {}
        for r in get(ind):
            if r["base_year"] != "2022-23":
                continue
            k, lab = fyq_key(r["year"], r["quarter"])
            ser[k] = (lab, f(r["constant_price"]), f(r["current_price"]))
        rows = []
        for k in sorted(ser):
            y, m = int(k[:4]), int(k[5:7])
            prev = f"{y - 1:04d}-{m:02d}"
            g = None
            if prev in ser and ser[prev][1]:
                g = round((ser[k][1] / ser[prev][1] - 1) * 100, 2)
            share = None
            if k in lev and lev[k]["nominal"]:
                share = round(ser[k][2] / lev[k]["nominal"] * 100, 2)
            rows.append([k, ser[k][0], g, share])
        comp_out[name] = rows
    out["components"] = comp_out

    # GVA by industry: real y/y growth (indicator 21), new base
    gva = defaultdict(dict)
    labels = {}
    for r in get(21):
        if r["base_year"] != "2022-23":
            continue
        k, lab = fyq_key(r["year"], r["quarter"])
        labels[k] = lab
        gva[r["industry"]][k] = f(r["constant_price"])
    order = ["Agriculture, Livestock, Forestry and Fishing", "Mining and Quarrying", "Manufacturing",
             "Electricity, Gas, Water Supply & Other Utility Services", "Construction",
             "Trade, Hotels, Transport, Communication & Services Related to Broadcasting",
             "Financial, Real Estate & Professional Services",
             "Public Administration, Defence & Other Services", "Total Gross Value Added"]
    qs = sorted(labels)
    out["gva_quarters"] = [[k, labels[k]] for k in qs]
    out["gva"] = [[ind, [gva[ind].get(k) for k in qs]] for ind in order if ind in gva]
    return out


# ----------------------------------------------------------------------------- CPI

CPI_DIVISIONS = {
    0: "CPI (General)", 1: "Food and beverages", 2: "Paan, tobacco and intoxicants",
    3: "Clothing and footwear", 4: "Housing, water, electricity, gas and other fuels",
    5: "Furnishings, household equipment and maintenance", 6: "Health", 7: "Transport",
    8: "Information and communication", 9: "Recreation, sport and culture", 10: "Education services",
    11: "Restaurants and accommodation services", 12: "Personal care and miscellaneous",
}


def prefer_official(computed, rows):
    """Use MoSPI's published inflation rate where it exists (current series); fall back to
    the year-on-year change computed from the index (back series, where none is published)."""
    official = {ym(r["year"], r["month"]): f(r.get("inflation")) for r in rows}
    out = []
    for p, v in computed:
        o = official.get(p)
        out.append((p, o if o is not None else v))
    return out


def build_cpi():
    out = {"source": "MoSPI, National Statistics Office (CPI, base 2024=100; official back series from 2013)"}
    series = {}
    # Headline, rural / urban / combined
    for sector, name in ((3, "combined"), (1, "rural"), (2, "urban")):
        rows = mospi.fetch_all("cpi/getCPIData", base_year="2024", level="Group", state_code=1,
                               sector_code=sector, division_code=0)
        idx = sorted({ym(r["year"], r["month"]): f(r["index"]) for r in rows}.items())
        series[name] = {"index": idx, "yoy": prefer_official(yoy(idx), rows)}
    # Divisions, combined
    divs = {}
    for code, name in CPI_DIVISIONS.items():
        if code == 0:
            continue
        rows = mospi.fetch_all("cpi/getCPIData", base_year="2024", level="Group", state_code=1,
                               sector_code=3, division_code=code)
        rows = [r for r in rows if r.get("group") in (None, "")]
        idx = sorted({ym(r["year"], r["month"]): f(r["index"]) for r in rows}.items())
        divs[name] = prefer_official(yoy(idx), rows)
    out["headline"] = series["combined"]["yoy"]
    out["headline_index"] = series["combined"]["index"]
    out["rural"] = series["rural"]["yoy"]
    out["urban"] = series["urban"]["yoy"]
    out["divisions"] = divs
    # Momentum: 3-month change in the index, annualised (not seasonally adjusted, so read with care)
    idx = series["combined"]["index"]
    mom3 = []
    for i in range(3, len(idx)):
        a, b = idx[i - 3][1], idx[i][1]
        if a and b:
            mom3.append((idx[i][0], round(((b / a) ** 4 - 1) * 100, 2)))
    out["headline_3m_ann_nsa"] = mom3
    return out


# ----------------------------------------------------------------------------- WPI

def build_wpi():
    out = {"source": "Office of the Economic Adviser, DPIIT (WPI, base 2022-23 and 2011-12), via MoSPI API"}
    groups = {"1000000000": "WPI (all commodities)", "1100000000": "Primary articles",
              "1200000000": "Fuel and power", "1300000000": "Manufactured products",
              "1400000000": "WPI food index"}
    new = {}
    for code, name in groups.items():
        rows = mospi.fetch_all("wpi/getWpiRecords", base_year="2022-23", major_group_code=code)
        rows = [r for r in rows if r.get("group") in (None, "")]
        idx = sorted({ym(r["year"], r["month"]): f(r["index_value"]) for r in rows}.items())
        new[name] = yoy(idx)
    out["new"] = new
    rows = mospi.fetch_all("wpi/getWpiRecords", base_year="2011-12", major_group_code="1000000000")
    rows = [r for r in rows if r.get("group") in (None, "")]
    idx = sorted({ym(r["year"], r["month"]): f(r["index_value"]) for r in rows}.items())
    out["old_headline"] = [x for x in yoy(idx) if x[0] >= "2014-01"]
    return out


# ----------------------------------------------------------------------------- IIP

def build_iip():
    out = {"source": "MoSPI, National Statistics Office (IIP, base 2022-23 and 2011-12)"}
    rows = mospi.fetch_all("iip/getIIPMonthly", base_year="2022-23", Format="JSON")
    want = defaultdict(dict)
    for r in rows:
        sub = (r.get("sub_category") or "").strip()
        if sub:
            continue
        name = r["category"] if r["type"] != "General" else "General index"
        want[(r["type"], name)][ym(r["year"], r["month"])] = f(r["growth_rate"])
    out["new"] = {f"{t}|{n}": sorted((k, v) for k, v in d.items() if v is not None) for (t, n), d in want.items()}
    rows = mospi.fetch_all("iip/getIIPMonthly", base_year="2011-12", type="General", Format="JSON")
    old = {ym(r["year"], r["month"]): f(r["growth_rate"]) for r in rows
           if (r.get("sub_category") or "") == "" and r["category"] == "General"}
    out["old_general"] = sorted((k, v) for k, v in old.items() if v is not None and k >= "2014-01")
    return out


# ----------------------------------------------------------------------------- PLFS

def build_plfs():
    out = {"source": "MoSPI, National Statistics Office (Periodic Labour Force Survey, current weekly status)"}
    monthly = {}
    for code, name in ((1, "lfpr"), (2, "wpr"), (3, "ur")):
        rows = mospi.fetch_all("plfs/getData", indicator_code=code, frequency_code=3, Format="JSON")
        d = defaultdict(dict)
        for r in rows:
            if r["state"] != "All India":
                continue
            key = f'{r["AgeGroup"]}|{r["gender"]}|{r["sector"]}'
            d[key][ym(r["year"], r["month"])] = f(r["value"])
        monthly[name] = {k: sorted(v.items()) for k, v in d.items()}
    out["monthly"] = monthly
    # Quarterly urban unemployment, the long-running series (from 2018)
    rows = mospi.fetch_all("plfs/getData", indicator_code=3, frequency_code=2, age_code="1,2", Format="JSON")
    qmap = {"Jan-Mar": 3, "Apr-Jun": 6, "Jul-Sep": 9, "Oct-Dec": 12}
    d = defaultdict(dict)
    for r in rows:
        if r["state"] != "All India" or r.get("quarter") not in qmap:
            continue
        key = f'{r["AgeGroup"]}|{r["gender"]}|{r["sector"]}'
        d[key][f'{int(r["year"]):04d}-{qmap[r["quarter"]]:02d}'] = f(r["value"])
    # Data check: in at least one quarter (Apr-Jun 2019, urban) the API repeats the 15-29 figures
    # in the 15+ rows for every sex. Where that happens for all three sexes at once, the 15+
    # values are dropped (shown as a gap) and the quarter is listed in `flags`.
    flags = []
    periods = {p for k, v in d.items() for p in v}
    for sector in ("urban", "rural", "rural + urban"):
        for p in sorted(periods):
            same = [d.get(f"15 years and above|{g}|{sector}", {}).get(p) is not None and
                    d.get(f"15 years and above|{g}|{sector}", {}).get(p) == d.get(f"15-29 years|{g}|{sector}", {}).get(p)
                    for g in ("male", "female", "person")]
            if all(same):
                for g in ("male", "female", "person"):
                    d[f"15 years and above|{g}|{sector}"].pop(p, None)
                flags.append(f"PLFS quarterly, {sector}, quarter ending {p}: ages 15+ values duplicate the ages 15-29 values in the MoSPI API; omitted.")
    out["flags"] = flags
    out["quarterly_ur"] = {k: sorted(v.items()) for k, v in d.items()
                           if k.split("|")[0] in ("15 years and above", "15-29 years")}
    return out


# ----------------------------------------------------------------------------- RBI

def read_csv(path):
    if not os.path.exists(path):
        return []
    with open(path, newline="") as fh:
        return list(csv.DictReader(fh))


def write_csv(path, rows, fields):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=fields)
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in fields})


DAILY_FIELDS = ["date", "repo", "sdf", "msf", "crr", "slr", "usdinr", "call_low", "call_high",
                "tbill_91", "tbill_182", "tbill_364", "gsec_2029", "gsec_2031", "gsec_2036",
                "gsec_2041", "gsec_2056", "sensex", "nifty"]


def build_rbi():
    out = {"source": "Reserve Bank of India (current rates; FBIL reference rates; benchmark G-sec yields)"}
    cur = rbi.current_rates()
    out["current"] = cur

    # Daily snapshot history, accumulated by this job (one row per G-sec date)
    path = os.path.join(HIST, "rbi_daily.csv")
    rows = {r["date"]: r for r in read_csv(path)}
    d = cur.get("gsec_date") or cur.get("fx_date") or date.today().isoformat()
    row = {k: cur.get(k, "") for k in DAILY_FIELDS if k in cur}
    for g in cur.get("gsecs", []):
        row[f"gsec_{g['maturity_year']}"] = g["yield"]
    row["date"] = d
    rows[d] = {**rows.get(d, {}), **row}
    hist = [rows[k] for k in sorted(rows)]
    write_csv(path, hist, DAILY_FIELDS + sorted({k for r in hist for k in r} - set(DAILY_FIELDS)))
    out["daily"] = [{k: (f(v) if k != "date" else v) for k, v in r.items() if v not in ("", None)} for r in hist]

    # Policy repo rate: seeded from MPC decisions; a change on the RBI home page is appended
    path = os.path.join(HIST, "repo_rate.csv")
    rep = read_csv(path)
    if rep and abs(float(rep[-1]["repo"]) - cur["repo"]) > 1e-9:
        rep.append({"date": d, "repo": cur["repo"], "note": "detected from RBI home page"})
        write_csv(path, rep, ["date", "repo", "note"])
    out["repo_history"] = [[r["date"], float(r["repo"])] for r in rep]

    # INR/USD reference rate, full archive since 2015 (refreshed in full each run)
    fx = rbi.usdinr_history()
    out["usdinr"] = fx
    return out


# ----------------------------------------------------------------------------- RBI statistical releases

def _rows(name, numeric_skip=("date", "quarter_end", "label", "status", "release_date", "month")):
    out = []
    for k, r in sorted(rbi_history.load(name).items()):
        out.append({c: (v if c in numeric_skip else f(v)) for c, v in r.items() if v not in ("", None)})
    return out


def build_external():
    """Balance of payments, reserves and services trade from RBI press releases (history kept in CSVs)."""
    out = {"source": "Reserve Bank of India press releases (Weekly Statistical Supplement; quarterly balance of "
                     "payments; monthly services trade)"}
    new = rbi_history.update(rbi_history.recent_months(back=1), log=print)
    out["new_releases_read"] = new
    res = _rows("fx_reserves")
    out["reserves"] = [[r["date"], r.get("total_usd_mn"), r.get("fca_usd_mn"), r.get("gold_usd_mn"),
                        r.get("sdr_usd_mn"), r.get("imf_usd_mn")] for r in res]
    bop = _rows("bop_quarterly")
    out["bop"] = bop
    svc = _rows("services_trade")
    svc_series = [(r["month"], r.get("exports_usd_mn"), r.get("imports_usd_mn")) for r in svc]
    idx = {m: (e, i) for m, e, i in svc_series}
    rows = []
    for m, e, i in svc_series:
        y, mo = int(m[:4]), int(m[5:7])
        prev = idx.get(f"{y - 1:04d}-{mo:02d}")
        rows.append([m, e, i, round((e / prev[0] - 1) * 100, 2) if prev and prev[0] else None,
                     round((i / prev[1] - 1) * 100, 2) if prev and prev[1] else None])
    out["services"] = rows
    # Import cover: reserves over average monthly imports of goods and services in the last four quarters
    q = [b for b in bop if b.get("goods_imports") is not None and b.get("services_imports") is not None]
    if res and len(q) >= 4:
        last4 = q[-4:]
        monthly = sum(b["goods_imports"] + b["services_imports"] for b in last4) / 12 * 1000  # US$ mn
        out["import_cover_months"] = round(res[-1]["total_usd_mn"] / monthly, 1)
        out["import_cover_basis"] = f"{last4[0]['label']}–{last4[-1]['label']}"
    if not res:
        raise RuntimeError("no reserves history available")
    return out


def build_banking():
    """Scheduled commercial banks' credit and deposits, and broad money, from the RBI's weekly supplement."""
    out = {"source": "Reserve Bank of India, Weekly Statistical Supplement (scheduled commercial banks; money stock)"}
    bb = _rows("bank_business")
    out["banks"] = [[r["date"], r.get("credit_yoy"), r.get("nonfood_yoy"), r.get("deposits_yoy"),
                     r.get("credit_cr"), r.get("deposits_cr")] for r in bb]
    m3 = _rows("money_m3")
    dates = [r["date"] for r in m3]

    def spurious(d):
        # Before the December 2025 change, fortnights ended on alternate Fridays. A 'March 31'
        # point squeezed between two of them comes from the table's financial-year-start column.
        if not d.endswith("-03-31") or d >= "2025-12-15":
            return False
        dd = date.fromisoformat(d)
        return any(o != d and abs((date.fromisoformat(o) - dd).days) <= 7 for o in dates)
    out["m3"] = [[r["date"], r.get("m3_yoy"), r.get("m3_cr")] for r in m3 if not spurious(r["date"])]
    if not bb:
        raise RuntimeError("no bank history available")
    return out


def build_trade():
    """Monthly merchandise exports and imports (US$ million) from the Commerce Ministry's data bank."""
    out = {"source": "Ministry of Commerce and Industry, Export Import Data Bank (tradestat.commerce.gov.in)"}
    tradestat.update(tradestat.months_back(4), log=print)  # recent months, to pick up revisions
    rows = tradestat.load()
    series = []
    for mth in sorted(rows):
        r = rows[mth]
        ex, im = f(r.get("exports_usd_mn")), f(r.get("imports_usd_mn"))
        if ex is None and im is None:
            continue
        y, mo = int(mth[:4]), int(mth[5:7])
        prev = rows.get(f"{y - 1:04d}-{mo:02d}", {})
        pe, pi = f(prev.get("exports_usd_mn")), f(prev.get("imports_usd_mn"))
        series.append([mth, ex, im, round(ex - im, 1) if ex is not None and im is not None else None,
                       round((ex / pe - 1) * 100, 2) if ex and pe else None,
                       round((im / pi - 1) * 100, 2) if im and pi else None,
                       r.get("exports_status") or ""])
    if not series:
        raise RuntimeError("no merchandise trade history available")
    out["monthly"] = series
    return out


# ----------------------------------------------------------------------------- main

BUILDERS = {"gdp": build_gdp, "cpi": build_cpi, "wpi": build_wpi, "iip": build_iip,
            "plfs": build_plfs, "rbi": build_rbi, "external": build_external, "banking": build_banking,
            "trade": build_trade}


def main(only=None):
    prev = {}
    if os.path.exists(OUT):
        with open(OUT) as fh:
            prev = json.load(fh)
    sections = dict(prev.get("sections", {}))
    status = dict(prev.get("status", {}))
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    failed = []
    for name, fn in BUILDERS.items():
        if only and name not in only:
            continue
        try:
            t0 = datetime.now()
            sections[name] = fn()
            print(f"  {name}: {(datetime.now() - t0).seconds}s", flush=True)
            status[name] = {"ok": True, "updated": now}
            print(f"[ok] {name}")
        except Exception as e:  # keep the last good copy of this section
            traceback.print_exc()
            failed.append(name)
            st = status.get(name, {})
            status[name] = {"ok": False, "updated": st.get("updated"), "error": str(e)[:300], "tried": now}
            print(f"[stale] {name}: {e}")
    doc = {"generated_at": now, "sections": sections, "status": status}
    os.makedirs(DATA, exist_ok=True)
    with open(OUT, "w") as fh:
        json.dump(doc, fh, separators=(",", ":"))
    print(f"wrote {OUT} ({os.path.getsize(OUT) // 1024} KB); failed: {failed or 'none'}")
    # Fail the job only if nothing at all could be fetched
    return 1 if failed and len(failed) == len(only or BUILDERS) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:] or None))
