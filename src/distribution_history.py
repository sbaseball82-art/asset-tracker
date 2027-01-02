"""Public amounts only, by ex-date (JP: settlement date). No account balances."""
from datetime import date, timedelta
from decimal import Decimal
from http.client import HTTPException
import sys

from src.portfolio_dividends import year_start, iso, number
from src.fund_distributions import RULES, REVIEWED, fetch_history, _instrument, SOURCE
from src.official_dividends import HDV, USD_REVIEWED


# Complete calendar years only. USD/share, JPY/10,000 units. See spec for sources.
# HDV is consistently on the post-April 2026 basis, including March 2026.
BASE = {
    "VYM": (3.478, 3.4945, 3.5008), "VTI": (3.4128, 3.6743, 3.7566),
    "VT": (2.1419, 2.2939, 2.5732), "QQQ": (2.53583, 2.84647, 2.79485),
    "SPYD": (1.82763, 1.86374, 1.95704), "HDV": (.778699, .823007, .782125),
    "FTNT": (0, 0, 0), "8931224C": (None, None, 237),
    **{s: (0, 0, 0) for s in ("29313233", "04311181", "89311199", "79314186")},
}
# Reuse reviewed 2026 filings. A distribution on the same date is never added twice.
US = {
    "VYM": [*USD_REVIEWED["VYM"][1][1:], ("2026-12-18","2026-12-22",1.0189)],
    "VTI": [*USD_REVIEWED["VTI"][1][1:], ("2026-12-22","2026-12-24",1.1246)],
    "QQQ": [*USD_REVIEWED["QQQ"][1][1:], ("2026-12-21","2027-01-11",1.18121)],
    "HDV": [*HDV[1:], ("2026-12-15","2026-12-18",.139343)],
    "VT": [("2026-03-20","2026-03-24",.3272), ("2026-06-18","2026-06-23",.5627),
           ("2026-09-18","2026-09-22",.4084), ("2026-12-18","2026-12-22",1.1642)],
    "SPYD": [("2026-03-23","2026-03-25",.44998), ("2026-06-22","2026-06-24",.54285),
             ("2026-09-21","2026-09-23",.51779), ("2026-12-21","2026-12-23",.65517)],
    "DRAM": [("2026-12-30","2026-12-31",.68624)],
    "FTNT": [],  # issuer FAQ through 2026 only
}


# Additional history for rolling comparisons ending before 2027-12-31.
# Each tuple is (ex-date, split-adjusted amount), 2025.
PRIOR = {
    "VYM": [("03-21",.85),("06-20",.8617),("09-19",.8417),("12-19",.9474)],
    "VTI": [("03-27",.9854),("06-30",.9132),("09-29",.9072),("12-22",.9508)],
    "VT": [("03-21",.3852),("06-20",.5947),("09-19",.4781),("12-19",1.1152)],
    "HDV": [("03-18",.159015),("06-16",.182618),("09-16",.189916),("12-16",.250576)],
    "SPYD": [("03-24",.4189),("06-23",.50004),("09-22",.48876),("12-22",.54934)],
    "QQQ": [("03-24",.71571),("06-23",.59111),("09-22",.69395),("12-22",.79408)],
}


def add_pair(item, symbol, events, cutoff):
    first = year_start(cutoff)
    prior = year_start(first - timedelta(days=1))
    if prior.year < 2026 and symbol not in PRIOR:
        return
    records = [(iso("2025-"+d), v) for d,v in PRIOR.get(symbol,())]
    records.extend((iso(e["ex_date"]), e["amount"]) for e in events)
    a = [v for d,v in records if prior <= d < first]
    b = [v for d,v in records if first <= d <= cutoff]
    if a and b:
        item["last_session"] = cutoff.isoformat()
        item["unit_pair"] = dict(end=cutoff.isoformat(),previous=round(sum(a),8),current=round(sum(b),8),
                                 previous_count=len(a),current_count=len(b))


def reviewed(s):
    data = US[s] if s in US else [(d.isoformat(), None, n) for d,n in REVIEWED[s].items() if n]
    return [dict(ex_date=d, amount=n, pay_date=p) for d,p,n in data]


def total(events, year):
    return float(sum(Decimal(str(e["amount"])) for e in events if e["ex_date"][:4] == str(year)))


def us_window(symbol, events, last):
    """Reject missing whole distribution months once closed. Do not invent events."""
    if events is None:
        return False
    seen = {iso(e["ex_date"]) for e in events}
    if len(seen) != len(events) or any(not d or not date(2027,1,1) <= d <= last for d in seen):
        return False
    if symbol == "FTNT":
        return bool(events) or last.year == 2026
    months = range(1,13) if symbol == "HDV" else (12,) if symbol == "DRAM" else (3,6,9,12)
    return all(any(d.year == y and d.month == m for d in seen)
               for y in range(2027,last.year+1) for m in months
               if (y,m) < (last.year,last.month) or (m == 12 and last.month == 12 and last.day == 31))


