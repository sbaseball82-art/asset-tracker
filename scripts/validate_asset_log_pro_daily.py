"""Publication gate for complete, fresh public-only snapshots. No network."""
from __future__ import annotations
import argparse
import json
import math
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0,str(ROOT))
from src.portfolio_lookthrough import build_lookthrough
from src.reviewed_holdings_feed import load_reviewed_feed
from src.public_quantities import check_quantities, quantities

def require(ok, message):
    if not ok:
        raise ValueError(message)

def shape(obj, keys):
    require(isinstance(obj, dict) and set(obj)==set(keys.split()), "unexpected public schema keys")

def number(v):
    return type(v) in (int,float) and math.isfinite(v)

def nonnegative(v):
    return number(v) and v>=0

def stamp(v):
    require(isinstance(v,str),"invalid timestamp")
    t=datetime.fromisoformat(v.replace("Z","+00:00"))
    require(t.tzinfo is not None and t.utcoffset() is not None,"timezone required")
    return t

def day(v):
    require(isinstance(v,str),"invalid date")
    d=date.fromisoformat(v)
    require(d.isoformat()==v,"noncanonical date")
    return d

def leaf(obj, keys):
    shape(obj,keys)
    require(all(v is None or isinstance(v,(str,bool)) or number(v) for v in obj.values()),"unexpected nested public value")

def rows(obj, keys):
    require(isinstance(obj,list),"expected records")
    for row in obj:
        leaf(row,keys)

def reconcile(a,b,tolerance=1):
    require(number(a) and number(b) and abs(a-b)<=tolerance,"public totals do not reconcile")

