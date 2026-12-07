"""Strict ASSET LOG PRO adapter; no network, no mutation of legacy generator.
Feed is explicit reviewed issuer equity holdings, not a scraped page date.
Amounts are estimates, proxy allocations are disclosed, share classes remain distinct.
"""
from datetime import date
from src.portfolio_overlap import overlap_analysis
from math import isfinite
from urllib.parse import urlparse
from src.lookthrough.compute import Fund, Constituent, FundConstituents, look_through, normalize_ticker, POLICY_EXCLUDED

SOURCE_HOSTS={"VTI":"investor.vanguard.com","VYM":"investor.vanguard.com","VOO":"investor.vanguard.com","HDV":"www.ishares.com","QQQ":"www.invesco.com","SCHD":"www.schwabassetmanagement.com","FANGPLUS":"www.ice.com"}
PROXY={"89311199":"VOO","8931224C":"SCHD","29313233":"QQQ","89311265":"QQQ","04311181":"FANGPLUS"}
EXCLUDED={"DRAM","79314186"}
MINIMUM={"VTI":1000,"VYM":400,"VOO":400,"HDV":60,"QQQ":90,"SCHD":90,"FANGPLUS":10}
MAX_AGE_DAYS=35

def number(v):
    return type(v) in (int,float) and isfinite(v)

def day(v):
    if not isinstance(v,str):
        raise ValueError("date required")
    d=date.fromisoformat(v)
    if d.isoformat()!=v:
        raise ValueError("noncanonical date")
    return d

def text(v):
    return isinstance(v,str) and bool(v.strip()) and len(v)<=240