def fund_history(symbol, end, last, fetch):
    """Use one public request per fund; include every year since the reviewed base."""
    cache = {}
    def once(s):
        if s not in cache:
            cache[s] = fetch(s)
        return cache[s]
    result = []
    for year in range(2027,end.year+1):
        until = min(end,date(year,12,31))
        item = _instrument(symbol,date(year,1,1),until,once,min(last,until))
        result.extend(dict(e,pay_date=None) for e in item["events"])
    return result


def add_history(portfolio, feed, us_last, updates, jp_last, fetch=fetch_history):
    """Rebuild calendar and rolling totals from the same non-overlapping records."""
    end = iso(feed["as_of"])
    if end is None or end.year < 2027 or feed.get("is_sample") is not False or portfolio["date"] != feed["as_of"]:
        return
    start = year_start(end)
    fx = portfolio.get("fx") or {}
    rate, stamp = fx.get("rate"), iso(fx.get("curr_date"))
    valid_fx = fx.get("stale") is False and number(rate) and 0 < rate < 10000 and stamp and 0 <= (end-stamp).days <= 4
    years = dict(rate=rate if valid_fx else None, fx_date=stamp.isoformat() if valid_fx else None, rows=[])
    for kind in ("stocks","etf","fund"):
        fund = kind == "fund"
        currency = "JPY" if fund else "USD"
        for s,h in (portfolio.get(kind) or {}).items():
            if (s not in (RULES if fund else US) or h.get("stale") or h.get("missing")
                    or (not fund and (h.get("stale") is not False or ("curr_date" in h and iso(h["curr_date"]) != us_last)))
                    or h.get("corporate_action_review") or h.get("currency",currency) != currency
                    or (fund and h.get("fund_code",s) != s)):
                continue
            events = reviewed(s)
            totals = {str(y):v for y,v in enumerate(BASE.get(s,()),2023) if v is not None}
            totals["2026"] = total(events,2026)
            latest = None
            if fund:
                try:
                    latest = fund_history(s,end,jp_last or end,fetch)
                except (OSError, ValueError, HTTPException):
                    print(f"投信の決算を確認できません: {s}",file=sys.stderr)
            elif us_last:
                incoming = [] if us_last.year == 2026 else updates.get(s)
                if us_window(s,incoming,us_last):
                    latest = [dict(e,pay_date=None) for e in incoming]
            if latest is not None:
                events.extend(latest)
                # Do not mark a still-open year or an empty US feed as verified zero.
                for year in range(2027,end.year+1):
                    value = total(events,year)
                    if value > 0 or (fund and year < end.year):
                        totals[str(year)] = value
                window = [e for e in events if start <= iso(e["ex_date"]) <= end]
                if window or fund or (s=="FTNT" and us_last.year == 2026):
                    feed["instruments"][s] = dict(
                        verified=True, split_review=False, currency=currency, unit_size=10000 if fund else 1,
                        period_start=start.isoformat(), period_end=end.isoformat(),
                        source=SOURCE.format(s) if fund else "Reviewed 2026 history; Yahoo Finance from 2027",
                        events=window,zero_confirmed=not window)
                    if not fund:
                        add_pair(feed["instruments"][s],s,events,us_last)
            years["rows"].append(dict(symbol=s,totals=totals,events=events))
    feed["years"] = years


def check_years(data, held, end):
    """Small closed schema, shared by export and deployment. No text from providers."""
    def require(value):
        if not value:
            raise ValueError("invalid calendar dividends")
    require(isinstance(data,dict) and set(data)=={"rate","fx_date","rows"} and isinstance(data["rows"],list))
    stamp=iso(data["fx_date"])
    require((data["rate"] is None and data["fx_date"] is None) or
            (number(data["rate"]) and 0<data["rate"]<10000 and stamp and data["fx_date"]==stamp.isoformat()
             and 0<=(end-stamp).days<=4))
    seen=set()
    for r in data["rows"]:
        require(isinstance(r,dict) and set(r)=={"symbol","totals","events"})
        s=r["symbol"]
        require(s in held and s not in seen and (s in RULES or s in US))
        seen.add(s)
        events,totals=r["events"],r["totals"]
        require(isinstance(events,list) and isinstance(totals,dict))
        last=date(2025,12,31)
        for e in events:
            require(isinstance(e,dict) and set(e)=={"ex_date","amount","pay_date"})
            d,p=iso(e["ex_date"]),iso(e["pay_date"])
            require(d and d.isoformat()==e["ex_date"] and last<d<=end and number(e["amount"]) and 0<e["amount"]<=1e6)
            require(e["pay_date"] is None or (p and p.isoformat()==e["pay_date"] and p>=d))
            last=d
            require(str(d.year) in totals)
        require([e for e in events if e["ex_date"][:4]=="2026"]==reviewed(s))
        fixed={str(y):v for y,v in enumerate(BASE.get(s,()),2023) if v is not None}
        require("2026" in totals and {k:v for k,v in totals.items() if k<"2026"}==fixed)
        for y,n in totals.items():
            require(len(y)==4 and y.isascii() and y.isdigit() and 2023<=int(y)<=end.year and number(n) and n>=0)
            if int(y)>=2026:
                require(n==total(events,y))
