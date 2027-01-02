"""Build a standalone public PWA artifact. Never read private account data."""
from __future__ import annotations
import argparse
import json
import math
import shutil
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
from src.portfolio_attribution import analyze_attribution
from src.portfolio_dividends import analyze_dividends
from src.portfolio_lookthrough import build_lookthrough
from src.reviewed_holdings_feed import load_reviewed_feed
from src.public_quantities import add_quantities
SHELL = ("index.html", "app.css", "app.js", "model.mjs", "private-storage.mjs", "income.mjs", "annual.mjs", "charts.mjs", "share-lab-model.mjs", "share-lab.mjs", "replay-model.mjs", "replay-image.mjs", "replay.mjs", "purchase-model.mjs", "purchase.mjs", "life.mjs", "life-model.mjs", "payouts.mjs", "manifest.webmanifest", "icon.svg", "sw.js")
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


def export_portfolio(source, dividend_feed=None):
    """Explicit allowlist. Never copy arbitrary nested data or notes."""
    comparisons = source.get("comparisons") or {}
    analysis = source.get("analysis") or {}
    rows = []
    for category in ("stocks", "etf", "fund"):
        for symbol, row in (source.get(category) or {}).items():
            public = pick(row, HOLDING_FIELDS)
            # Legacy successful ETF/fund records omit these flags. Normalize only
            # absent keys in a complete healthy upstream snapshot, never null/true.
            if source.get("complete") is True and source.get("status") == "ok" and isinstance(row, dict):
                for flag in (("missing",) if category == "etf" else ("stale", "missing") if category == "fund" else ()):
                    if flag not in row:
                        public[flag] = False
            rows.append({"category": category, "symbol": str(symbol), **public})
    return {
        "schema_version": 1,
        "attribution": analyze_attribution(source),
        "dividends": analyze_dividends(source, dividend_feed),
        **pick(source, ("date", "updated_at", "total_jpy", "complete", "status")),
        "comparisons": {key: pick(comparisons[key], COMPARISON_FIELDS)
                        if isinstance(comparisons.get(key), dict) else None
                        for key in ("day", "week", "month", "ytd")},
        "holdings": rows,
        "history": [pick(row, HISTORY_FIELDS) for row in (source.get("history") or [])[-400:]],
        "direct_usd_per_yen_jpy": scalar((analysis.get("direct_usd_exposure") or {}).get("per_yen_jpy")),
    }


def write_icon(path: Path, size: int):
    """Dependency-free PNG icon for iOS Home Screen and manifest."""
    points = [(0.19, .67), (.37, .49), (.51, .59), (.79, .27), (.63, .27), (.79, .27), (.79, .43)]
    segments = list(zip(points, points[1:]))
    def near(x, y, a, b):
        dx, dy = b[0]-a[0], b[1]-a[1]
        t = max(0, min(1, ((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)))
        return (x-a[0]-t*dx)**2+(y-a[1]-t*dy)**2 < .018**2
    raw = bytearray()
    for j in range(size):
        raw.append(0)
        for i in range(size):
            x,y=(i+.5)/size,(j+.5)/size
            raw.extend((81,209,208) if any(near(x,y,a,b) for a,b in segments) else (11,18,32))
    def chunk(tag, data):
        return struct.pack(">I", len(data))+tag+data+struct.pack(">I", zlib.crc32(tag+data)&0xffffffff)
    path.write_bytes(b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",size,size,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(raw))+chunk(b"IEND",b""))


def build(source: Path, out: Path, dividends: Path | None = None, holdings_feed: Path | None = None, reviewed_holdings: Path | None = None):
    out = out.resolve()
    # Never overwrite arbitrary or existing directories.
    if out.exists():
        raise FileExistsError(f"Use a new output directory: {out}")
    feed = json.loads(dividends.read_text(encoding="utf-8")) if dividends is not None else None
    if feed is not None and not isinstance(feed, dict):
        raise ValueError("invalid dividend feed")
    if holdings_feed is not None and reviewed_holdings is not None:
        raise ValueError('choose one holdings input')
    reviewed=load_reviewed_feed(reviewed_holdings)
    snapshot = json.loads(source.read_text(encoding="utf-8"))
    payload = export_portfolio(snapshot, feed)
    if payload.get('complete') is True and payload.get('status') == 'ok':
        # Only the repository's published register may opt in, never arbitrary inputs.
        if source.resolve() == ROOT / "portfolio.json":
            add_quantities(payload, snapshot)
        try:
            holdings = json.loads(holdings_feed.read_text(encoding='utf-8')) if holdings_feed else reviewed
            payload['lookthrough'] = build_lookthrough(payload, holdings)
        except (ValueError, TypeError, OSError, ArithmeticError):
            payload['lookthrough'] = None
    out.mkdir(parents=True)
    for name in SHELL:
        shutil.copyfile(ROOT / "app" / name, out / name)
    for name, size in (("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512)):
        write_icon(out / name, size)
    (out / "data").mkdir()
    (out / "data" / "portfolio.json").write_text(
        json.dumps(payload, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    (out / ".nojekyll").touch()
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--source", type=Path, default=ROOT / "portfolio.json")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--dividends", type=Path, help="explicit verified public distribution feed")
    p.add_argument('--holdings-feed', type=Path, help='explicit reviewed public holdings feed')
    p.add_argument('--reviewed-holdings', type=Path, help='pinned reviewed issuer manifest')
    args = p.parse_args()
    print(build(args.source, args.out, args.dividends, args.holdings_feed, args.reviewed_holdings))
