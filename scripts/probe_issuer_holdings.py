"""Read-only source diagnostics, no portfolio or raw constituent publication.
Issuer content stays in memory. A successful probe is NOT production approval.
"""
from __future__ import annotations
import argparse
import csv
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
import io
import json
from pathlib import Path
import re
import sys
from urllib.request import Request, HTTPRedirectHandler, build_opener
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from src.portfolio_lookthrough import MAX_AGE_DAYS, MINIMUM, day

HDV_URL="https://www.blackrock.com/us/financial-professionals/products/239563/ishares-core-high-dividend-etf/latest-holdings.csv"
# Candidate endpoints from the existing fund map; no assumption of availability or schema.
SOURCES={
    "HDV":HDV_URL,
    "VTI":"https://investor.vanguard.com/vmf/api/VTI/portfolio-holding/stock",
    "VYM":"https://investor.vanguard.com/vmf/api/VYM/portfolio-holding/stock",
    "VOO":"https://investor.vanguard.com/vmf/api/VOO/portfolio-holding/stock",
    "QQQ":"https://www.invesco.com/us/financial-products/etfs/holdings/main/holdings/0?audienceType=Investor&action=download&ticker=QQQ",
    "SCHD":"https://www.schwabassetmanagement.com/products/schd",
    "FANGPLUS":"https://www.ice.com/api/productguide/info/nyse-fang-plus/constituents",
}

class ProbeError(ValueError):
    """Only fixed internal reason codes may leave this process."""
    def __init__(self,code):
        self.code=code
        super().__init__(code)

def failure(exc):
    if isinstance(exc,ProbeError):
        return exc.code
    if isinstance(exc,HTTPError):return "HTTP_FAILURE"
    if isinstance(exc,(URLError,TimeoutError)):return "NETWORK_FAILURE"
    if isinstance(exc,UnicodeError):return "DECODE_FAILURE"
    if isinstance(exc,InvalidOperation):return "WEIGHT_INVALID"
    if isinstance(exc,(ValueError,csv.Error)):return "PARSE_FAILURE"
    return "UNEXPECTED_FAILURE"

