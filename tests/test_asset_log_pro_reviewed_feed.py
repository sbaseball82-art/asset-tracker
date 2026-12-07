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
