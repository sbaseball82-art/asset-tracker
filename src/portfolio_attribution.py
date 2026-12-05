"""Price-window attribution and recorded balance bridge, deliberately separate.

No network or I/O. Quote windows are not necessarily the recorded daily
snapshot window. Current quantities are held fixed for price attribution.
"""
from __future__ import annotations
import math
from datetime import date


def num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def positive(v):
    return num(v) and v > 0


def day(v):
    try:
        return date.fromisoformat(v).isoformat() if isinstance(v, str) else None
    except ValueError:
        return None


def valid_period(start, end):
    a, b = day(start), day(end)
    return bool(a and b and a < b)


def close(a, b, tol=1):
    return num(a) and num(b) and abs(a-b) <= tol


def snapshot_bridge(data):
    if data.get("complete") is not True or data.get("status") != "ok":
        return None
    c = (data.get("comparisons") or {}).get("day") or {}
    keys = ("base_jpy", "gross_change_jpy", "cash_flow_jpy", "change_jpy")
    if not all(num(c.get(k)) for k in keys) or not num(data.get("total_jpy")):
        return None
    start, end = c.get("base_date"), data.get("date")
    if not valid_period(start, end) or (date.fromisoformat(end)-date.fromisoformat(start)).days != 1:
        return None
    if not close(data["total_jpy"]-c["base_jpy"], c["gross_change_jpy"], 0):
        return None
    if not close(c["gross_change_jpy"], c["cash_flow_jpy"]+c["change_jpy"], 0):
        return None
    return {"base_date": start, "date": end, "gross_change_jpy": c["gross_change_jpy"],
            "estimated_flow_jpy": c["cash_flow_jpy"], "market_change_jpy": c["change_jpy"]}


def quote_attribution(category, symbol, row, fx):
    """Return numeric contributions only after validating source dates and values."""
    if row.get("stale") or row.get("missing") or row.get("corporate_action_review") or row.get("split_events"):
        return None, "旧価格・欠損・企業行動要確認"
    curr, prev = row.get("curr_jpy"), row.get("prev_jpy")
    if not num(curr) or not num(prev) or min(curr, prev) < 0:
        return None, "円評価額不足"
    price, currency, nav = 0, 0, 0
    if category == "fund":
        q, p0, p1 = row.get("units"), row.get("prev_nav"), row.get("curr_nav")
        series = row.get("nav_series")
        if not isinstance(series, list) or len(series) < 2 or not all(isinstance(x, dict) for x in series[:2]):
            return None, "基準価額の日付不足"
        start, end = series[1].get("date"), series[0].get("date")
        if end != row.get("curr_date") or not valid_period(start, end):
            return None, "基準価額の日付不一致"
        if not num(q) or q < 0 or not positive(p0) or not positive(p1):
            return None, "数量・基準価額不足"
        if not all(close(v, expected) for v, expected in [(curr, q*p1/10000), (prev, q*p0/10000),
                    (series[0].get("jpy"), curr), (series[1].get("jpy"), prev)]):
            return None, "基準価額と円評価額の検算不一致"
        nav = round(q*(p1-p0)/10000)
    else:
        start, end = row.get("prev_date"), row.get("curr_date")
        if (category not in ("etf", "stocks") or row.get("currency", "USD") != "USD"
                or fx.get("stale") is not False or row.get("stale") is not False
                or row.get("corporate_action_review") is not False
                or not valid_period(start, end) or start != fx.get("prev_date") or end != fx.get("curr_date")):
            return None, "株価・為替の日付または企業行動要確認"
        q, p0, p1 = row.get("shares"), row.get("prev_price"), row.get("curr_price")
        f0, f1 = fx.get("prev_rate"), fx.get("rate")
        if not num(q) or q < 0 or not all(positive(x) for x in (p0,p1,f0,f1)):
            return None, "数量・株価・為替不足"
        if not close(curr, q*p1*f1) or not close(prev, q*p0*f0) or not close(row.get("change_jpy"), curr-prev, 0):
            return None, "株価と円評価額の検算不一致"
        price = round(q*(p1-p0)*f0)
        currency = round(q*p1*(f1-f0))
    change = curr-prev
    rounding = change-price-currency-nav
    if abs(rounding) > 3:
        return None, "寄与額の検算不一致"
    return {"category": category, "symbol": str(symbol), "base_date": start, "date": end,
            "price_jpy": price, "fx_jpy": currency, "nav_jpy": nav, "rounding_jpy": rounding,
            "change_jpy": change, "covered_jpy": curr}, None


def analyze_attribution(data):
    result = {"snapshot": snapshot_bridge(data), "status": "unavailable",
              "groups": [], "excluded": [], "covered_count": 0, "holding_count": 0,
              "coverage_pct": None}
    rows = [(category, symbol, row) for category in ("stocks", "etf", "fund")
            for symbol, row in (data.get(category) or {}).items()]
    result["holding_count"] = len(rows)
    if data.get("complete") is not True or data.get("status") != "ok":
        return result
    total = data.get("total_jpy")
    if not positive(total) or not rows or not all(num(r.get("curr_jpy")) and r["curr_jpy"] >= 0 for _,_,r in rows):
        return result
    if not close(sum(r["curr_jpy"] for _,_,r in rows), total, 1):
        return result
    groups = {}
    for category, symbol, row in rows:
        item, reason = quote_attribution(category, symbol, row, data.get("fx") or {})
        if item is None:
            result["excluded"].append({"symbol": str(symbol), "reason": reason})
            continue
        key = (item["base_date"], item["date"])
        group = groups.setdefault(key, {"base_date": key[0], "date": key[1], "rows": [],
                            **{k: 0 for k in ("price_jpy","fx_jpy","nav_jpy","rounding_jpy","change_jpy","covered_jpy")}})
        group["rows"].append(item)
        for k in ("price_jpy","fx_jpy","nav_jpy","rounding_jpy","change_jpy","covered_jpy"):
            group[k] += item[k]
    result["groups"] = [groups[key] for key in sorted(groups, reverse=True)]
    for group in result["groups"]:
        group["rows"].sort(key=lambda r: (-abs(r["change_jpy"]), r["symbol"]))
    result["covered_count"] = sum(len(g["rows"]) for g in result["groups"])
    result["coverage_pct"] = round(100*sum(g["covered_jpy"] for g in result["groups"])/total, 2)
    result["status"] = "complete" if result["covered_count"] == len(rows) and len(groups) == 1 else "partial" if groups else "unavailable"
    return result
