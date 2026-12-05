import copy
import unittest
from src.portfolio_attribution import analyze_attribution, snapshot_bridge

def fixture():
    return {"complete": True, "status":"ok", "date":"2026-12-05", "total_jpy":17200,
            "fx":{"rate":150,"prev_rate":140,"curr_date":"2026-12-04","prev_date":"2026-12-03","stale":False},
            "etf":{"ABC":{"shares":1,"curr_price":110,"prev_price":100,"curr_jpy":16500,"prev_jpy":14000,
                          "change_jpy":2500,"stale":False,"corporate_action_review":False,
                          "curr_date":"2026-12-04","prev_date":"2026-12-03"}},
            "fund":{"F":{"units":1000,"curr_nav":7000,"prev_nav":8000,"curr_jpy":700,"prev_jpy":800,
                         "curr_date":"2026-12-04","nav_series":[{"date":"2026-12-04","jpy":700},{"date":"2026-12-03","jpy":800}]}},
            "comparisons":{"day":{"base_date":"2026-12-04","base_jpy":16000,"gross_change_jpy":1200,
                                  "cash_flow_jpy":200,"change_jpy":1000}}}

class AttributionTest(unittest.TestCase):
    def test_exact_and_separate_windows(self):
        a=analyze_attribution(fixture())
        self.assertEqual(a["status"],"complete")
        g=a["groups"][0]
        self.assertEqual((g["price_jpy"],g["fx_jpy"],g["nav_jpy"],g["change_jpy"]),(1400,1100,-100,2400))
        self.assertEqual(g["change_jpy"],sum(g[k] for k in ("price_jpy","fx_jpy","nav_jpy","rounding_jpy")))
        self.assertEqual(a["snapshot"]["market_change_jpy"],1000)
        self.assertNotEqual(g["change_jpy"],a["snapshot"]["market_change_jpy"])
        self.assertEqual(a["coverage_pct"],100)
    def test_missing_and_mismatched_fx(self):
        d=fixture();d["fx"]["prev_date"]="2026-12-02"
        a=analyze_attribution(d)
        self.assertEqual(a["status"],"partial")
        self.assertEqual(a["covered_count"],1)
        self.assertEqual(a["excluded"][0]["symbol"],"ABC")
        self.assertEqual(a["groups"][0]["change_jpy"],-100)
    def test_split_stale_and_bad_reconciliation(self):
        for patch in ({"corporate_action_review":True},{"stale":True},{"change_jpy":999},{"prev_jpy":None}):
            d=fixture();d["etf"]["ABC"].update(patch)
            self.assertEqual(analyze_attribution(d)["covered_count"],1)
    def test_periods_do_not_combine(self):
        d=fixture();d["fund"]["F"]["nav_series"][1]["date"]="2026-12-02"
        a=analyze_attribution(d)
        self.assertEqual(a["status"],"partial")
        self.assertEqual(len(a["groups"]),2)
        self.assertEqual(a["coverage_pct"],100)
    def test_bad_snapshot_and_missing_total(self):
        d=fixture();d["comparisons"]["day"]["cash_flow_jpy"]=999
        self.assertIsNone(snapshot_bridge(d))
        d["total_jpy"]=None
        self.assertEqual(analyze_attribution(d)["status"],"unavailable")
    def test_no_made_up_numbers(self):
        d=fixture();d["status"]="degraded"
        a=analyze_attribution(d)
        self.assertEqual(a["groups"],[])
        self.assertIsNone(a["snapshot"])
        self.assertIsNone(a["coverage_pct"])
    def test_no_private_data(self):
        d=fixture();d["salary"]="PRIVATE_SENTINEL";d["etf"]["ABC"]["purchase_price_usd"]="PRIVATE_SENTINEL"
        self.assertNotIn("PRIVATE_SENTINEL",str(analyze_attribution(d)))
    def test_zero_quantity_and_missing_nav_date(self):
        d=fixture();d["fund"]["F"]["nav_series"]=[]
        self.assertEqual(analyze_attribution(d)["covered_count"],1)
        d=fixture();d["etf"]["ABC"].update(shares=0,curr_jpy=0,prev_jpy=0,change_jpy=0)
        d["total_jpy"]=700
        a=analyze_attribution(d);self.assertEqual(a["status"],"complete")
        self.assertEqual(a["groups"][0]["change_jpy"],-100)

if __name__=="__main__":
    unittest.main()
