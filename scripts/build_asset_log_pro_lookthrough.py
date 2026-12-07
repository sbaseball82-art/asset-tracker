"""Build a separate read-only report; never publish automatically."""
import argparse
import json
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from src.portfolio_lookthrough import build_lookthrough

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--portfolio",type=Path,required=True)
    p.add_argument("--feed",type=Path)
    p.add_argument("--out",type=Path,required=True)
    a=p.parse_args()
    public=json.loads(a.portfolio.read_text(encoding="utf-8"))
    feed=json.loads(a.feed.read_text(encoding="utf-8")) if a.feed else None
    result=build_lookthrough(public,feed)
    with a.out.open("x",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,allow_nan=False,indent=2)
    print(json.dumps({k:result[k] for k in ("date","status","coverage_pct","effective_coverage_pct")},ensure_ascii=False))
if __name__=="__main__":
    main()
