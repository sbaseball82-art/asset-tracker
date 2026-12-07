"""One-way migration of an already published, fresh public snapshot. No network."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from validate_asset_log_pro_daily import validate, build_lookthrough

def migrate(old, now):
    validate(old, now)
    if "lookthrough" in old:
        return old
    result={**old,"lookthrough":build_lookthrough(old)}
    validate(result,now,old)
    return result

def main():
    p=argparse.ArgumentParser()
    p.add_argument("snapshot",type=Path)
    a=p.parse_args()
    old=json.loads(a.snapshot.read_text(encoding="utf-8"))
    result=migrate(old,datetime.now(timezone.utc))
    if result != old:
        a.snapshot.write_text(json.dumps(result,ensure_ascii=False,allow_nan=False),encoding="utf-8")
    print("Public lookthrough migration validated.")

if __name__=="__main__":
    main()
