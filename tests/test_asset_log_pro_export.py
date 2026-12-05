import json
import unittest
from scripts.build_asset_log_pro import export_portfolio


class PublicExportTest(unittest.TestCase):
    def test_no_private_or_unknown_fields(self):
        marker = "PRIVATE_SENTINEL"
        source = {
            "total_jpy": 100, "status": "ok", "complete": True,
            "salary": marker, "private": {"cash": marker},
            "stocks": {"ABC": {"name": "ABC", "curr_jpy": 100,
                               "purchase_price_usd": marker, "shares": 10}},
            "comparisons": {"day": {"change_jpy": 10, "note": marker}},
            "analysis": {"direct_usd_exposure": {"per_yen_jpy": 5, "secret": marker}},
            "history": [{"date": "2026-01-01", "total_jpy": 100, "complete": True,
                         "stale": False, "private": marker}],
        }
        result = export_portfolio(source)
        self.assertNotIn(marker, json.dumps(result))
        self.assertEqual(result["holdings"][0]["curr_jpy"], 100)
        self.assertNotIn("shares", result["holdings"][0])
        self.assertEqual(result["comparisons"]["day"]["change_jpy"], 10)
        self.assertEqual(result["direct_usd_per_yen_jpy"], 5)

    def test_missing_not_zero(self):
        result = export_portfolio({"complete": False, "total_jpy": None})
        self.assertIsNone(result["total_jpy"])
        self.assertIsNone(result["comparisons"]["day"])
        self.assertIsNone(result["direct_usd_per_yen_jpy"])

    def test_nested_unexpected_data_not_copied(self):
        result = export_portfolio({"stocks": {"ABC": {"name": {"secret": "PRIVATE_SENTINEL"}}}})
        self.assertIsNone(result["holdings"][0]["name"])


if __name__ == "__main__":
    unittest.main()
