"""Read-only issuer probe. Not a production dividend feed.
Keep retrieval/parse failures separate from a confirmed zero distribution.
"""
from datetime import date, datetime, timezone
from html.parser import HTMLParser
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.request import Request, HTTPRedirectHandler, build_opener
from urllib.parse import urlparse
import argparse
import json
import re
import unicodedata
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from src.official_dividends import HDV_SOURCE,SBI_SOURCE,HDV,SBI
from src.portfolio_dividends import year_start

class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables=[];self.table=None;self.row=None;self.cell=None
        self.links=[];self.anchor=None
    def handle_starttag(self,tag,attrs):
        if tag=="table":self.table=[]
        elif tag=="tr" and self.table is not None:self.row=[]
        elif tag in ("td","th") and self.row is not None:self.cell=[]
        elif tag=="a":self.anchor=[]
    def handle_data(self,data):
        if self.cell is not None:self.cell.append(data)
        if self.anchor is not None:self.anchor.append(data)
    def handle_endtag(self,tag):
        if tag in ("td","th") and self.cell is not None:
            self.row.append(" ".join(" ".join(self.cell).split()));self.cell=None
        elif tag=="tr" and self.row is not None:
            self.table.append(self.row);self.row=None
        elif tag=="table" and self.table is not None:
            self.tables.append(self.table);self.table=None
        elif tag=="a" and self.anchor is not None:
            self.links.append(" ".join(" ".join(self.anchor).split()));self.anchor=None

def usd(s):
    s=re.sub(r"[\s$,]","",s)
    if not re.fullmatch(r"\d+(?:\.\d+)?",s):raise ValueError("invalid USD amount")
    return Decimal(s)

def usdate(s):
    return datetime.strptime(s,"%b %d, %Y").date()

def parse_hdv(html,asof):
    page=Page();page.feed(html)
    candidates=[]
    for table in page.tables:
        for i,h in enumerate(table):
            labels=[s.lower().strip() for s in h]
            if all(x in labels for x in ["ex-date","payable date","total distribution","income"]):
                candidates.append((labels,table[i+1:]))
    if len(candidates)!=1:raise ValueError("unique HDV distribution table not found")
    h,rows=candidates[0];events=[];seen=set()
    for r in rows:
        if len(r)!=len(h):raise ValueError("malformed distribution row")
        ex=usdate(r[h.index("ex-date")]);pay=usdate(r[h.index("payable date")])
        total=usd(r[h.index("total distribution")]);income=usd(r[h.index("income")])
        if ex in seen or pay<ex or total<income or total<=0:raise ValueError("invalid distribution")
        seen.add(ex);events.append((ex,pay,total,income))
    if not events or [r[0] for r in events]!=sorted(seen,reverse=True):
        raise ValueError("unexpected distribution order")
    start=year_start(asof)
    if not any(r[0]<start for r in events):
        raise ValueError("history does not reach start of trailing period")
    selected=[r for r in events if start<=r[0]<=asof]
    if not selected:raise ValueError("no verified distribution records")
    anchor={date.fromisoformat(ex):(date.fromisoformat(pay),Decimal(str(amount))) for ex,pay,amount in HDV}
    required={dt for dt in anchor if start<=dt<=asof}
    if not required or not required.issubset({r[0] for r in selected}):
        raise ValueError("missing reviewed HDV history")
    matches=0
    for ex,pay,total,income in selected:
        if ex in anchor:
            if (pay,total)!=anchor[ex]:raise ValueError("known split-adjusted distribution mismatch")
            matches+=1
    if matches==0:raise ValueError("no overlap with reviewed current-share-basis history")
    return [{"ex_date":ex.isoformat(),"pay_date":pay.isoformat(),"total":str(total),"income":str(income)} for ex,pay,total,income in reversed(selected)]

def parse_sbi(html,asof):
    page=Page();page.feed(html);bydate={}
    for raw in page.links:
        s=unicodedata.normalize("NFKC",raw)
        m=re.match(r"^\s*(\d{4})/(\d{1,2})/(\d{1,2})\s+",s)
        amount=re.search(r"第\s*(\d+)\s*回\s*分配金\s*([\d,]+)\s*円",s)
        if not m or not amount:continue
        dt=date(*(int(x) for x in m.groups()));seq=int(amount[1]);value=int(amount[2].replace(",",""))
        if dt in bydate and bydate[dt]!=(seq,value):raise ValueError("conflicting SBI notices")
        bydate[dt]=(seq,value)
    selected=[(dt,*v) for dt,v in sorted(bydate.items()) if year_start(asof)<=dt<=asof]
    if not selected:raise ValueError("SBI distribution notices unavailable")
    if [r[1] for r in selected]!=list(range(selected[0][1],selected[-1][1]+1)):
        raise ValueError("missing SBI notice sequence")
    # Issuer notices explicitly identify these as notices 3, 4, 5 and 6.
    anchor={date.fromisoformat(dt):(seq,value) for seq,(dt,value) in enumerate(SBI,3)}
    required={dt for dt in anchor if year_start(asof)<=dt<=asof}
    if not required or not required.issubset({r[0] for r in selected}):
        raise ValueError("missing reviewed SBI history")
    for dt,seq,value in selected:
        if dt in anchor and (seq,value)!=anchor[dt]:raise ValueError("SBI known distribution mismatch")
    return [{"decision_date":dt.isoformat(),"notice_number":seq,"amount_per_10000_units":value} for dt,seq,value in selected]

class SameOriginRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        src,dst=urlparse(req.full_url),urlparse(newurl)
        if dst.scheme!="https" or dst.netloc!=src.netloc or dst.username or dst.password:
            raise ValueError("issuer redirect changed origin")
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def retrieve(url):
    req=Request(url,headers={"User-Agent":"Mozilla/5.0 ASSET-LOG-PRO public data verification"})
    with build_opener(SameOriginRedirect()).open(req,timeout=20) as response:
        final=urlparse(response.geturl());expected=urlparse(url)
        if final.scheme!="https" or final.netloc!=expected.netloc:raise ValueError("issuer redirect changed origin")
        b=response.read(8_000_001)
        if len(b)>8_000_000:raise ValueError("response too large")
        return b.decode(response.headers.get_content_charset() or "utf-8",errors="strict")

def main():
    p=argparse.ArgumentParser();p.add_argument("--as-of",required=True,type=date.fromisoformat);p.add_argument("--out",required=True,type=Path);a=p.parse_args()
    result={"kind":"issuer_probe_not_production","as_of":a.as_of.isoformat(),"retrieved_at":datetime.now(timezone.utc).isoformat(),"instruments":{}}
    for symbol,url,parser in [("HDV",HDV_SOURCE,parse_hdv),("8931224C",SBI_SOURCE,parse_sbi)]:
        try:
            events=parser(retrieve(url),a.as_of)
            result["instruments"][symbol]={"status":"parsed_review_required","source":url,"events":events}
        except Exception as exc:
            result["instruments"][symbol]={"status":"unavailable","source":url,"error_type":type(exc).__name__}
    with a.out.open("x",encoding="utf-8") as f:json.dump(result,f,ensure_ascii=False,indent=2)
    print(json.dumps({s:r["status"] for s,r in result["instruments"].items()},ensure_ascii=False))
if __name__=="__main__":main()
