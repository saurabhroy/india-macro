"""Thin client for MoSPI's open API (api.mospi.gov.in), the backend of eSankhyiki."""
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = "https://api.mospi.gov.in/api/"
UA = "india-macro-dashboard (+https://github.com/saurabhroy/india-macro)"
WORKERS = 4  # parallel page requests; kept small to be polite to the server


def _get(path, params, tries=5):
    url = BASE + path + "?" + urllib.parse.urlencode(params)
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            body = e.read()[:200]
            if e.code == 400:  # a bad query will not get better by retrying
                raise RuntimeError(f"MoSPI 400 for {url}: {body!r}")
            last = f"HTTP {e.code} {body!r}"
        except Exception as e:  # timeouts and resets on the government server are common
            last = e
        time.sleep(3 * (i + 1))
    raise RuntimeError(f"MoSPI request failed: {url}: {last}")


def fetch_all(path, limit=100, **params):
    """Return every record for a query, fetching the API's pages in parallel."""
    params = {k: v for k, v in params.items() if v is not None}
    first = _get(path, {**params, "limit": limit, "page": 1})
    rows = list(first.get("data") or [])
    total = int((first.get("meta_data") or {}).get("totalPages") or 1)
    if total > 1:
        with ThreadPoolExecutor(WORKERS) as ex:
            for d in ex.map(lambda p: _get(path, {**params, "limit": limit, "page": p}), range(2, total + 1)):
                rows.extend(d.get("data") or [])
    t0 = (first.get("meta_data") or {}).get("totalRecords")
    if t0 is not None and len(rows) < int(t0):
        raise RuntimeError(f"MoSPI {path}: got {len(rows)} of {t0} records")
    return rows
