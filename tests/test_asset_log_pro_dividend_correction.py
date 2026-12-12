import copy
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from scripts import correct_asset_log_pro_dec11_dividends as correction
from scripts.build_asset_log_pro import export_portfolio
from scripts.validate_asset_log_pro_daily import validate

NOW=datetime(2026,12,12,1,tzinfo=timezone.utc)

def fixture():
    date="2026-12-11"
    base={"name":"Synthetic","curr_jpy":100000,"curr_date":date,"stale":False,"missing":False}
    source={"date":date,"updated_at":"2026-12-11T20:00:00+09:00","complete":True,"status":"ok",
            "total_jpy":1200000,"fx":{"rate":150,"curr_date":date,"stale":False},
            "stocks":{"FTNT":{**base,"shares":10}},
            "etf":{s:{**base,"shares":10} for s in ("VYM","VTI","HDV","QQQ","DRAM")},
            "fund":{s:{**base,"units":10000} for s in ("29313233","89311199","04311181","8931224C","79314186","89311265")}}
    return source,export_portfolio(source)

class CorrectionTest(unittest.TestCase):
    def test_only_dividends_and_ordinary_gate_unchanged(self):
        source,old=fixture()
        new=correction.correct(old,source,NOW)
        self.assertEqual(new["dividends"]["covered_count"],11)
        self.assertEqual(new["dividends"]["status"],"partial")
        self.assertIsNone(new["dividends"]["annual_jpy"])
        self.assertEqual({k:v for k,v in new.items() if k!="dividends"},{k:v for k,v in old.items() if k!="dividends"})
        self.assertEqual(correction.correct(new,source,NOW),new)
        with self.assertRaises(ValueError): validate(new,NOW,old)

    def test_refuse_wrong_source_or_changed_public_data(self):
        source,old=fixture()
        for key,value in (("date","2026-12-10"),("updated_at","2026-12-11T19:00:00+09:00"),("total_jpy",1)):
            bad={**source,key:value}
            with self.assertRaises(ValueError): correction.correct(old,bad,NOW)
        bad=copy.deepcopy(old);bad["holdings"][0]["name"]="changed"
        with self.assertRaises(ValueError): correction.correct(bad,source,NOW)
        with self.assertRaises(ValueError): correction.correct(old,source,datetime(2026,12,15,tzinfo=timezone.utc))

    def test_exact_blob_guard_and_newer_public_skip(self):
        source,old=fixture()
        src=json.dumps(source).encode();raw=json.dumps(old).encode()
        with self.assertRaises(ValueError): correction.migrate(raw,src,NOW)
        with patch.object(correction,"SOURCE_BLOB",correction.git_blob_id(src)):
            with self.assertRaises(ValueError): correction.migrate(raw,src,NOW)
        newer={**old,"date":"2026-12-12"}
        self.assertEqual(correction.migrate(json.dumps(newer).encode(),src,NOW),newer)

    def test_reviewed_real_source_if_still_present(self):
        raw=(Path(__file__).resolve().parents[1]/"portfolio.json").read_bytes()
        if correction.git_blob_id(raw)!=correction.SOURCE_BLOB:
            self.skipTest("dated real price snapshot superseded")
        source=json.loads(raw)
        new=correction.correct(export_portfolio(source),source,NOW)
        self.assertEqual(new["dividends"]["covered_annual_jpy"],472717)
        self.assertEqual(sum(m["covered_jpy"] for m in new["dividends"]["monthly"]),472717)
