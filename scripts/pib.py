"""Read press releases from the Press Information Bureau (pib.gov.in).

Used for two monthly releases that have no open data feed reachable from cloud servers:
  * Ministry of Finance (CGA): "Accounts of the Union Government ... up to <month>";
  * Ministry of Commerce & Industry: "India's foreign trade: <month>" (merchandise exports and imports).

Releases are listed with the page's own ministry/month filter (the same form a visitor uses).
"""
import html
import http.cookiejar
import re
import time
import urllib.parse
import urllib.request

UA = "Mozilla/5.0 (compatible; india-macro-dashboard; +https://github.com/saurabhroy/india-macro)"
LIST = "https://www.pib.gov.in/allRel.aspx?reg=3&lang=1"
RELEASE = "https://www.pib.gov.in/PressReleasePage.aspx?PRID={}"
MINISTRY = {"finance": "15", "commerce": "16"}
PAUSE = 0.8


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
    raise RuntimeError(f"PIB request failed: {url}: {last}")


def _clean(s):
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s))).strip()


def _form(page):
    f = dict(re.findall(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', page))
    for name in re.findall(r'<select[^>]+name="([^"]+)"', page):
        block = re.search(r'<select[^>]+name="' + re.escape(name) + r'".*?</select>', page, flags=re.S).group(0)
        m = re.search(r'<option[^>]*selected="selected"[^>]*value="([^"]*)"', block) or re.search(r'<option[^>]*value="([^"]*)"', block)
        if m:
            f[name] = m.group(1)
    return f


def list_releases(ministry, year, month, op=None):
    """(prid, title) for one ministry's English releases in one month."""
    op = op or _opener()
    page = _open(op, LIST)
    f = _form(page)
    p = "ctl00$ContentPlaceHolder1$"
    f.update({p + "ddlMinistry": MINISTRY[ministry], p + "ddlday": "0", p + "ddlMonth": str(month), p + "ddlYear": str(year),
              "__EVENTTARGET": p + "ddlYear", "__EVENTARGUMENT": ""})
    page = _open(op, LIST, data=urllib.parse.urlencode(f).encode())
    out = []
    for prid, title in re.findall(r'PRID=(\d+)[^>]*>(.*?)</a>', page, flags=re.S):
        t = _clean(title)
        if t:
            out.append((int(prid), t))
    return out


def release_text(prid, op=None):
    page = _open(op or _opener(), RELEASE.format(prid))
    body = re.search(r'<div[^>]+class="[^"]*innner-page-main-about-us-content-right-part[^"]*".*', page, flags=re.S)
    page = body.group(0) if body else page
    tables = []
    for tb in re.findall(r"<table.*?</table>", page, flags=re.S | re.I):
        rows = []
        for tr in re.findall(r"<tr.*?</tr>", tb, flags=re.S | re.I):
            rows.append([_clean(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, flags=re.S | re.I)])
        tables.append(rows)
    return _clean(re.sub(r"<script.*?</script>|<style.*?</style>", " ", page, flags=re.S)), tables