def validate(d, now, previous=None, holdings_feed=None):
    shape(d,"schema_version attribution dividends date updated_at total_jpy complete status comparisons holdings history direct_usd_per_yen_jpy" + (" lookthrough" if isinstance(d,dict) and "lookthrough" in d else ""))
    require(type(d["schema_version"]) is int and d["schema_version"]==1 and d["complete"] is True and d["status"]=="ok","incomplete public snapshot")
    updated=stamp(d["updated_at"]); asof=day(d["date"])
    require(now.tzinfo is not None,"aware clock required")
    require(-timedelta(hours=1)<=now-updated<=timedelta(hours=48),"snapshot stale or future")
    jst=updated.astimezone(timezone(timedelta(hours=9))).date()
    require(0<=(jst-asof).days<=1,"record date inconsistent")
    total=d["total_jpy"];require(number(total) and total>0,"invalid total")
    require(isinstance(d["holdings"], list), "expected holdings")
    has_counts = any(isinstance(r, dict) and "quantity" in r for r in d["holdings"])
    rows(d["holdings"],"category symbol name curr_jpy change_pct curr_date stale missing" + (" quantity" if has_counts else ""))
    if has_counts:
        check_quantities(d["holdings"], quantities())
    elif previous is not None:
        require(not any("quantity" in r for r in previous.get("holdings", [])), "public quantities disappeared")
    held={}
    for r in d["holdings"]:
        key=r["symbol"]
        require(isinstance(key,str) and key and key not in held,"duplicate or invalid holding")
        require(r["category"] in ("stocks","etf","fund") and isinstance(r["name"],str) and r["name"].strip(),"invalid holding identity")
        require(nonnegative(r["curr_jpy"]) and r["stale"] is False and r["missing"] is False,"incomplete holding")
        require(0<=(asof-day(r["curr_date"])).days<=4,"holding date stale or future")
        held[key]=r
    require(bool(held),"missing holdings")
    reconcile(sum(r["curr_jpy"] for r in held.values()),total)
    shape(d["comparisons"],"day week month ytd")
    for c in d["comparisons"].values():
        if c is not None:
            leaf(c,"base_date base_jpy change_jpy change_pct gross_change_jpy cash_flow_jpy")
            require(day(c["base_date"])<asof and nonnegative(c["base_jpy"]),"invalid comparison base")
            reconcile(total-c["base_jpy"],c["gross_change_jpy"],0)
            reconcile(c["gross_change_jpy"]-c["cash_flow_jpy"],c["change_jpy"],0)
            if c["base_jpy"]:
                reconcile(c["change_pct"],c["change_jpy"]/c["base_jpy"]*100,0.005000001)
            else:
                require(c["change_pct"] is None,"zero comparison base")
    rows(d["history"],"date total_jpy complete stale")
    require(len(d["history"])<=400,"history limit exceeded")
    seen=set()
    for r in d["history"]:
        dt=day(r["date"]);require(dt<=asof and dt not in seen,"future or duplicate history")
        seen.add(dt)
    require(d["direct_usd_per_yen_jpy"] is None or nonnegative(d["direct_usd_per_yen_jpy"]),"invalid FX sensitivity")
    a=d["attribution"]
    shape(a,"snapshot status groups excluded covered_count holding_count coverage_pct")
    if a["snapshot"] is not None:
        leaf(a["snapshot"],"base_date date gross_change_jpy estimated_flow_jpy market_change_jpy")
    require(isinstance(a["groups"],list),"invalid attribution")
    nums="price_jpy fx_jpy nav_jpy rounding_jpy change_jpy covered_jpy"
    for g in a["groups"]:
        shape(g,"base_date date rows "+nums)
        rows(g["rows"],"category symbol base_date date "+nums)
        for r in [g,*g["rows"]]:
            reconcile(sum(r[k] for k in ("price_jpy","fx_jpy","nav_jpy","rounding_jpy")),r["change_jpy"],0)
        for key in nums.split():
            reconcile(sum(r[key] for r in g["rows"]),g[key])
    rows(a["excluded"],"symbol reason")
    require(a["status"] in ("complete","partial","unavailable") and type(a["covered_count"]) is int and type(a["holding_count"]) is int and a["holding_count"]==len(held) and 0<=a["covered_count"]<=len(held),"invalid attribution coverage")
    require(a["coverage_pct"] is None or (nonnegative(a["coverage_pct"]) and a["coverage_pct"]<=100),"invalid attribution percentage")
    div=d["dividends"]
    if isinstance(div,dict) and "years" in div:
        from src.distribution_history import check_years
        check_years(div["years"],held,day(div["as_of"]))
    shape(div,"status as_of period_start covered_count holding_count coverage_pct covered_annual_jpy annual_jpy rows excluded monthly calendar" + (" unit_comparison" if isinstance(div,dict) and "unit_comparison" in div else "") + (" years" if isinstance(div,dict) and "years" in div else ""))
    rows(div["rows"],"symbol category currency annual_jpy event_count latest_ex_date yield_pct")
    rows(div["excluded"],"symbol reason")
    rows(div["monthly"],"month covered_jpy")
    rows(div["calendar"],"symbol ex_date pay_date status")
    require(div["holding_count"]==len(held) and div["covered_count"]==len(div["rows"]),"invalid dividend count")
    require(div["status"] in ("complete","partial","unavailable"),"invalid dividend status")
    covered=set()
    for r in div["rows"]:
        sym=r["symbol"]
        require(sym in held and sym not in covered and nonnegative(r["annual_jpy"]),"invalid dividend row")
        covered.add(sym)
    if "unit_comparison" in div:
        from src.portfolio_dividends import year_start
        comparison=div["unit_comparison"]
        shape(comparison,"start end rows")
        require(0<=(day(div["as_of"])-day(comparison["end"])).days<=4 and
                day(comparison["start"])==year_start(day(comparison["end"])),"incorrect growth period")
        rows(comparison["rows"],"symbol previous current previous_count current_count")
        seen=set()
        for item in comparison["rows"]:
            sym=item["symbol"]
            require(sym in covered and sym not in seen and held[sym]["category"] in ("stocks","etf")
                    and all(type(item[k]) is int and 0<item[k]<=366 for k in ("previous_count","current_count"))
                    and all(number(item[k]) and item[k]>0 for k in ("previous","current")),
                    "invalid distribution comparison")
            seen.add(sym)
        require(bool(seen),"empty growth series")
    require(div["coverage_pct"] is None or (nonnegative(div["coverage_pct"]) and div["coverage_pct"]<=100),"invalid dividend percentage")
    if covered:
        require(div["status"]==("complete" if len(covered)==len(held) else "partial"),"inconsistent dividend status")
        require(0<=(asof-day(div["as_of"])).days<=4 and day(div["period_start"])<=day(div["as_of"]),"invalid dividend period")
        reconcile(sum(r["annual_jpy"] for r in div["rows"]),div["covered_annual_jpy"],0)
        require(all(nonnegative(r["covered_jpy"]) for r in div["monthly"]),"invalid monthly dividend")
        month=day(div["period_start"]).replace(day=1)
        expected=[]
        while month<=day(div["as_of"]):
            expected.append(month.strftime("%Y-%m"))
            month=(month.replace(day=28)+timedelta(days=4)).replace(day=1)
        require([r["month"] for r in div["monthly"]]==expected,"invalid dividend month sequence")
        reconcile(sum(r["covered_jpy"] for r in div["monthly"]),div["covered_annual_jpy"],0)
        reconcile(sum(held[s]["curr_jpy"] for s in covered)/total*100,div["coverage_pct"],0.011)
        if div["status"]=="complete":
            reconcile(div["annual_jpy"],div["covered_annual_jpy"],0)
        else:
            require(div["annual_jpy"] is None,"partial dividends presented as complete")
    else:
        require(div["status"]=="unavailable" and div["annual_jpy"] is None and div["covered_annual_jpy"] is None,"unavailable dividends presented as zero")
    # Recompute from the same pinned, independently reviewed issuer input.
    # With no approved feed, all unresolved exposure remains unresolved.
    if "lookthrough" in d:
        try:
            expected=build_lookthrough(d,holdings_feed)
        except (ValueError,TypeError,ArithmeticError):
            expected=None
        require(json.dumps(d["lookthrough"],sort_keys=True,allow_nan=False)==json.dumps(expected,sort_keys=True,allow_nan=False),
                "unverified lookthrough or unexpected nested public value")
    warnings=[]
    if previous is not None:
        require(updated>=stamp(previous["updated_at"]) and asof>=day(previous["date"]),"older snapshot refused")
        # One-way schema migration: no previously published value may change.
        # The new lookthrough field has already been independently recomputed above.
        migration=("lookthrough" not in previous and "lookthrough" in d
                   and d["lookthrough"] is not None
                   and json.dumps({k:v for k,v in d.items() if k!="lookthrough"},sort_keys=True,allow_nan=False)
                       ==json.dumps(previous,sort_keys=True,allow_nan=False))
        require(updated!=stamp(previous["updated_at"]) or d==previous or migration,
                "conflicting snapshot at identical timestamp")
        old=previous.get("dividends",{}).get("covered_count")
        if type(old) is int and len(covered)<old:
            warnings.append("dividend coverage decreased; new partial data, no carry-forward")
    return {"date":d["date"],"holdings":len(held),"dividend_covered":len(covered),"warnings":warnings}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("candidate",type=Path)
    p.add_argument("--previous",type=Path)
    p.add_argument("--reviewed-holdings",type=Path)
    a=p.parse_args()
    candidate=json.loads(a.candidate.read_text(encoding="utf-8"))
    previous=json.loads(a.previous.read_text(encoding="utf-8")) if a.previous else None
    try:
        result=validate(candidate,datetime.now(timezone.utc),previous,load_reviewed_feed(a.reviewed_holdings))
    except (ValueError,TypeError,KeyError,OverflowError):
        raise SystemExit("Public snapshot failed validation; no publication.")
    print(json.dumps(result,ensure_ascii=False))

if __name__=="__main__":
    main()
