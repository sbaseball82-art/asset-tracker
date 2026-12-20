from datetime import datetime, timezone
import unittest
from scripts.build_asset_log_pro import export_portfolio
from scripts.validate_asset_log_pro_daily import validate


class UnitGrowthTest(unittest.TestCase):
    def data(self, prior):
        portfolio = dict(date="2026-11-30", updated_at="2026-11-30T12:00:00+09:00",
                         total_jpy=100, complete=True, status="ok",
                         fx=dict(rate=100, curr_date="2026-11-30", stale=False),
                         etf={"TEST":dict(curr_jpy=100, name="Test", shares=2,
                                          curr_date="2026-11-30", stale=False, missing=False)})
        item = dict(verified=True, split_review=False, currency="USD", unit_size=1,
                    period_start="2025-12-01", period_end="2026-11-30",
                    source="Yahoo Finance via yfinance historical dividends",
                    events=[dict(ex_date="2026-06-10",amount=0.25)],
                    last_session="2026-11-30", unit_pair=dict(end="2026-11-30",previous=prior,current=0.25,previous_count=1,current_count=1))
        return export_portfolio(portfolio,dict(as_of="2026-11-30", schema_version=1,
                                               is_sample=False, instruments={"TEST":item}))

    def test_same_closed_session_cutoff(self):
        from scripts.fetch_public_dividends import unit_pair
        from datetime import date
        events=[dict(ex_date="2025-11-30",amount=1),dict(ex_date="2025-12-01",amount=2)]
        self.assertEqual(unit_pair(events,date(2026,11,30))["current"],2)
        self.assertIsNone(unit_pair(events,date(2026,12,1)))

    def test_prior_missing_does_not_demote_current(self):
        for invalid in [None, 0, -1, True, "1", float('inf')]:
            div=self.data(invalid)["dividends"]
            self.assertNotIn("unit_comparison",div)
            self.assertEqual(div["annual_jpy"],50)

    def test_only_covered_public_unit_values(self):
        now=datetime(2026,11,30,4,tzinfo=timezone.utc)
        data=self.data(0.5)
        rows=data["dividends"]["unit_comparison"]["rows"]
        self.assertEqual(rows,[dict(symbol="TEST",previous=0.5,current=0.25,previous_count=1,current_count=1)])
        validate(data,now)
        for bad in [dict(previous=0),dict(symbol="OTHER"),dict(current=None),dict(private=1)]:
            clone=self.data(0.5)
            clone["dividends"]["unit_comparison"]["rows"][0].update(bad)
            with self.assertRaises(ValueError):
                validate(clone,now)
