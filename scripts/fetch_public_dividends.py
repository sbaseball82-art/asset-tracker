"""Optional free public-data collector. Writes a fresh explicit output path only.

Yahoo Finance via yfinance (existing dependency). US-listed products only.
No empty series is treated as confirmed zero; a split or incomplete price
window causes exclusion. Japanese funds need separately verified distribution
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


def checked_events(dates, closes, dividends, splits, expected):
    """Reject missing/extra/duplicate sessions, invalid values and splits."""
    if not expected or dates != expected or not (len(dates)==len(closes)==len(dividends)==len(splits)):
        return None
    events=[]
    for dt, close, div, split in zip(dates, closes, dividends, splits):
        if not all(number(v) for v in (close,div,split)) or close<=0 or div<0 or split!=0:
            return None
        if div>0:
            events.append({"ex_date":dt.isoformat(),"amount":div})
    return events or None


def completed_sessions(schedule, stamp):
    if stamp.tzinfo is None:
        raise ValueError("timezone required")
    return [idx.date() for idx,row in schedule.iterrows() if row["market_close"].to_pydatetime()<=stamp]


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
    for kind in ("stocks","etf"):
        for symbol,row in (portfolio.get(kind) or {}).items():
            if symbol not in USD_LISTED_PRODUCTS or row.get("currency","USD")!="USD":
                continue
            try:
                if row.get("stale") is not False or row.get("missing") or row.get("corporate_action_review") or iso(row.get("curr_date"))!=expected[-1]:
                    continue
                frame=yf.Ticker(symbol).history(start=start.isoformat(),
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
            except Exception:
                # No zero fallback and no raw response/credential logs.
                print(f"未取得: {symbol}",file=sys.stderr)
    result=merge_verified_snapshot(result)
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
