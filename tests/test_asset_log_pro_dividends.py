import copy
import unittest
from src.portfolio_dividends import analyze_dividends, year_start
from datetime import date
from scripts.fetch_public_dividends import checked_events, completed_sessions
from src.official_dividends import merge_verified_snapshot
from datetime import datetime, timezone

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
        self.assertEqual(sum(m["covered_jpy"] for m in a["monthly"]),3200)
        self.assertEqual(next(m["covered_jpy"] for m in a["monthly"] if m["month"]=="2026-06"),3000)
        self.assertEqual(a["rows"][0]["latest_ex_date"],"2026-06-01")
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
    def test_session_coverage(self):
        days=[date(2026,12,d) for d in (1,2,3,4)]
        self.assertEqual(checked_events(days,[10]*4,[0,1,0,0],[0]*4,days),[{"ex_date":"2026-12-02","amount":1}])
        for actual in (days[:-1],days[:1]+days[2:],days[:2]+days[1:]):
            self.assertIsNone(checked_events(actual,[10]*len(actual),[1]*len(actual),[0]*len(actual),days))
        self.assertIsNone(checked_events(days,[10]*4,[0,1,0,0],[0,0,1,0],days))
        self.assertIsNone(checked_events(days,[10]*4,[0]*4,[0]*4,days))
    def test_all_exclusions_and_no_feed(self):
        p,f=inputs();self.assertEqual(len(analyze_dividends(p)["excluded"]),2)
        f["instruments"]={};a=analyze_dividends(p,f)
        self.assertEqual(len(a["excluded"]),2);self.assertIsNone(a["annual_jpy"])
        self.assertEqual(a["monthly"],[])
    def test_completed_sessions_at_japan_morning(self):
        class Stamp:
            def __init__(self,value): self.value=datetime.fromisoformat(value)
            def to_pydatetime(self): return self.value
        class Schedule:
            def iterrows(self):
                return [(datetime(2026,12,7),{"market_close":Stamp("2026-12-07T21:00:00+00:00")}),
                        (datetime(2026,12,8),{"market_close":Stamp("2026-12-08T21:00:00+00:00")})]
        self.assertEqual(completed_sessions(Schedule(),datetime.fromisoformat("2026-12-08T07:00:00+09:00")),[date(2026,12,7)])
    def test_official_history_is_date_bounded(self):
        f=merge_verified_snapshot({"as_of":"2026-12-05","is_sample":False,"instruments":{}})
        self.assertEqual(len(f["instruments"]["HDV"]["events"]),8)
        self.assertEqual(sum(x["amount"] for x in f["instruments"]["8931224C"]["events"]),370)
        self.assertEqual(merge_verified_snapshot({"as_of":"2026-12-06","is_sample":False,"instruments":{}})["instruments"],{})
    def test_dec11_review_covers_distributing_fund_and_verified_zero_only(self):
        f=merge_verified_snapshot({"as_of":"2026-12-11","is_sample":False,"instruments":{}})
        self.assertEqual(set(f["instruments"]),{"HDV","8931224C","FTNT","29313233","89311199","04311181","79314186","89311265","VYM","VTI","QQQ"})
        self.assertEqual(f["instruments"]["8931224C"]["unit_size"],10000)
        self.assertEqual(f["instruments"]["HDV"]["period_end"],"2026-12-11")
        self.assertAlmostEqual(sum(x["amount"] for x in f["instruments"]["HDV"]["events"]),1.023042)
        self.assertTrue(f["instruments"]["89311265"]["zero_confirmed"])
        for symbol,total in (("VYM",3.6755),("VTI",3.9482),("QQQ",3.09182)):
            self.assertAlmostEqual(sum(x["amount"] for x in f["instruments"][symbol]["events"]),total)
        self.assertNotIn("DRAM",f["instruments"])
        self.assertEqual(merge_verified_snapshot({"as_of":"2026-12-12","is_sample":False,"instruments":{}})["instruments"],{})
        p={"date":"2026-12-11","complete":True,"status":"ok","total_jpy":200000,
           "fx":{"rate":150,"curr_date":"2026-12-11","stale":False},
           "etf":{"HDV":{"curr_jpy":100000,"shares":10}},
           "fund":{"8931224C":{"curr_jpy":50000,"units":20000},"29313233":{"curr_jpy":50000,"units":10000}}}
        f["schema_version"]=1
        a=analyze_dividends(p,f)
        self.assertEqual(a["annual_jpy"],2275)
        self.assertEqual(a["coverage_pct"],100)
        self.assertEqual(sum(m["covered_jpy"] for m in a["monthly"]),2275)
        self.assertEqual(next(r["annual_jpy"] for r in a["rows"] if r["symbol"]=="29313233"),0)
    def test_dec11_zero_review_does_not_override_positive_live_history(self):
        live={"events":[{"ex_date":"2026-12-01","amount":1}]}
        f=merge_verified_snapshot({"as_of":"2026-12-11","is_sample":False,"instruments":{"FTNT":live}})
        self.assertEqual(f["instruments"]["FTNT"],live)
    def test_leap_day(self):
        self.assertEqual(year_start(date(2024,2,29)),date(2023,3,1))
if __name__=="__main__":
    unittest.main()
