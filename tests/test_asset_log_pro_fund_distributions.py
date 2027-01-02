import unittest
from datetime import date, datetime
from unittest.mock import Mock

from src.fund_distributions import add_fund_distributions, parse_history, RULES
from src.portfolio_dividends import analyze_dividends


SBI = "8931224C"


def sample(day="2027-01-02", symbols=(SBI,)):
    p = {"date": day, "complete": True, "status": "ok", "total_jpy": 10000 * len(symbols),
         "fund": {s: {"curr_jpy": 10000, "units": 25000} for s in symbols}}
    f = {"as_of": day, "is_sample": False, "instruments": {}, "schema_version": 1}
    return p, f


class FundDistributionsTest(unittest.TestCase):
    def test_all_funds_and_etf_reconcile_without_any_network(self):
        p, f = sample(symbols=RULES)
        p.update(etf={"ABC": {"curr_jpy": 10000, "shares": 2}},
                 fx={"rate": 150, "curr_date": "2026-12-31", "stale": False})
        p["total_jpy"] += 10000
        f["instruments"]["ABC"] = dict(
            verified=True, split_review=False, currency="USD", unit_size=1,
            period_start="2026-01-03", period_end=p["date"], source="test",
            events=[{"ex_date": "2026-06-01", "amount": 2}])
        fetch = Mock()
        add_fund_distributions(p, f, fetch)
        fetch.assert_not_called()
        d = analyze_dividends(p, f)
        amounts = {r["symbol"]: r["annual_jpy"] for r in d["rows"]}
        self.assertEqual(d["status"], "complete")
        self.assertEqual(d["covered_count"], 7)
        self.assertEqual(amounts[SBI], 950)  # (95+90+95+100) x 2.5
        self.assertEqual(amounts["ABC"], 600)
        self.assertEqual(sum(v == 0 for v in amounts.values()), 5)
        self.assertEqual(d["annual_jpy"], 1550)
        self.assertEqual(sum(m["covered_jpy"] for m in d["monthly"]), 1550)
        self.assertEqual([m["covered_jpy"] for m in d["monthly"] if m["covered_jpy"]],
                         [238, 824, 238, 250])
        self.assertEqual(len(d["calendar"]), 5)
        self.assertTrue(all(r["pay_date"] is None for r in d["calendar"]))

    def test_weekend_and_holiday_do_not_drop_last_verified_payout(self):
        p, f = sample("2027-03-28")
        fetch = Mock()
        add_fund_distributions(p, f, fetch)
        fetch.assert_not_called()
        self.assertEqual(analyze_dividends(p, f)["annual_jpy"], 950)
        p, f = sample("2027-03-29")
        calendar = Mock()
        calendar.valid_days.return_value = [datetime(2027, 3, 26)]
        add_fund_distributions(p, f, fetch, calendar=calendar)
        fetch.assert_not_called()
        self.assertEqual(analyze_dividends(p, f)["annual_jpy"], 950)

    def test_new_settlement_replaces_expired_one(self):
        p, f = sample("2027-03-30")
        history = {date(2026, 6, 29): 90, date(2026, 9, 28): 95,
                   date(2026, 12, 28): 100, date(2027, 3, 29): 115}
        add_fund_distributions(p, f, lambda symbol: history)
        d = analyze_dividends(p, f)
        self.assertEqual(d["annual_jpy"], 1000)
        self.assertEqual(d["rows"][0]["latest_ex_date"], "2027-03-29")
        self.assertEqual(d["rows"][0]["event_count"], 4)

    def test_new_settlement_missing_or_conflicting_excludes_only_affected_fund(self):
        for history in ({}, {date(2027, 3, 29): 105, date(2026, 12, 28): 99},
                        {date(2027, 3, 31): 105}, {date(2027, 3, 20): 50}, OSError()):
            p, f = sample("2027-03-30", (SBI, "89311199"))
            fetch = Mock(side_effect=[history])
            add_fund_distributions(p, f, fetch)
            d = analyze_dividends(p, f)
            self.assertIsNone(d["annual_jpy"])
            self.assertEqual(d["status"], "partial")
            self.assertEqual([r["symbol"] for r in d["excluded"]], [SBI])

    def test_zero_must_be_confirmed_at_first_settlement(self):
        for history, expected in [({}, None), ({date(2027, 5, 11): 0}, 0),
                                  ({date(2027, 5, 11): 10}, 25)]:
            p, f = sample("2027-05-12", ("89311265",))
            add_fund_distributions(p, f, lambda symbol: history)
            self.assertEqual(analyze_dividends(p, f)["annual_jpy"], expected)

    def test_no_proxy_or_override_or_stale_price(self):
        p, f = sample(symbols=(SBI, "UNKNOWN"))
        p["fund"][SBI]["stale"] = True
        add_fund_distributions(p, f, Mock())
        self.assertFalse(analyze_dividends(p, f)["rows"])
        self.assertNotIn("UNKNOWN", f["instruments"])
        p, f = sample("2026-12-11")
        add_fund_distributions(p, f, Mock())
        self.assertFalse(f["instruments"])

    def test_checked_table(self):
        row = "<tr><th>2027/3/29</th><td><span>105</span>円</td></tr>"
        html = "<title>投信【8931224C】</title><table><tr><th>決算日</th><th>分配金</th></tr>" + row + "</table>"
        html += "<svg><title>icon</title></svg>"
        self.assertEqual(parse_history(SBI, html), {date(2027, 3, 29): 105})
        for bad in (html.replace(SBI, "OTHER"), html.replace(row, row*2),
                    html.replace("105", "-"), html.replace("円", "%"),
                    html.replace("分配金", "基準価額"), html.replace(row, "")):
            with self.assertRaises(ValueError):
                parse_history(SBI, bad)
