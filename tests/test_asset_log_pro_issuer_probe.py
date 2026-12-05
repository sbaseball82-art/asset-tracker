import unittest
from urllib.request import Request
from unittest.mock import patch, Mock
from datetime import date
from scripts.probe_issuer_dividends import parse_hdv,parse_sbi,SameOriginRedirect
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
        for i in (0,3,7):
            with self.assertRaises(ValueError):parse_hdv(html_hdv(events[:i]+events[i+1:]),ASOF)
        bad=events.copy();bad[0]=(bad[0][0],bad[0][1],999)
        with self.assertRaises(ValueError):parse_hdv(html_hdv(bad),ASOF)
    def test_sbi_notice_numbers_and_conflicts(self):
        lines=[f'<a href="/fund/pdf/example">{dt.replace("-","/")} 第{i+3}回分配金{amount}円のお知らせ</a>' for i,(dt,amount) in enumerate(SBI)]
        self.assertEqual(sum(r["amount_per_10000_units"] for r in parse_sbi("".join(lines),ASOF)),370)
        for i in (0,1,3):
            with self.assertRaises(ValueError):parse_sbi("".join(lines[:i]+lines[i+1:]),ASOF)
        shifted="".join(lines)
        for i in range(3,7):shifted=shifted.replace(f"第{i}回",f"第{i+100}回")
        with self.assertRaises(ValueError):parse_sbi(shifted,ASOF)
        with self.assertRaises(ValueError):parse_sbi("<a>2026/11/01 第99回分配金999円のお知らせ</a>",ASOF)
        with self.assertRaises(ValueError):parse_sbi("".join(lines).replace("95円","99円"),ASOF)

    def test_cross_origin_redirect_refused_before_following(self):
        handler=SameOriginRedirect()
        handler.parent=Mock()
        request=Request("https://www.ishares.com/original")
        for destination in ("http://www.ishares.com/new","https://example.org/new","https://user@www.ishares.com/new"):
            with self.assertRaises(ValueError):
                handler.http_error_302(request,Mock(),302,"Found",{"location":destination})
        handler.parent.open.assert_not_called()
        allowed=handler.redirect_request(request,None,302,"Found",{},"https://www.ishares.com/new")
        self.assertEqual(allowed.full_url,"https://www.ishares.com/new")