class SameOrigin(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        old,new=urlparse(req.full_url),urlparse(newurl)
        if new.scheme!="https" or new.netloc!=old.netloc or new.username or new.password:
            raise ProbeError("REDIRECT_REFUSED")
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def retrieve(url):
    req=Request(url,headers={"User-Agent":"Mozilla/5.0 ASSET-LOG-PRO source diagnostic"})
    with build_opener(SameOrigin()).open(req,timeout=15) as response:
        raw=response.read(12_000_001)
        if len(raw)>12_000_000:raise ProbeError("RESPONSE_TOO_LARGE")
        return raw.decode("utf-8-sig",errors="strict"),response.headers.get_content_type()

def inspect_hdv(raw,price_date):
    rows=list(csv.reader(io.StringIO(raw)))
    if not rows or rows[0]!=["iShares Core High Dividend ETF"]:
        raise ProbeError("FUND_ID_MISMATCH")
    dated=[r[1] for r in rows[:12] if len(r)==2 and r[0]=="Fund Holdings as of"]
    if len(dated)!=1:raise ProbeError("DATE_MISSING")
    try:dt=datetime.strptime(dated[0],"%b %d, %Y").date()
    except ValueError:raise ProbeError("DATE_INVALID") from None
    if not 0<=(price_date-dt).days<=MAX_AGE_DAYS:raise ProbeError("DATE_OUTSIDE_WINDOW")
    required={"Ticker","Name","Sector","Asset Class","Weight (%)","Market Value","Location","Currency"}
    headers=[i for i,r in enumerate(rows[:20]) if required.issubset(r)]
    if len(headers)!=1:raise ProbeError("HEADER_INVALID")
    idx=headers[0];header=rows[idx]
    if len(header)!=len(set(header)):raise ProbeError("HEADER_DUPLICATE")
    seen=set();equities=0;zero_equity=0;non_equities=0;equity_weight=Decimal(0);total_weight=Decimal(0)
    for row in rows[idx+1:]:
        if not row or all(not x.strip() for x in row):continue
        # Stop at the issuer's explicit notice, not at an arbitrary malformed row.
        if len(row)==1 and row[0].startswith("The content contained herein is owned or licensed by BlackRock"):
            break
        if len(row)!=len(header):raise ProbeError("ROW_INVALID")
        record=dict(zip(header,row))
        ticker=record["Ticker"].strip().upper()
        if not ticker or ticker in seen:raise ProbeError("TICKER_INVALID")
        seen.add(ticker)
        w=Decimal(record["Weight (%)"].strip().replace(",",""))
        if not w.is_finite() or not 0<=w<=100:raise ProbeError("WEIGHT_INVALID")
        total_weight+=w
        if record["Asset Class"]=="Equity":
            if record["Sector"].strip().lower() in ("cash","cash and/or derivatives","currency","fixed income"):
                raise ProbeError("CLASSIFICATION_CONFLICT")
            if not re.fullmatch(r"[A-Z0-9.\-/ ]+",ticker):raise ProbeError("EQUITY_ID_INVALID")
            equities+=1;equity_weight+=w
            zero_equity+=int(w==0)
        else:non_equities+=1
    if equities<MINIMUM["HDV"] or equity_weight<=0:raise ProbeError("EQUITY_COUNT_LOW")
    # Rounded issuer weights may exceed 100%. Report but never normalize or approve.
    return {"status":"parsed_review_required","issuer_holdings_as_of":dt.isoformat(),
        "valuation_price_date":price_date.isoformat(),"equity_count":equities,"zero_weight_equity_count":zero_equity,
        "non_equity_count":non_equities,"equity_weight_pct":str(equity_weight),"all_weight_pct":str(total_weight),
        "strict_weight_gate":total_weight<=100,"production_eligible":False}

def describe_shape(raw,content_type):
    """No raw values, names, weights, snippets or identifiers in the CI artifact."""
    try:
        data=json.loads(raw)
        if isinstance(data,dict):
            return {"format":"json_object","root_keys":sorted(str(k) for k in data if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,60}",str(k)))[:40]}
        if isinstance(data,list):return {"format":"json_array","row_count":len(data)}
    except (ValueError,TypeError):pass
    if "html" in content_type or raw.lstrip().startswith("<"):
        return {"format":"html"}
    rows=list(csv.reader(io.StringIO(raw)))
    return {"format":"text_or_csv","line_count":len(rows)}

def main():
    p=argparse.ArgumentParser();p.add_argument("--price-date",required=True,type=day);p.add_argument("--out",required=True,type=Path);p.add_argument("--permitted-source",action="append",choices=sorted(SOURCES),default=[],help="Only for sources whose automated access/use permission has been independently confirmed.");a=p.parse_args()
    result={"kind":"holdings_source_probe_not_production","retrieved_at":datetime.now(timezone.utc).isoformat(),"sources":{}}
    for symbol,url in SOURCES.items():
        if symbol not in a.permitted_source:
            result["sources"][symbol]={"source_url":url,"status":"permission_review_required","production_eligible":False}
            continue
        try:
            raw,content_type=retrieve(url)
            info=inspect_hdv(raw,a.price_date) if symbol=="HDV" else {"status":"response_review_required",**describe_shape(raw,content_type),"production_eligible":False}
        except Exception as exc:
            info={"status":"unavailable","reason_code":failure(exc),"production_eligible":False}
        result["sources"][symbol]={"source_url":url,**info}
    with a.out.open("x",encoding="utf-8") as f:json.dump(result,f,ensure_ascii=False,indent=2)
    print(json.dumps(result,ensure_ascii=False))
if __name__=="__main__":main()
