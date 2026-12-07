import copy
import json
from pathlib import Path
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
    def test_real_source_contract(self):
        source=json.loads((Path(__file__).resolve().parents[1]/"portfolio.json").read_text(encoding="utf-8"))
        if source.get("complete") is not True or source.get("status")!="ok":
            self.skipTest("checked-in snapshot not healthy")
        d=export_portfolio(source)
        self.assertEqual(validate(d,datetime.fromisoformat(d["updated_at"]))["holdings"],len(d["holdings"]))
    def test_legacy_flags_only_normalized_when_absent_and_healthy(self):
        s={"date":"2026-12-05","updated_at":"2026-12-05T12:00:00+09:00","total_jpy":100,"complete":True,"status":"ok","fund":{"F":{"name":"Fund","curr_jpy":100,"curr_date":"2026-12-04"}}}
        self.assertEqual(validate(export_portfolio(s),NOW)["holdings"],1)
        s["fund"]["F"]["stale"]=None
        with self.assertRaises(ValueError):validate(export_portfolio(s),NOW)
    def test_comparison_reconciliation(self):
        d=fixture()
        d["comparisons"]["week"]={"base_date":"2026-11-28","base_jpy":80,"gross_change_jpy":20,"cash_flow_jpy":5,"change_jpy":15,"change_pct":18.75}
        validate(d,NOW)
        for key in ("change_jpy","gross_change_jpy","change_pct"):
            bad=copy.deepcopy(d);bad["comparisons"]["week"][key]+=1
            with self.assertRaises(ValueError):validate(bad,NOW)
    def test_attribution_identity(self):
        d=fixture()
        r={"category":"stocks","symbol":"TEST","base_date":"2026-12-03","date":"2026-12-04","price_jpy":5,"fx_jpy":2,"nav_jpy":0,"rounding_jpy":0,"change_jpy":7,"covered_jpy":100}
        g={k:v for k,v in r.items() if k not in ("category","symbol")};g["rows"]=[r]
        d["attribution"].update(groups=[g],excluded=[],status="complete",covered_count=1,coverage_pct=100)
        validate(d,NOW)
        r["price_jpy"]+=1;g["price_jpy"]+=1
        with self.assertRaises(ValueError):validate(d,NOW)
    def test_dividend_month_sequence(self):
        d=fixture();div=d["dividends"]
        div.update(status="complete",as_of="2026-12-05",period_start="2025-12-06",covered_count=1,coverage_pct=100,covered_annual_jpy=10,annual_jpy=10,excluded=[],
                   rows=[{"symbol":"TEST","category":"stocks","currency":"USD","annual_jpy":10,"event_count":1,"latest_ex_date":"2026-12-04","yield_pct":10}],
                   monthly=[{"month":"2025-12","covered_jpy":0}]+[{"month":f"2026-{m:02d}","covered_jpy":10 if m==12 else 0} for m in range(1,13)])
        validate(d,NOW)
        for month in ("2099-99","2026-11","2025-11"):
            bad=copy.deepcopy(d);bad["dividends"]["monthly"][-1]["month"]=month
            with self.assertRaises(ValueError):validate(bad,NOW)
    def test_build_to_daily_validator(self):
        import tempfile
        from scripts.build_asset_log_pro import build
        with tempfile.TemporaryDirectory() as tmp:
            source=Path(tmp)/"source.json"
            source.write_text(json.dumps({"date":"2026-12-05","updated_at":"2026-12-05T12:00:00+09:00",
                "total_jpy":100,"complete":True,"status":"ok",
                "stocks":{"TEST":{"name":"Test","curr_jpy":100,"curr_date":"2026-12-04","stale":False,"missing":False}}}),encoding="utf-8")
            out=build(source,Path(tmp)/"output")
            payload=json.loads((out/"data"/"portfolio.json").read_text(encoding="utf-8"))
            self.assertIn("lookthrough",payload)
            self.assertEqual(validate(payload,NOW)["holdings"],1)
    def test_lookthrough_recomputed_and_rejects_private_or_invented_data(self):
        from src.portfolio_lookthrough import build_lookthrough
        d=fixture()
        d["lookthrough"]=build_lookthrough(d)
        validate(d,NOW)
        for mutate in (lambda x:x.update(private="sentinel"),
                       lambda x:x.update(covered_jpy=99),
                       lambda x:x["positions"][0].update(amount_jpy=99),
                       lambda x:x["sources"]["TEST"].update(private="sentinel")):
            bad=copy.deepcopy(d)
            mutate(bad["lookthrough"])
            with self.assertRaises(ValueError):validate(bad,NOW)
        d["lookthrough"]=None
        with self.assertRaises(ValueError):validate(d,NOW)
    def test_same_timestamp_only_allows_verified_one_way_migration(self):
        from src.portfolio_lookthrough import build_lookthrough
        old=fixture()
        d={**old,"lookthrough":build_lookthrough(old)}
        validate(d,NOW,old)
        validate(d,NOW,d)
        for change in (lambda x:x["history"].clear(),
                       lambda x:x["lookthrough"].update(covered_jpy=99),
                       lambda x:x.update(lookthrough=None)):
            bad=copy.deepcopy(d);change(bad)
            with self.assertRaises(ValueError):validate(bad,NOW,old)
        with self.assertRaises(ValueError):validate(old,NOW,d)
    def test_no_rollback_or_conflicting_same_timestamp(self):
        d=fixture();old=copy.deepcopy(d);old["updated_at"]="2026-12-05T12:30:00+09:00"
        with self.assertRaises(ValueError):validate(d,NOW,old)
        old=copy.deepcopy(d);old["history"]=[]
        with self.assertRaises(ValueError):validate(d,NOW,old)
