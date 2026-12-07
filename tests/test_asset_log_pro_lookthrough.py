import copy
import unittest
from src.portfolio_lookthrough import build_lookthrough

def holding(symbol,value,category="etf"):
    return {"symbol":symbol,"name":symbol,"category":category,"curr_jpy":value,"curr_date":"2026-12-04","stale":False,"missing":False}
def public(rows):
    return {"complete":True,"status":"ok","date":"2026-12-05","total_jpy":sum(r["curr_jpy"] for r in rows),"holdings":rows}
def feed():
    return {"is_sample":False,"instruments":{"QQQ":{"verified":True,"instrument":"QQQ","date_kind":"issuer_holdings","source_url":"https://www.invesco.com/example","as_of":"2026-12-04","items":[{"ticker":"FTNT" if i==0 else "T"+str(i),"weight_pct":1,"asset_class":"Equity"} for i in range(100)]}}}
class LookthroughTest(unittest.TestCase):
    def test_direct_and_unknown_not_ranked(self):
        d=build_lookthrough(public([holding("FTNT",10,"stocks"),holding("QQQ",80),holding("DRAM",10)]))
        self.assertEqual(d["status"],"unavailable");self.assertEqual(d["covered_jpy"],10)
        self.assertEqual(d["unresolved_jpy"],80);self.assertEqual(d["excluded_jpy"],10);self.assertEqual(d["positions"],[])
    def test_partial_sector_allocation_without_rankings(self):
        f=feed()
        for row in f["instruments"]["QQQ"]["items"]:
            row["sector"]="Technology"
        p=public([holding("QQQ",40),holding("VTI",60)])
        d=build_lookthrough(p,f)
        self.assertEqual(d["status"],"unavailable")
        self.assertEqual(d["positions"],[])
        self.assertIsNone(d["overlap"])
        self.assertEqual(d["sectors"],[{"name":"情報技術","amount_jpy":40.0}])
        self.assertEqual(d["unresolved_jpy"],60)
        p["holdings"][1]["curr_date"]="2026-12-03"
        d=build_lookthrough(p,f)
        self.assertTrue(d["mixed_price_dates"])
        self.assertEqual(d["sectors"],[])
    def test_partial_conflicting_sectors(self):
        f=feed()
        for row in f["instruments"]["QQQ"]["items"]:row["sector"]="Technology"
        other=copy.deepcopy(f["instruments"]["QQQ"])
        other.update(instrument="SCHD",source_url="https://www.schwabassetmanagement.com/example")
        for row in other["items"]:row["sector"]="Energy"
        f["instruments"]["SCHD"]=other
        d=build_lookthrough(public([holding("QQQ",50),holding("SCHD",50),holding("VTI",1)]),f)
        self.assertEqual(d["sectors"],[{"name":"セクター未確認","amount_jpy":100.0}])
        self.assertIsNone(d["overlap"])
    def test_proxy_and_direct_reconcile(self):
        d=build_lookthrough(public([holding("FTNT",10,"stocks"),holding("QQQ",40),holding("29313233",50,"fund")]),feed())
        self.assertEqual(d["status"],"ready");self.assertEqual(d["coverage_pct"],100)
        self.assertEqual(d["positions"][0]["ticker"],"FTNT");self.assertEqual(d["positions"][0]["amount_jpy"],10.9)
        self.assertEqual(len(d["positions"][0]["via"]),3);self.assertEqual(d["sources"]["29313233"]["proxy"],"QQQ")
    def test_invalid_feed_never_ranks(self):
        p=public([holding("QQQ",100)])
        for patch in [{"as_of":"2026-10-01"},{"as_of":"2026-12-06"},{"date_kind":"fetched_at"},{"verified":False},{"source_url":"https://example.com/QQQ"},{"instrument":"VTI"}]:
            f=feed();f["instruments"]["QQQ"].update(patch)
            self.assertEqual(build_lookthrough(p,f)["positions"],[])
        f=feed();f["instruments"]["QQQ"]["items"][0]["weight_pct"]=2
        self.assertEqual(build_lookthrough(p,f)["status"],"unavailable")
        f=feed();f["is_sample"]=True
        with self.assertRaises(ValueError):build_lookthrough(p,f)
    def test_partial_weights_and_required_failures(self):
        p=public([holding("QQQ",100)]);f=feed()
        for row in f["instruments"]["QQQ"]["items"]:row["weight_pct"]=.93
        d=build_lookthrough(p,f);self.assertEqual(d["status"],"warning");self.assertAlmostEqual(d["uncovered_jpy"],7)
        p=public([holding("QQQ",99),holding("VTI",1)])
        self.assertEqual(build_lookthrough(p,feed())["status"],"unavailable")
    def test_price_dates(self):
        p=public([holding("FTNT",10,"stocks"),holding("QQQ",90)])
        d=build_lookthrough(p,feed())
        self.assertEqual(d["sources"]["FTNT"]["as_of"],"2026-12-04")
        self.assertEqual(d["holdings"][0]["price_date"],"2026-12-04")
        p["holdings"][0]["curr_date"]="2026-12-03"
        d=build_lookthrough(p,feed())
        self.assertTrue(d["mixed_price_dates"]);self.assertEqual(d["positions"],[])
        p["holdings"][0]["curr_date"]="2026-11-01"
        with self.assertRaises(ValueError):build_lookthrough(p,feed())
        p=public([holding("QQQ",100)]);f=feed();f["instruments"]["QQQ"]["as_of"]="2026-12-05"
        self.assertEqual(build_lookthrough(p,f)["status"],"unavailable")
    def test_non_equity_remains_uncovered(self):
        p=public([holding("QQQ",100)]);f=feed()
        f["instruments"]["QQQ"]["items"][0].update(ticker="USD",asset_class="Cash")
        d=build_lookthrough(p,f)
        self.assertAlmostEqual(d["covered_jpy"],99)
        self.assertAlmostEqual(d["uncovered_jpy"],1)
        self.assertFalse(any(r["ticker"]=="USD" for r in d["positions"]))
        f["instruments"]["QQQ"]["items"][0].update(asset_class="Equity",sector="Cash")
        self.assertEqual(build_lookthrough(p,f)["status"],"unavailable")
    def test_fang_weights(self):
        p=public([holding("04311181",100,"fund")])
        rec={"verified":True,"instrument":"FANGPLUS","date_kind":"issuer_holdings","source_url":"https://www.ice.com/example","as_of":"2026-12-04","items":[{"ticker":"T"+str(i),"asset_class":"Equity","weight_pct":10} for i in range(10)]}
        f={"is_sample":False,"instruments":{"FANGPLUS":rec}}
        self.assertEqual(build_lookthrough(p,f)["status"],"ready")
        for i,r in enumerate(rec["items"]):r["weight_pct"]=91 if i==0 else 1
        self.assertEqual(build_lookthrough(p,f)["status"],"unavailable")
    def test_bad_total_or_duplicate(self):
        p=public([holding("QQQ",100)]);p["total_jpy"]=101
        with self.assertRaises(ValueError):build_lookthrough(p,feed())
        with self.assertRaises(ValueError):build_lookthrough(public([holding("QQQ",50),holding("QQQ",50)]),feed())
