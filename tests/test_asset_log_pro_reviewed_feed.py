import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from src.reviewed_holdings_feed import load_reviewed_feed
def feed():
    return {"is_sample":False,"instruments":{"QQQ":{"verified":True,"instrument":"QQQ","date_kind":"issuer_holdings","source_url":"https://www.invesco.com/example","as_of":"2026-12-04","items":[{"ticker":"T"+str(i),"weight_pct":1,"asset_class":"Equity"} for i in range(100)]}}}

class ReviewedFeedTest(unittest.TestCase):
    def test_permission_and_digest(self):
        r=feed()["instruments"]["QQQ"]
        canonical=json.dumps(r,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()
        entry={"record":r,"review":{"permission_evidence":"synthetic test only","approved_for_public_derived_output":True,"reviewed_on":"2026-12-05"},"sha256":hashlib.sha256(canonical).hexdigest()}
        manifest={"schema_version":1,"instruments":{"QQQ":entry}}
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"feed.json"
            p.write_text(json.dumps(manifest),encoding="utf-8")
            self.assertEqual(load_reviewed_feed(p),feed())
            for mutate in (lambda x:x["review"].update(approved_for_public_derived_output=False),lambda x:x["record"]["items"][0].update(weight_pct=2),lambda x:x["review"].update(private="sentinel")):
                bad=copy.deepcopy(manifest)
                mutate(bad["instruments"]["QQQ"])
                p.write_text(json.dumps(bad),encoding="utf-8")
                with self.assertRaises(ValueError):load_reviewed_feed(p)
            p.write_text('{"schema_version":1,"instruments":{}}',encoding="utf-8")
            self.assertEqual(load_reviewed_feed(p),{"is_sample":False,"instruments":{}})

    def test_reviewed_feed_build_publication_and_rollback(self):
        from datetime import datetime, timezone
        from scripts.build_asset_log_pro import build
        from scripts.validate_asset_log_pro_daily import validate
        now=datetime(2026,12,5,4,tzinfo=timezone.utc)
        source={"date":"2026-12-05","updated_at":"2026-12-05T12:00:00+09:00",
                "total_jpy":100,"complete":True,"status":"ok","private":"PRIVATE_SENTINEL",
                "etf":{"QQQ":{"name":"QQQ","curr_jpy":100,"curr_date":"2026-12-04",
                              "stale":False,"missing":False,"private":"PRIVATE_SENTINEL"}}}
        def manifest(record):
            canonical=json.dumps(record,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()
            return {"schema_version":1,"instruments":{"QQQ":{
                "record":record,"review":{"permission_evidence":"REVIEW_SENTINEL synthetic test only",
                "approved_for_public_derived_output":True,"reviewed_on":"2026-12-05"},
                "sha256":hashlib.sha256(canonical).hexdigest()}}}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            src=root/"source.json";src.write_text(json.dumps(source),encoding="utf-8")
            p=root/"reviewed.json";r=feed()["instruments"]["QQQ"]
            p.write_text(json.dumps(manifest(r)),encoding="utf-8")
            approved=load_reviewed_feed(p)
            def payload(out, **kwargs):
                build(src,root/out,**kwargs)
                return json.loads((root/out/"data"/"portfolio.json").read_text(encoding="utf-8"))
            old=payload("old")
            candidate=payload("new",reviewed_holdings=p)
            self.assertEqual(candidate["lookthrough"]["status"],"ready")
            self.assertEqual(candidate["lookthrough"]["coverage_pct"],100)
            self.assertEqual(len(candidate["lookthrough"]["overlap"]["company_top30"]),30)
            self.assertNotIn("PRIVATE_SENTINEL",json.dumps(candidate))
            self.assertNotIn("REVIEW_SENTINEL",json.dumps(candidate))
            self.assertNotIn("permission_evidence",json.dumps(candidate))
            validate(candidate,now,holdings_feed=approved)
            validate(candidate,now,candidate,approved)
            with self.assertRaises(ValueError):validate(candidate,now,holdings_feed=None)
            with self.assertRaises(ValueError):validate(candidate,now,old,approved)
            changed=copy.deepcopy(r);changed["items"][0]["weight_pct"]=0.5
            p.write_text(json.dumps(manifest(changed)),encoding="utf-8")
            with self.assertRaises(ValueError):validate(candidate,now,holdings_feed=load_reviewed_feed(p))
            invalid=manifest(r);invalid["instruments"]["QQQ"]["review"]["approved_for_public_derived_output"]=False
            p.write_text(json.dumps(invalid),encoding="utf-8")
            with self.assertRaises(ValueError):build(src,root/"invalid",reviewed_holdings=p)
            self.assertFalse((root/"invalid").exists())

    def test_duplicate_json_keys_and_nonfinite_constants_are_rejected(self):
        record=feed()["instruments"]["QQQ"]
        digest=hashlib.sha256(json.dumps(record,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()).hexdigest()
        manifest={"schema_version":1,"instruments":{"QQQ":{"record":record,
            "review":{"permission_evidence":"synthetic test only","approved_for_public_derived_output":True,"reviewed_on":"2026-12-05"},
            "sha256":digest}}}
        valid=json.dumps(manifest)
        cases=(
            '{"schema_version":0,"schema_version":1,"instruments":{}}',
            valid.replace('"approved_for_public_derived_output": true','"approved_for_public_derived_output": false, "approved_for_public_derived_output": true',1),
            valid.replace('"weight_pct": 1','"weight_pct": 99, "weight_pct": 1',1),
            valid.replace('"weight_pct": 1','"weight_pct": NaN, "weight_pct": 1',1),
            valid.replace('"weight_pct": 1','"weight_pct": Infinity',1),
            valid.replace('"weight_pct": 1','"weight_pct": -Infinity',1),
        )
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"feed.json"
            p.write_text(valid,encoding="utf-8")
            self.assertEqual(load_reviewed_feed(p),feed())
            for raw in cases:
                with self.subTest(raw=raw[:100]):
                    self.assertNotEqual(raw,valid)
                    p.write_text(raw,encoding="utf-8")
                    with self.assertRaises(ValueError):
                        load_reviewed_feed(p)
