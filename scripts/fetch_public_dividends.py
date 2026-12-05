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
from datetime import timedelta
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from src.portfolio_dividends import iso, year_start, number
from src.portfolio_analysis import USD_LISTED_PRODUCTS


def collect(portfolio):
    import yfinance as yf
    end=iso(portfolio.get("date"))
    if end is None or portfolio.get("complete") is not True or portfolio.get("status")!="ok":
        raise ValueError("verified portfolio date required")
    start=year_start(end)
    result={"schema_version":1,"is_sample":False,"as_of":end.isoformat(),"instruments":{}}
    for kind in ("stocks","etf"):
        for symbol,row in (portfolio.get(kind) or {}).items():
            if symbol not in USD_LISTED_PRODUCTS or row.get("currency","USD")!="USD":
                continue
            try:
                frame=yf.Ticker(symbol).history(start=(start-timedelta(days=10)).isoformat(),
                    end=(end+timedelta(days=1)).isoformat(),auto_adjust=False,actions=True,raise_errors=True)
                if frame.empty or not {"Close","Dividends","Stock Splits"}<=set(frame.columns):
                    continue
                dates=[i.date() for i in frame.index]
                if min(dates)>start or max(dates)<(end-timedelta(days=4)) or max(dates)>end:
                    continue
                if any(float(x)!=0 for x in frame["Stock Splits"]) or frame["Close"].isna().any() or frame["Dividends"].isna().any():
                    continue
                events=[]
                for dt,v in zip(dates,frame["Dividends"]):
                    value=float(v)
                    if not number(value) or value<0:
                        raise ValueError("invalid dividend")
                    if start<=dt<=end and value>0:
                        events.append({"ex_date":dt.isoformat(),"amount":value})
                if not events or len({e["ex_date"] for e in events})!=len(events):
                    continue
                result["instruments"][symbol]={"verified":True,"split_review":False,"currency":"USD",
                    "unit_size":1,"period_start":start.isoformat(),"period_end":end.isoformat(),
                    "source":"Yahoo Finance via yfinance historical dividends","events":events}
            except Exception:
                # No zero fallback and no raw response/credential logs.
                print(f"未取得: {symbol}",file=sys.stderr)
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
