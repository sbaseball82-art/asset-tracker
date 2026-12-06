"""Public-only overlap analytics; never infer company identity from names."""
from collections import defaultdict
from itertools import combinations

# Only explicitly reviewed share-class relationships; all other tickers remain separate.
CLASS_GROUPS={"GOOG":"GOOGL","GOOGL":"GOOGL","BRK.A":"BRK.B","BRK.B":"BRK.B"}
SECTORS={"information technology":"情報技術","technology":"情報技術",
"communication services":"通信サービス","consumer discretionary":"一般消費財",
"consumer staples":"生活必需品","financials":"金融","financial services":"金融",
"health care":"ヘルスケア","healthcare":"ヘルスケア","industrials":"資本財",
"energy":"エネルギー","materials":"素材","utilities":"公益事業","real estate":"不動産"}
UNKNOWN="セクター未確認"

def overlap_analysis(result, constituents):
    total=result.total_jpy
    groups=defaultdict(list)
    classifications=defaultdict(set)
    for fc in constituents.values():
        if not fc.ok or fc.is_excluded:continue
        for c in fc.items:
            if c.sector:
                classifications[c.ticker].add(SECTORS.get(c.sector.strip().lower(),UNKNOWN))
    for p in result.positions:
        if p.amount_jpy>0:groups[CLASS_GROUPS.get(p.ticker,p.ticker)].append(p)
    companies=[];raw_amounts={};sectors=defaultdict(lambda:{"amount":0.0,"overlap":0.0})
    pairs=defaultdict(lambda:{"amount":0.0,"count":0})
    for key,positions in groups.items():
        via=defaultdict(float);labels=set()
        for p in positions:
            labels.update(classifications[p.ticker])
            for v in p.via:
                if v.amount_jpy>0:via[v.fund_id]+=v.amount_jpy
        amount=sum(via.values());multi=len(via)>=2
        raw_amounts[key]=amount
        sector=next(iter(labels)) if len(labels)==1 else UNKNOWN
        sectors[sector]["amount"]+=amount
        if multi:sectors[sector]["overlap"]+=amount
        for a,b in combinations(sorted(via),2):
            pairs[(a,b)]["amount"]+=min(via[a],via[b]);pairs[(a,b)]["count"]+=1
        companies.append({"company_key":key,"tickers":sorted(p.ticker for p in positions),
            "sector":sector,"amount_jpy":round(amount,2),"pct_of_total":round(amount/total*100,6),
            "route_count":len(via),"via":[{"symbol":s,"amount_jpy":round(v,2)} for s,v in sorted(via.items(),key=lambda x:(-x[1],x[0]))]})
    companies.sort(key=lambda r:(-raw_amounts[r["company_key"]],r["company_key"]))
    multi=[r for r in companies if r["route_count"]>=2]
    return {"company_top30":companies[:30],"overlap_top30":multi[:30],
        "overlap_company_count":len(multi),"overlap_amount_jpy":round(sum(raw_amounts[r["company_key"]] for r in multi),2),
        "sector_overlap":[{"name":k,"amount_jpy":round(v["amount"],2),"pct_of_total":round(v["amount"]/total*100,6),"overlap_jpy":round(v["overlap"],2)} for k,v in sorted(sectors.items(),key=lambda x:(-x[1]["amount"],x[0]))],
        "product_pairs":[{"symbols":[a,b],"shared_company_count":v["count"],"matched_amount_jpy":round(v["amount"],2)} for (a,b),v in sorted(pairs.items(),key=lambda x:(-x[1]["amount"],x[0]))],
        "note":"企業統合は明示した株式クラスのみ。重複額は複数経路の企業への全投資額。商品ペアの一致額は企業ごとの小さい側の金額の合計で、ペア間の合算不可。"}
