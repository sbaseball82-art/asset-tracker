import unittest
from datetime import date
from scripts.probe_issuer_holdings import inspect_hdv,describe_shape,failure,ProbeError

def fixture(day="Dec 04, 2026",count=73):
    return "iShares Core High Dividend ETF\nFund Holdings as of,\""+day+"\"\nTicker,Name,Sector,Asset Class,Market Value,Weight (%),Location,Currency\n"+"\n".join(f"T{i},Test,Energy,Equity,100,1,United States,USD" for i in range(count))+"\nUSD,Cash,Cash and/or Derivatives,Cash,100,0.2,United States,USD\n"
class HoldingsProbeTest(unittest.TestCase):
    def test_date_and_classification(self):
        d=inspect_hdv(fixture(),date(2026,12,4))
        self.assertEqual(d["equity_count"],73)
        self.assertEqual(d["non_equity_count"],1)
        self.assertEqual(d["issuer_holdings_as_of"],"2026-12-04")
        self.assertFalse(d["production_eligible"])
        self.assertNotIn("items",d)
    def test_fail_closed(self):
        for s in [fixture("Dec 05, 2026"),fixture("Oct 01, 2026"),fixture(count=10),fixture().replace("T1,Test","T0,Test",1),fixture().replace("Energy,Equity","Cash,Equity",1),fixture().replace("iShares Core High Dividend ETF","Wrong ETF")]:
            with self.assertRaises(ValueError):inspect_hdv(s,date(2026,12,4))
    def test_fixed_diagnostic_codes(self):
        for raw,code in [(fixture("Dec 05, 2026"),"DATE_OUTSIDE_WINDOW"),(fixture(count=10),"EQUITY_COUNT_LOW"),(fixture().replace("T1,Test","T0,Test",1),"TICKER_INVALID"),(fixture().replace("Energy,Equity","Cash,Equity",1),"CLASSIFICATION_CONFLICT")]:
            with self.assertRaises(ProbeError) as caught:inspect_hdv(raw,date(2026,12,4))
            self.assertEqual(failure(caught.exception),code)
        self.assertEqual(failure(ValueError("secret response")), "PARSE_FAILURE")
        self.assertEqual(failure(TimeoutError("secret response")), "NETWORK_FAILURE")
    def test_rounding_overage_reported_not_approved(self):
        d=inspect_hdv(fixture().replace(",100,1,",",100,2,"),date(2026,12,4))
        self.assertFalse(d["strict_weight_gate"]);self.assertFalse(d["production_eligible"])
    def test_shape_does_not_export_values(self):
        self.assertEqual(describe_shape('{"holdings":[{"ticker":"PRIVATE_TEST"}]}',"application/json"),{"format":"json_object","root_keys":["holdings"]})
