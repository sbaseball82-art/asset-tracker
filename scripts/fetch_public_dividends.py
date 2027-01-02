"""Optional free public-data collector. Writes a fresh explicit output path only.

Yahoo Finance via yfinance (existing dependency). US-listed products.
No empty series is treated as confirmed zero; a split or incomplete price
window causes exclusion. Japanese funds use separate verified distribution
history; NAV changes and internal reinvestment are not cash distributions.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import sys
from datetime import timedelta, datetime, timezone
from zoneinfo import ZoneInfo
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from src.portfolio_dividends import iso, year_start, number
from src.portfolio_analysis import USD_LISTED_PRODUCTS
from src.official_dividends import merge_verified_snapshot
from src.fund_distributions import add_fund_distributions
from src.distribution_history import add_history, US


def checked_events(dates, closes, dividends, splits, expected, *, allow_empty=False):
    """Reject missing/extra/duplicate sessions, invalid values and splits."""
    if not expected or dates != expected or not (len(dates)==len(closes)==len(dividends)==len(splits)):
        return None
    events=[]
    for dt, close, div, split in zip(dates, closes, dividends, splits):
        if not all(number(v) for v in (close,div,split)) or close<=0 or div<0 or split!=0:
            return None
        if div>0:
            events.append({"ex_date":dt.isoformat(),"amount":div})
    return events if events or allow_empty else None


def completed_sessions(schedule, stamp):
    if stamp.tzinfo is None:
        raise ValueError("timezone required")
    return [idx.date() for idx,row in schedule.iterrows() if row["market_close"].to_pydatetime()<=stamp]


def unit_pair(events, end):
    """Use the last closed NY session, not the later Japanese report date."""
    start=year_start(end)
    previous_start=year_start(start-timedelta(days=1))
    if not events or any(not previous_start<=iso(e["ex_date"])<=end for e in events):
        return None
    a=[e["amount"] for e in events if iso(e["ex_date"])<start]
    b=[e["amount"] for e in events if iso(e["ex_date"])>=start]
    if not a or not b:
        return None
    return dict(end=end.isoformat(),previous=sum(a),current=sum(b),
                previous_count=len(a),current_count=len(b))


def unit_history(ticker, sessions, current, start):
    """Optional independent two-year series with exact session coverage."""
    if not sessions:
        return None
    frame = ticker.history(start=sessions[0].isoformat(),
                           end=(sessions[-1]+timedelta(days=1)).isoformat(),
                           auto_adjust=False, actions=True, raise_errors=True)
    dates = [i.tz_convert(ZoneInfo("America/New_York")).date() for i in frame.index]
    events = checked_events(dates, *([float(v) for v in frame[k]]
                            for k in ("Close","Dividends","Stock Splits")), sessions)
    if not events or [e for e in events if iso(e["ex_date"])>=start]!=current:
        return None
    return unit_pair(events, sessions[-1])


def extend_history(portfolio, feed, calendar, mcal, yf, stamp, end, last):
    """Query only the unreviewed portion, including every New York session."""
    sessions = []
    if last.year >= 2027:
        sessions=completed_sessions(calendar.schedule(start_date="2027-01-01", end_date=last.isoformat()),stamp)
    updates={}
    for s in US:
        row=(portfolio.get("etf") or {}).get(s) or (portfolio.get("stocks") or {}).get(s)
        if not row or not sessions or sessions[-1]!=last or iso(row.get("curr_date"))!=last:
            continue
        try:
            frame=yf.Ticker(s).history(start=sessions[0].isoformat(),
                end=(last+timedelta(days=1)).isoformat(),auto_adjust=False,actions=True,raise_errors=True)
            dates=[i.tz_convert(ZoneInfo("America/New_York")).date() for i in frame.index]
            values=[[float(v) for v in frame[key]] for key in ("Close","Dividends","Stock Splits")]
            checked=checked_events(dates,*values,sessions,allow_empty=True)
            if checked is not None:
                updates[s]=[dict(ex_date=e['ex_date'],amount=round(e['amount'],8)) for e in checked]
        except Exception:
            print(f"米国配当を確認できません: {s}",file=sys.stderr)
    jp=mcal.get_calendar("JPX").valid_days(start_date=end-timedelta(days=10),end_date=end)
    if not len(jp):
        raise ValueError("JPX calendar unavailable")
    add_history(portfolio,feed,last,updates,jp[-1].date())


def collect(portfolio):
    import yfinance as yf
    import pandas_market_calendars as mcal
    end=iso(portfolio.get("date"))
    if end is None or portfolio.get("complete") is not True or portfolio.get("status")!="ok":
        raise ValueError("verified portfolio date required")
    start=year_start(end)
    result={"schema_version":1,"is_sample":False,"as_of":end.isoformat(),"instruments":{}}
    stamp=datetime.fromisoformat(portfolio["updated_at"].replace("Z","+00:00"))
    expected=completed_sessions(mcal.get_calendar("NYSE").schedule(start_date=start.isoformat(),end_date=end.isoformat()),stamp)
    if not expected:
        raise ValueError("market calendar unavailable")
    if end.year >= 2027:
        extend_history(portfolio,result,mcal.get_calendar("NYSE"),mcal,yf,stamp,end,expected[-1])
        return report_coverage(portfolio,result)
    previous_end=year_start(expected[-1])-timedelta(days=1)
    try:
        previous=completed_sessions(mcal.get_calendar("NYSE").schedule(
            start_date=year_start(previous_end).isoformat(), end_date=expected[-1].isoformat()),stamp)
    except Exception:
        previous=[]
    for kind in ("stocks","etf"):
        for symbol,row in (portfolio.get(kind) or {}).items():
            if symbol not in USD_LISTED_PRODUCTS or row.get("currency","USD")!="USD":
                continue
            try:
                if row.get("stale") is not False or row.get("missing") or row.get("corporate_action_review") or iso(row.get("curr_date"))!=expected[-1]:
                    continue
                ticker=yf.Ticker(symbol)
                frame=ticker.history(start=start.isoformat(),
                    end=(expected[-1]+timedelta(days=1)).isoformat(),auto_adjust=False,actions=True,raise_errors=True)
                if frame.empty or not {"Close","Dividends","Stock Splits"}<=set(frame.columns):
                    continue
                if frame.index.tz is None:
                    continue
                dates=[i.tz_convert(ZoneInfo("America/New_York")).date() for i in frame.index]
                events=checked_events(dates,[float(x) for x in frame["Close"]],
                    [float(x) for x in frame["Dividends"]],[float(x) for x in frame["Stock Splits"]],expected)
                if events is None:
                    continue
                result["instruments"][symbol]={"verified":True,"split_review":False,"currency":"USD",
                    "unit_size":1,"period_start":start.isoformat(),"period_end":end.isoformat(),
                    "source":"Yahoo Finance via yfinance historical dividends","events":events,
                    "last_session":expected[-1].isoformat(),"session_count":len(expected),"calendar":"NYSE"}
                try:
                    prior=unit_history(ticker,previous,events,start)
                    if prior is not None:
                        result["instruments"][symbol]["unit_pair"]=prior
                except Exception:
                    print(f"前年同期は未確認: {symbol}",file=sys.stderr)
            except Exception:
                # No zero fallback and no raw response/credential logs.
                print(f"未取得: {symbol}",file=sys.stderr)
    result=merge_verified_snapshot(result)
    try:
        add_fund_distributions(portfolio, result, calendar=mcal.get_calendar("JPX"))
    except Exception:
        print("投信の分配金取得処理を確認してください", file=sys.stderr)
    return report_coverage(portfolio,result)


def report_coverage(portfolio,result):
    missing=sorted({symbol for kind in ("stocks","etf","fund")
                    for symbol in (portfolio.get(kind) or {})}-set(result["instruments"]))
    if missing:
        print("配当・分配金未確認（ゼロではない）: "+", ".join(missing),file=sys.stderr)
    return result


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--portfolio",type=Path,default=ROOT/"portfolio.json")
    p.add_argument("--out",type=Path,required=True)
    args=p.parse_args()
    if args.out.exists():
        raise FileExistsError("use a fresh output path")
    feed=collect(json.loads(args.portfolio.read_text(encoding="utf-8")))
    with args.out.open("x",encoding="utf-8") as f:
        json.dump(feed,f,ensure_ascii=False,allow_nan=False,indent=2)
    print(f"取得確認: {len(feed['instruments'])}商品（未取得をゼロとみなさない）")

if __name__=="__main__":
    main()
