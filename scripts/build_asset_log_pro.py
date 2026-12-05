"""Build a standalone public PWA artifact. Never read private account data."""
from __future__ import annotations
import argparse
import json
import math
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHELL = ("index.html", "app.css", "app.js", "model.mjs", "manifest.webmanifest", "icon.svg", "sw.js")
COMPARISON_FIELDS = ("base_date", "base_jpy", "change_jpy", "change_pct", "gross_change_jpy", "cash_flow_jpy")
HOLDING_FIELDS = ("name", "curr_jpy", "change_pct", "curr_date", "stale", "missing")
HISTORY_FIELDS = ("date", "total_jpy", "complete", "stale")


def scalar(value):
    if value is None or isinstance(value, (str, bool)):
        return value
    if isinstance(value, (int, float)) and math.isfinite(value):
        return value
    return None


def pick(row, names):
    if not isinstance(row, dict):
        return {}
    return {key: scalar(row.get(key)) for key in names}


def export_portfolio(source):
    """Explicit allowlist. Never copy arbitrary nested data or notes."""
    comparisons = source.get("comparisons") or {}
    analysis = source.get("analysis") or {}
    rows = []
    for category in ("stocks", "etf", "fund"):
        for symbol, row in (source.get(category) or {}).items():
            rows.append({"category": category, "symbol": str(symbol), **pick(row, HOLDING_FIELDS)})
    return {
        "schema_version": 1,
        **pick(source, ("date", "updated_at", "total_jpy", "complete", "status")),
        "comparisons": {key: pick(comparisons[key], COMPARISON_FIELDS)
                        if isinstance(comparisons.get(key), dict) else None
                        for key in ("day", "week", "month", "ytd")},
        "holdings": rows,
        "history": [pick(row, HISTORY_FIELDS) for row in (source.get("history") or [])[-400:]],
        "direct_usd_per_yen_jpy": scalar((analysis.get("direct_usd_exposure") or {}).get("per_yen_jpy")),
    }


def build(source: Path, out: Path):
    out = out.resolve()
    # Never overwrite arbitrary or existing directories.
    if out.exists():
        raise FileExistsError(f"Use a new output directory: {out}")
    payload = export_portfolio(json.loads(source.read_text(encoding="utf-8")))
    out.mkdir(parents=True)
    for name in SHELL:
        shutil.copyfile(ROOT / "app" / name, out / name)
    (out / "data").mkdir()
    (out / "data" / "portfolio.json").write_text(
        json.dumps(payload, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    (out / ".nojekyll").touch()
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--source", type=Path, default=ROOT / "portfolio.json")
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()
    print(build(args.source, args.out))
