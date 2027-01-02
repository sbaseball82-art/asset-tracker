"""Trailing-year cash distribution estimate, not received income or a forecast.

Public market data only. Missing or stale coverage is not a zero payout.
"""
from __future__ import annotations
from datetime import date, timedelta
import math
from decimal import Decimal


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def iso(value):
    try:
        return date.fromisoformat(value) if isinstance(value, str) else None
    except ValueError:
        return None


def year_start(end):
    try:
        return end.replace(year=end.year-1) + timedelta(days=1)
    except ValueError:  # Feb 29
        return end.replace(year=end.year-1, day=28) + timedelta(days=1)


def analyze_dividends(portfolio, feed=None):
    result = {"status":"unavailable", "as_of": None, "period_start":None,
              "covered_count":0, "holding_count":0, "coverage_pct":None,
              "covered_annual_jpy":None, "annual_jpy":None, "rows":[], "excluded":[], "monthly":[], "calendar":[]}
    holdings = [(kind, symbol, row) for kind in ("stocks","etf","fund")
                for symbol, row in (portfolio.get(kind) or {}).items()]
    result["holding_count"] = len(holdings)
    as_of = iso(portfolio.get("date"))
    total = portfolio.get("total_jpy")
    if (portfolio.get("complete") is not True or portfolio.get("status") != "ok" or not as_of
            or not number(total) or total <= 0 or not holdings
            or not all(number(r.get("curr_jpy")) and r["curr_jpy"]>=0 for _,_,r in holdings)
            or abs(sum(r["curr_jpy"] for _,_,r in holdings)-total)>1):
        return result
    end = iso((feed or {}).get("as_of"))
    if not feed:
        result["excluded"]=[{"symbol":symbol,"reason":"配当・分配金データ未取得"} for _,symbol,_ in holdings]
        return result
    if ((feed or {}).get("schema_version") != 1 or (feed or {}).get("is_sample") is not False
            or end is None or not 0 <= (as_of-end).days <= 4):
        return result
    start = year_start(end)
    result.update(as_of=end.isoformat(), period_start=start.isoformat())
    items=(feed or {}).get("instruments") or {}
    if not isinstance(items,dict):
        return result
    if "years" in feed:
        from src.distribution_history import check_years
        check_years(feed["years"], {symbol for _,symbol,_ in holdings}, end)
        result["years"] = feed["years"]
    fx = portfolio.get("fx") or {}
    fx_date = iso(fx.get("curr_date"))
    fx_ok=(fx.get("stale") is False and number(fx.get("rate")) and fx["rate"]>0
           and fx_date is not None and 0 <= (as_of-fx_date).days <= 4)
    comparisons=[]
    covered_value=0
    monthly={}
    month=start.replace(day=1)
    while month<=end:
        monthly[month.strftime("%Y-%m")]=0
        month=(month.replace(day=28)+timedelta(days=4)).replace(day=1)
    for kind,symbol,h in holdings:
        item=items.get(symbol)
        reason=None
        expected_currency="JPY" if kind=="fund" else "USD"
        quantity=h.get("units" if kind=="fund" else "shares")
        divisor=10000 if kind=="fund" else 1
        if not isinstance(item,dict):
            reason="配当・分配金データ未取得"
        elif h.get("stale") or h.get("missing") or h.get("corporate_action_review"):
            reason="価格・企業行動要確認"
        elif (item.get("verified") is not True or item.get("split_review") is not False
              or item.get("currency") != expected_currency or item.get("unit_size") != divisor
              or not isinstance(item.get("source"),str) or not item["source"].strip()
              or iso(item.get("period_start")) != start or iso(item.get("period_end")) != end):
            reason="配当履歴の期間・単位・出所・企業行動要確認"
        elif (kind!="fund" and h.get("currency","USD")!="USD") or not number(quantity) or quantity<0:
            reason="数量または通貨要確認"
        elif expected_currency=="USD" and not fx_ok:
            reason="為替未確認"
        else:
            events=item.get("events")
            if not isinstance(events,list) or (not events and item.get("zero_confirmed") is not True):
                reason="配当ゼロまたは取得漏れ未確認"
            else:
                seen=set()
                amounts=[]
                for event in events:
                    event=event if isinstance(event,dict) else {}
                    dt=iso(event.get("ex_date"))
                    amount=event.get("amount")
                    if dt is None or not start<=dt<=end or dt in seen or not number(amount) or amount<=0:
                        reason="配当日・金額・重複要確認"
                        break
                    seen.add(dt)
                    pay=iso(event.get("pay_date"))
                    if event.get("pay_date") is not None and (pay is None or pay<dt):
                        reason="支払日要確認"
                        break
                    amounts.append((dt,amount,pay))
                if reason is None:
                    factor=Decimal(str(quantity))/divisor*Decimal(str(fx["rate"] if expected_currency=="USD" else 1))
                    annual=sum(Decimal(str(v)) for _,v,_ in amounts)*factor
                    if not number(float(annual)):
                        reason="計算値不正"
                    else:
                        result["rows"].append({"symbol":symbol,"category":kind,"currency":expected_currency,
                            "annual_jpy":round(annual),"event_count":len(amounts),
                            "latest_ex_date":max(seen).isoformat() if seen else None,
                            "yield_pct":round(float(annual)/h["curr_jpy"]*100,2) if h["curr_jpy"]>0 else None})
                        pair=item.get("unit_pair")
                        if (expected_currency=="USD" and isinstance(pair,dict) and amounts
                                and item.get("source") in ("Yahoo Finance via yfinance historical dividends","Reviewed 2026 history; Yahoo Finance from 2027")
                                and all(number(pair.get(k)) and pair[k]>0 for k in ("previous","current"))
                                and all(type(pair.get(k)) is int and 0<pair[k]<=366 for k in ("previous_count","current_count"))
                                and item.get("last_session")==pair.get("end")
                                and iso(pair.get("end")) and 0<=(end-iso(pair["end"])).days<=4):
                            comparisons.append({"symbol":symbol,**{k:pair[k] for k in
                                ("previous","current","previous_count","current_count","end")}})
                        cumulative=Decimal(0)
                        previous=0
                        for dt,value,pay in sorted(amounts):
                            cumulative+=Decimal(str(value))
                            rounded=round(cumulative*factor)
                            monthly[dt.strftime("%Y-%m")]+=rounded-previous
                            previous=rounded
                            result["calendar"].append({"symbol":symbol,"ex_date":dt.isoformat(),"pay_date":pay.isoformat() if pay else None,"status":"historical"})
                        # Keep annual and month buckets reconciled even at floating-point ties.
                        if amounts:
                            monthly[max(seen).strftime("%Y-%m")]+=round(annual)-previous
                        covered_value+=h["curr_jpy"]
        if reason:
            result["excluded"].append({"symbol":symbol,"reason":reason})
    if comparisons and len({r["end"] for r in comparisons})==1:
        cutoff=iso(comparisons[0]["end"])
        for r in comparisons:
            del r["end"]
        result["unit_comparison"]={"start":year_start(cutoff).isoformat(),"end":cutoff.isoformat(),"rows":comparisons}
    # Only accept known issuer schedule entries; never invent a payment date.
    held={symbol for _,symbol,_ in holdings}
    for event in (feed or {}).get("schedule",[]):
        if not isinstance(event,dict) or event.get("symbol") not in held or event.get("status")!="scheduled":
            continue
        ex,pay=iso(event.get("ex_date")),iso(event.get("pay_date"))
        if ex is None or ex<=as_of or (ex-as_of).days>366 or (event.get("pay_date") is not None and (pay is None or pay<ex)):
            continue
        result["calendar"].append({"symbol":event["symbol"],"ex_date":ex.isoformat(),"pay_date":pay.isoformat() if pay else None,"status":"scheduled"})
    result["calendar"].sort(key=lambda r:(r["status"]!="scheduled",r["ex_date"],r["symbol"]))
    result["covered_count"]=len(result["rows"])
    result["coverage_pct"]=round(covered_value/total*100,2)
    if result["rows"]:
        result["rows"].sort(key=lambda r:(-r["annual_jpy"],r["symbol"]))
        result["covered_annual_jpy"]=sum(r["annual_jpy"] for r in result["rows"])
        result["monthly"]=[{"month":m,"covered_jpy":v} for m,v in monthly.items()]
        result["status"]="complete" if len(result["rows"])==len(holdings) else "partial"
        if result["status"]=="complete":
            result["annual_jpy"]=result["covered_annual_jpy"]
    return result
