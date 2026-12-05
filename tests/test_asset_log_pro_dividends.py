import copy
import unittest
from src.portfolio_dividends import analyze_dividends, year_start
from datetime import date

def inputs():
    p={"date":"2026-12-05","complete":True,"status":"ok","total_jpy":200000,
       "fx":{"rate":150,"curr_date":"2026-12-04","stale":False},
       "etf":{"ABC":{"curr_jpy":150000,"shares":10}},
       "fund":{"F":{"curr_jpy":50000,"units":20000}}}
    item={"verified":True,"split_review":False,"period_start":"2025-12-06","period_end":"2026-12-05","source":"synthetic test"}
    f={"schema_version":1,"is_sample":False,"as_of":"2026-12-05","instruments":{
       "ABC":{**item,"currency":"USD","unit_size":1,"events":[{"ex_date":"2026-06-01","amount":2}]},
       "F":{**item,"currency":"JPY","unit_size":10000,"events":[{"ex_date":"2026-07-01","amount":100}]}}}
    return p,f

class DividendTest(unittest.TestCase):
    def test_complete(self):
        p,f=inputs(); a=analyze_dividends(p,f)
        self.assertEqual(a["annual_jpy"],3200)
        self.assertEqual(a["coverage_pct"],100)
        self.assertEqual(a["rows"][0]["yield_pct"],2)
    def test_missing_fund_not_zero(self):
        p,f=inputs(); del f["instruments"]["F"];a=analyze_dividends(p,f)
        self.assertEqual(a["status"],"partial")
        self.assertEqual(a["covered_annual_jpy"],3000)
        self.assertIsNone(a["annual_jpy"])
        self.assertEqual(a["coverage_pct"],75)
    def test_unknown_and_confirmed_zero(self):
        p,f=inputs();f["instruments"]["ABC"]["events"]=[]
        self.assertEqual(analyze_dividends(p,f)["covered_count"],1)
        f["instruments"]["ABC"]["zero_confirmed"]=True
        self.assertEqual(analyze_dividends(p,f)["annual_jpy"],200)
    def test_bad_source_event_split_currency_and_units(self):
        for patch in [{"verified":False},{"split_review":True},{"currency":"JPY"},{"unit_size":10000},
                      {"events":[{"ex_date":"2024-01-01","amount":1}]},
                      {"events":[{"ex_date":"2026-06-01","amount":1}]*2},
                      {"events":[{"ex_date":"2026-06-01","amount":-1}]},{"source":""}]:
            p,f=inputs();f["instruments"]["ABC"].update(patch)
            self.assertEqual(analyze_dividends(p,f)["covered_count"],1)
    def test_missing_stale_sample_and_future(self):
        p,f=inputs()
        self.assertIsNone(analyze_dividends(p)["annual_jpy"])
        for patch in [{"is_sample":True},{"as_of":"2026-11-01"},{"as_of":"2026-12-06"}]:
            self.assertEqual(analyze_dividends(p,{**f,**patch})["status"],"unavailable")
        p["fx"]["stale"]=True
        self.assertEqual(analyze_dividends(p,f)["covered_annual_jpy"],200)
    def test_private_not_exported(self):
        p,f=inputs(); p["salary"]="PRIVATE_SENTINEL"; f["instruments"]["ABC"]["source"]="PRIVATE_SENTINEL"
        self.assertNotIn("PRIVATE_SENTINEL",str(analyze_dividends(p,f)))
    def test_leap_day(self):
        self.assertEqual(year_start(date(2024,2,29)),date(2023,3,1))
if __name__=="__main__":
    unittest.main()
