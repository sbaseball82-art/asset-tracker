import unittest
from datetime import date
from scripts.probe_issuer_dividends import parse_hdv,parse_sbi
from src.official_dividends import HDV,SBI
ASOF=date(2026,12,5)
def html_hdv(events):
    header="<tr><th>Ex-Date</th><th>Payable Date</th><th>Total Distribution</th><th>Income</th></tr>"
    data="".join("<tr>"+"".join("<td>"+v+"</td>" for v in (date.fromisoformat(ex).strftime("%b %d, %Y"),date.fromisoformat(pay).strftime("%b %d, %Y"),str(amt),str(amt)))+"</tr>" for ex,pay,amt in events)
    return "<table>"+header+data+"</table>"
class IssuerProbeTest(unittest.TestCase):
    def test_hdv_anchor_and_boundary(self):
        events=list(reversed(HDV))+[("2025-09-16","2025-09-19",.189916)]
        parsed=parse_hdv(html_hdv(events),ASOF)
        self.assertEqual(len(parsed),8)
        self.assertAlmostEqual(sum(float(r["total"]) for r in parsed),1.023042)
        with self.assertRaises(ValueError):parse_hdv(html_hdv(events[:-1]),ASOF)
        bad=events.copy();bad[0]=(bad[0][0],bad[0][1],999)
        with self.assertRaises(ValueError):parse_hdv(html_hdv(bad),ASOF)
    def test_sbi_notice_numbers_and_conflicts(self):
        lines=[f'<a href="/fund/pdf/example">{dt.replace("-","/")} 第{i+3}回分配金{amount}円のお知らせ</a>' for i,(dt,amount) in enumerate(SBI)]
        self.assertEqual(sum(r["amount_per_10000_units"] for r in parse_sbi("".join(lines),ASOF)),370)
        with self.assertRaises(ValueError):parse_sbi("".join(lines[:1]+lines[2:]),ASOF)
        with self.assertRaises(ValueError):parse_sbi("".join(lines).replace("95円","99円"),ASOF)
