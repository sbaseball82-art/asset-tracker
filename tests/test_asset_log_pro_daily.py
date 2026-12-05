import copy
import unittest
from datetime import datetime, timezone
from scripts.build_asset_log_pro import export_portfolio
from scripts.validate_asset_log_pro_daily import validate

NOW=datetime(2026,12,5,4,tzinfo=timezone.utc)
def fixture():
    return export_portfolio({"date":"2026-12-05","updated_at":"2026-12-05T12:00:00+09:00","total_jpy":100,"complete":True,"status":"ok",
        "stocks":{"TEST":{"name":"Test","curr_jpy":100,"curr_date":"2026-12-04","stale":False,"missing":False}},
        "history":[{"date":"2026-12-05","total_jpy":100,"complete":True,"stale":False}]})

class DailyGateTest(unittest.TestCase):
    def test_valid_partial_or_unavailable_dividends(self):
        d=fixture()
        self.assertEqual(validate(d,NOW)["holdings"],1)
        self.assertEqual(validate(d,NOW,d)["dividend_covered"],0)
    def test_stale_incomplete_nonreconciling_and_future(self):
        for patch in [{"updated_at":"2026-12-01T12:00:00+09:00"},{"updated_at":"2026-12-06T12:00:00+09:00"},{"complete":False},{"total_jpy":101.1},{"status":"degraded"}]:
            with self.subTest(patch=patch),self.assertRaises(ValueError):
                validate({**fixture(),**patch},NOW)
    def test_reject_nested_extra_keys_and_duplicates(self):
        for change in [lambda d:d["holdings"][0].update(private="sentinel"),
                       lambda d:d["holdings"].append(copy.deepcopy(d["holdings"][0])),
                       lambda d:d["history"].append(copy.deepcopy(d["history"][0])),
                       lambda d:d["dividends"].update(annual_jpy=0),
                       lambda d:d["holdings"][0].update(stale=True)]:
            d=fixture();change(d)
            with self.assertRaises(ValueError):validate(d,NOW)
    def test_no_rollback_or_conflicting_same_timestamp(self):
        d=fixture();old=copy.deepcopy(d);old["updated_at"]="2026-12-05T12:30:00+09:00"
        with self.assertRaises(ValueError):validate(d,NOW,old)
        old=copy.deepcopy(d);old["history"]=[]
        with self.assertRaises(ValueError):validate(d,NOW,old)
