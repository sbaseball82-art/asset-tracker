"""One-time owner-approved Dec 11 dividend correction. No network or clock edits."""
from __future__ import annotations
import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0,str(ROOT))
from scripts.build_asset_log_pro import export_portfolio
from scripts.validate_asset_log_pro_daily import require, validate
from src.official_dividends import REVIEWED_AS_OF, merge_verified_snapshot
from src.reviewed_holdings_feed import load_reviewed_feed

SOURCE_BLOB = "29a837834ae94f61444c41d0719138f57d627e13"
OLD_PUBLIC_BLOB = "dbe4a2102c75eedd4017df7788863602ee6da1aa"
REVIEW_DATE = REVIEWED_AS_OF.isoformat()
EXPECTED_SYMBOLS = {"FTNT","VYM","VTI","HDV","QQQ","29313233","89311199","04311181","8931224C","79314186","89311265"}

def git_blob_id(raw):
    return hashlib.sha1(b"blob "+str(len(raw)).encode("ascii")+b"\0"+raw).hexdigest()

def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",",":"))

def correct(old, source, now, holdings_feed=None):
    # Do not modify a different price snapshot or a newer published day.
    require(old.get("date")==source.get("date")==REVIEW_DATE, "wrong correction date")
    validate(old, now, holdings_feed=holdings_feed)
    feed = merge_verified_snapshot({"schema_version":1,"is_sample":False,"as_of":REVIEW_DATE,"instruments":{}})
    exported = export_portfolio(source, feed)
    require(canonical({k:v for k,v in old.items() if k not in ("dividends","lookthrough")}) ==
            canonical({k:v for k,v in exported.items() if k!="dividends"}), "source/public mismatch")
    div = exported["dividends"]
    require(div["as_of"]==REVIEW_DATE and div["status"]=="partial" and div["annual_jpy"] is None
            and {r["symbol"] for r in div["rows"]}==EXPECTED_SYMBOLS
            and {r["symbol"] for r in div["excluded"]}=={"DRAM"}, "reviewed dividend coverage mismatch")
    candidate = {**old,"dividends":div}
    require(canonical({k:v for k,v in candidate.items() if k!="dividends"})==
            canonical({k:v for k,v in old.items() if k!="dividends"}), "non-dividend changes forbidden")
    validate(candidate, now, holdings_feed=holdings_feed)
    # The ordinary previous-snapshot gate is NOT changed. The caller additionally
    # pins the exact original and source Git blobs for this one correction.
    return candidate

def migrate(old_raw, source_raw, now, holdings_feed=None):
    old = json.loads(old_raw)
    if old.get("date","") > REVIEW_DATE:
        return old  # Never roll back a newer published snapshot.
    require(git_blob_id(source_raw)==SOURCE_BLOB, "unapproved source blob")
    source = json.loads(source_raw)
    candidate = correct(old, source, now, holdings_feed)
    if canonical(candidate)==canonical(old):
        return old
    require(git_blob_id(old_raw)==OLD_PUBLIC_BLOB, "unapproved previous public blob")
    require(candidate["dividends"]["covered_annual_jpy"]==472717
            and candidate["dividends"]["covered_count"]==11, "reviewed amount mismatch")
    return candidate

def main():
    p=argparse.ArgumentParser()
    p.add_argument("snapshot",type=Path)
    p.add_argument("--source",type=Path,required=True)
    p.add_argument("--reviewed-holdings",type=Path,required=True)
    a=p.parse_args()
    raw=a.snapshot.read_bytes()
    result=migrate(raw,a.source.read_bytes(),datetime.now(timezone.utc),load_reviewed_feed(a.reviewed_holdings))
    if canonical(result)!=canonical(json.loads(raw)):
        a.snapshot.write_text(json.dumps(result,ensure_ascii=False,allow_nan=False),encoding="utf-8")
        print("Reviewed dividend correction validated; only dividends changed.")
    else:
        print("No dividend correction required.")

if __name__=="__main__":
    main()
