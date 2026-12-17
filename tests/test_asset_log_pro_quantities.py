"""Public quantities are separately authorized by the checked-in register."""
import json
import unittest
from copy import deepcopy
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts.build_asset_log_pro import build, export_portfolio
from scripts.validate_asset_log_pro_daily import validate
from src.public_quantities import add_quantities

ROOT = Path(__file__).resolve().parents[1]


class PublicQuantityTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        register = Path(tmp.name) / "public.json"
        register.write_text(json.dumps({"stocks": {"T": {"shares": 4, "note": "SECRET"}},
                                        "etf": {"E": 1}, "fund": {"F": 12001}}))
        selector = patch("src.public_quantities.REGISTER", register)
        selector.start()
        self.addCleanup(selector.stop)
        self.now = datetime.fromisoformat("2026-12-05T12:00:00+09:00")
        common = dict(curr_jpy=100, curr_date="2026-12-04", stale=False, missing=False)
        self.source = dict(date="2026-12-05", updated_at=self.now.isoformat(),
                           complete=True, status="ok", total_jpy=300,
                           stocks={"T": dict(common, name="Test", shares=4, purchase_price_usd="SECRET")},
                           etf={"E": dict(common, name="ETF", shares=1, account="SECRET")},
                           fund={"F": dict(common, name="Fund", units=12001, shares="SECRET")})
        self.old = export_portfolio(self.source)
        self.good = deepcopy(self.old)
        add_quantities(self.good, self.source)

    def test_only_whole_product_totals_and_no_raw_fields(self):
        self.assertTrue(all("quantity" not in r for r in self.old["holdings"]))
        self.assertEqual([r["quantity"] for r in self.good["holdings"]], [4, 1, 12001])
        for private in ("SECRET", "units", "shares", "purchase_price_usd", "account"):
            self.assertNotIn(private, json.dumps(self.good))
        validate(self.old, self.now)
        validate(self.good, self.now)
        older = dict(self.old, updated_at="2026-12-05T11:00:00+09:00")
        validate(self.good, self.now, older)
        with self.assertRaises(ValueError):
            validate(dict(self.old, updated_at="2026-12-05T12:01:00+09:00"), self.now, self.good)

    def test_both_build_and_publication_gate_reject_drift(self):
        for bad in (True, None, 1.0, -1, 2, "1", {"private": "SECRET"}):
            with self.subTest(bad=bad):
                source = deepcopy(self.source)
                source["etf"]["E"]["shares"] = bad
                with self.assertRaises(ValueError):
                    add_quantities(export_portfolio(source), source)
                payload = deepcopy(self.good)
                payload["holdings"][1]["quantity"] = bad
                with self.assertRaises(ValueError):
                    validate(payload, self.now)
        for mutate in (lambda rows: rows.pop(), lambda rows: rows[0].pop("quantity"),
                       lambda rows: rows[0].update(category="etf"), lambda rows: rows.append(rows[0])):
            payload = deepcopy(self.good)
            mutate(payload["holdings"])
            with self.assertRaises(ValueError):
                validate(payload, self.now)

    def test_checked_in_portfolio_uses_the_same_quantities_as_the_public_register(self):
        source = json.loads((ROOT / "portfolio.json").read_text(encoding="utf-8"))
        if source.get("status") != "ok" or source.get("complete") is not True:
            self.skipTest("incomplete snapshots are not publishable")
        with patch("src.public_quantities.REGISTER", ROOT / "holdings.json"), TemporaryDirectory() as tmp:
            out = build(ROOT / "portfolio.json", Path(tmp) / "public")
            payload = json.loads((out / "data/portfolio.json").read_text(encoding="utf-8"))
            validate(payload, datetime.fromisoformat(payload["updated_at"]))
            for row in payload["holdings"]:
                original = source[row["category"]][row["symbol"]]
                self.assertEqual(row["quantity"], original["units" if row["category"] == "fund" else "shares"])
