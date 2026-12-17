"""Only whole-product totals already present in the public register."""
import json
from pathlib import Path


REGISTER = Path(__file__).resolve().parents[1] / "holdings.json"


def quantities():
    register = json.loads(REGISTER.read_text(encoding="utf-8"))
    result = {}
    for kind in ("etf", "fund", "stocks"):
        for symbol, value in register[kind].items():
            count = value["shares"] if kind == "stocks" else value
            if type(count) is not int or not 0 <= count <= 2**53 - 1:
                raise ValueError("invalid registered quantity")
            result[kind, symbol] = count
    return result


def check_quantities(rows, expected):
    if len(rows) != len(expected) or {(r["category"], r["symbol"]) for r in rows} != set(expected):
        raise ValueError("public holding set does not match register")
    for row in rows:
        count = row.get("quantity")
        if type(count) is not int or count != expected[row["category"], row["symbol"]]:
            raise ValueError("public quantity does not match register")


def add_quantities(payload, source):
    """Match by product and category. Never export accounts or transaction fields."""
    rows = []
    for row in payload["holdings"]:
        kind, symbol = row["category"], row["symbol"]
        count = source[kind][symbol].get("units" if kind == "fund" else "shares")
        rows.append({**row, "quantity": count})
    check_quantities(rows, quantities())
    payload["holdings"] = rows