def issuer_record(key, record, asof):
    """The feed producer must independently confirm the issuer's actual date.
    This validator checks format and consistency, not authenticity of that claim.
    """
    if not isinstance(record,dict) or record.get("verified") is not True:
        raise ValueError("issuer record not reviewed")
    if record.get("instrument")!=key or record.get("date_kind")!="issuer_holdings":
        raise ValueError("wrong instrument or date provenance")
    uri=urlparse(record.get("source_url",""))
    if uri.scheme!="https" or uri.netloc!=SOURCE_HOSTS[key] or uri.username or uri.password:
        raise ValueError("issuer URL not allowed")
    dated=day(record.get("as_of"))
    if not 0<=(asof-dated).days<=MAX_AGE_DAYS:
        raise ValueError("holdings date too old or future")
    items=record.get("items")
    if not isinstance(items,list) or not MINIMUM[key]<=len(items)<=10000:
        raise ValueError("unexpected holdings count")
    seen=set(); result=[]; total_weight=0.0
    for r in items:
        if not isinstance(r,dict) or not text(r.get("ticker")):
            raise ValueError("invalid ticker")
        ticker=normalize_ticker(r["ticker"]); weight=r.get("weight_pct")
        if not ticker or ticker in seen or not number(weight) or not 0<weight<=100:
            raise ValueError("duplicate ticker or invalid weight")
        if any(ch not in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789." for ch in ticker):
            raise ValueError("noncanonical ticker")
        seen.add(ticker)
        total_weight+=weight
        asset_class=r.get("asset_class")
        if asset_class!="Equity":
            continue
        name=r.get("name"); sector=r.get("sector")
        if isinstance(sector,str) and sector.strip().lower() in ("cash","cash and/or derivatives","currency","fixed income"):
            raise ValueError("conflicting equity classification")
        result.append(Constituent(ticker,weight,name if text(name) else None,sector if text(sector) else None))
    if total_weight>100+1e-8:
        raise ValueError("overallocated holdings")
    if len(result)<MINIMUM[key]:
        raise ValueError("too few verified equity constituents")
    if key=="FANGPLUS" and (len(result)!=10 or any(not 8<=r.weight_pct<=12 for r in result)):
        raise ValueError("FANG+ must have ten approximately equal components")
    return tuple(result),dated.isoformat(),uri.geturl()

def build_lookthrough(public, feed=None):
    if public.get("complete") is not True or public.get("status")!="ok":
        raise ValueError("healthy public snapshot required")
    asof=day(public.get("date"));total=public.get("total_jpy")
    if not number(total) or total<=0:
        raise ValueError("invalid total")
    if feed is not None and (not isinstance(feed,dict) or feed.get("is_sample") is not False or not isinstance(feed.get("instruments"),dict)):
        raise ValueError("non-production feed")
    records=(feed or {}).get("instruments",{})
    holdings=public.get("holdings")
    if not isinstance(holdings,list) or not holdings:
        raise ValueError("missing holdings")
    funds=[];cons={};seen=set();sources={};accepted={};price_dates={}
    for row in holdings:
        sym=row.get("symbol");cat=row.get("category");value=row.get("curr_jpy")
        if not text(sym) or sym in seen or cat not in ("stocks","etf","fund") or not number(value) or value<0 or row.get("stale") or row.get("missing"):
            raise ValueError("invalid holding")
        price_date=day(row.get("curr_date"))
        if not 0<=(asof-price_date).days<=4:
            raise ValueError("holding price date stale or future")
        price_dates[sym]=price_date.isoformat()
        seen.add(sym);name=row.get("name") if text(row.get("name")) else sym
        funds.append(Fund(sym,name,cat,value))
        if cat=="stocks":
            ticker=normalize_ticker(sym)
            if not ticker:
                raise ValueError("invalid direct stock")
            cons[sym]=FundConstituents(sym,(Constituent(ticker,100,name),),as_of=price_date.isoformat(),source="direct public holding")
            sources[sym]={"as_of":price_date.isoformat(),"kind":"direct","proxy":None,"source_url":None}
            continue
        if sym in EXCLUDED:
            cons[sym]=FundConstituents(sym,policy=POLICY_EXCLUDED,excluded_reason="現時点では分解対象外")
            continue
        key=PROXY.get(sym,sym)
        if key not in SOURCE_HOSTS:
            cons[sym]=FundConstituents(sym,error="未対応商品")
            continue
        try:
            cache_key=(key,price_date)
            if cache_key not in accepted:
                accepted[cache_key]=issuer_record(key,records.get(key),price_date)
            items,dated,uri=accepted[cache_key]
        except (ValueError,TypeError,AttributeError):
            cons[sym]=FundConstituents(sym,error="公表基準日・構成比の検証済みデータ未取得")
            continue
        proxy=key if key!=sym else None
        cons[sym]=FundConstituents(sym,items,as_of=dated,source=uri,proxy_of=proxy,proxy_reason="連動対象ETF・指数による概算" if proxy else None)
        sources[sym]={"as_of":dated,"kind":"proxy" if proxy else "issuer","proxy":proxy,"source_url":uri}
    if abs(sum(f.value_jpy for f in funds)-total)>1e-6:
        raise ValueError("holding total mismatch")
    result=look_through(funds,cons,total,tolerance_pct=1e-7)
    accounted=result.attributed_jpy+result.uncovered_jpy+result.unresolved_jpy+result.excluded_jpy
    if abs(accounted-total)>1e-5:
        raise ValueError("lookthrough total mismatch")
    coverage=result.coverage_pct
    effective=result.effective_coverage_pct()
    mixed_dates=len(set(price_dates.values()))!=1
    show=not mixed_dates and not result.missing_required and effective>=90
    positions=[]
    if show:
        for p in result.positions[:30]:
            positions.append({"ticker":p.ticker,"name":p.name,"amount_jpy":round(p.amount_jpy,2),"pct_of_total":round(p.pct_of_total,6),
                "via":[{"symbol":v.fund_id,"amount_jpy":round(v.amount_jpy,2),"weight_pct":v.weight_pct} for v in p.via]})
    sectors={}
    if not mixed_dates:
        for p in result.positions:
            label=p.sector or "セクター未確認"
            sectors[label]=sectors.get(label,0)+p.amount_jpy
    return {"schema_version":1,"is_sample":False,"date":asof.isoformat(),"total_jpy":total,"status":"ready" if show and effective>=95 else "warning" if show else "unavailable",
        "covered_jpy":round(result.attributed_jpy,2),"uncovered_jpy":round(result.uncovered_jpy,2),"unresolved_jpy":round(result.unresolved_jpy,2),"excluded_jpy":round(result.excluded_jpy,2),
        "coverage_pct":round(coverage,6),"effective_coverage_pct":round(effective,6),"mixed_price_dates":mixed_dates,"holdings":[{"symbol":f.id,"value_jpy":f.value_jpy,"price_date":price_dates[f.id]} for f in funds],
        "unresolved":[{"symbol":u.fund_id,"value_jpy":u.value_jpy,"reason":u.reason} for u in result.unresolved],"excluded":[{"symbol":e.fund_id,"value_jpy":e.value_jpy,"reason":e.reason} for e in result.excluded],
        "sources":sources,"positions":positions,"overlap":overlap_analysis(result,cons) if show else None,"sectors":[{"name":k,"amount_jpy":round(v,2)} for k,v in sorted(sectors.items(),key=lambda x:-x[1])],
        "note":"商品評価額×公表組入比率の概算。直接保有を含む。別株式クラスは別銘柄。代用ETF・指数を含む場合あり。"}
