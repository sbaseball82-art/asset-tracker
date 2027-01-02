"""Domestic fund decisions, in JPY per 10,000 units. No underlying ETF payouts."""
from datetime import date, timedelta
from http.client import HTTPException
from html.parser import HTMLParser
import re
import sys
from urllib.request import urlopen

from src.portfolio_dividends import iso, year_start


# Contractual months and day (next business day if closed). These are only
# completeness checks. Never use the nominal date as a distribution event.
RULES = {
    "8931224C": ((3, 6, 9, 12), 28),
    "29313233": ((9,), 20),
    "79314186": ((6,), 20),
    "89311199": ((9,), 14),
    "04311181": ((1,), 30),
    "89311265": ((5,), 11),
}
FIRST = {"89311265": date(2027, 5, 11)}
SOURCE = "https://finance.yahoo.co.jp/quote/{}/dividendinfo"

# Settled decisions checked against each fund's distribution history on
# 2027-01-02. Zero is an explicit decision. See docs/ASSET_LOG_PRO_SPEC.md.
REVIEWED = {
    "8931224C": {date(2026, 3, 30): 95, date(2026, 6, 29): 90,
                 date(2026, 9, 28): 95, date(2026, 12, 28): 100},
    "29313233": {date(2026, 9, 24): 0},
    "79314186": {date(2026, 6, 22): 0},
    "89311199": {date(2026, 9, 14): 0},
    "04311181": {date(2026, 1, 30): 0},
    "89311265": {},  # not yet at first settlement
}


class _Tables(HTMLParser):
    """Read text only, including nested spans inside table cells."""
    def __init__(self):
        super().__init__()
        self.tables = []
        self.title = ""
        self.target = None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.tables.append([])
        elif tag == "tr" and self.tables:
            self.tables[-1].append([])
        elif (tag == "title" and not self.title) or (tag in ("td", "th") and self.tables and self.tables[-1]):
            self.target = tag
            self.parts = []

    def handle_data(self, data):
        if self.target:
            self.parts.append(data)

    def handle_endtag(self, tag):
        if tag == self.target:
            value = "".join(self.parts).strip()
            if tag == "title":
                self.title = value
            else:
                self.tables[-1][-1].append(value)
            self.target = None


def parse_history(symbol, html):
    parser = _Tables()
    parser.feed(html)
    parser.close()
    tables = [t for t in parser.tables if t and t[0] == ["決算日", "分配金"]]
    if (not re.search(r"(?<![A-Z0-9])" + re.escape(symbol) + r"(?![A-Z0-9])", parser.title)
            or len(tables) != 1 or len(tables[0]) < 2):
        raise ValueError("unverified fund or history table")
    result = {}
    for day, value in tables[0][1:]:
        if (not re.fullmatch(r"[0-9]{4}/[0-9]{1,2}/[0-9]{1,2}", day)
                or not re.fullmatch(r"(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)\s*円", value)):
            raise ValueError("invalid distribution")
        dt = date(*map(int, day.split("/")))
        if dt in result:
            raise ValueError("duplicate settlement")
        result[dt] = int(value[:-1].replace(",", ""))
    return result


def fetch_history(symbol):
    url = SOURCE.format(symbol)
    with urlopen(url, timeout=10) as response:
        if response.geturl() != url:
            raise ValueError("unexpected distribution redirect")
        return parse_history(symbol, response.read().decode("utf-8"))


def _instrument(symbol, start, end, fetch, last_session):
    months, day = RULES[symbol]
    # Include the decision immediately before the boundary if a holiday
    # could move it into the window. Reject an overdue or ambiguous decision.
    due = [date(y, m, day) for y in sorted({start.year, end.year}) for m in months
           if max(start - timedelta(days=7), FIRST.get(symbol, date.min))
           <= date(y, m, day) <= last_session]
    history = REVIEWED[symbol].copy()
    if any(day.year > 2026 for day in due):
        live = fetch(symbol)
        if any(dt in history and history[dt] != amount for dt, amount in live.items()):
            raise ValueError("conflicting distribution history")
        history.update(live)
    selected = set()
    for nominal in due:
        matches = [dt for dt in history if 0 <= (dt - nominal).days <= 7 and dt <= end]
        if len(matches) != 1 or matches[0].weekday() >= 5:
            raise ValueError("settlement needs review")
        selected.add(matches[0])
    if any(start <= dt <= end and dt not in selected for dt in history):
        raise ValueError("unexpected distribution date")
    events = [{"ex_date": dt.isoformat(), "amount": history[dt]}
              for dt in sorted(selected) if dt >= start and history[dt] > 0]
    return dict(currency="JPY", unit_size=10000, verified=True, split_review=False,
                source=SOURCE.format(symbol), period_start=start.isoformat(),
                period_end=end.isoformat(), events=events, zero_confirmed=not events)


def add_fund_distributions(portfolio, feed, fetch=fetch_history, *, calendar=None):
    end = iso(feed.get("as_of"))
    if (not end or end < date(2027, 1, 1) or end != iso(portfolio.get("date"))
            or feed.get("is_sample") is not False):
        return
    # On a closed day the next business day's decision is not due yet.
    # The rolling window is still anchored to the portfolio date.
    if calendar is None:
        last_session = end - timedelta(days=max(0, end.weekday() - 4))
    else:
        sessions = calendar.valid_days(start_date=end - timedelta(days=10), end_date=end)
        if not len(sessions):
            return
        last_session = sessions[-1].date()
    for symbol, row in (portfolio.get("fund") or {}).items():
        if symbol not in RULES or symbol in feed["instruments"]:
            continue
        if (row.get("fund_code", symbol) != symbol or row.get("currency", "JPY") != "JPY"
                or row.get("stale") or row.get("missing") or row.get("corporate_action_review")):
            continue
        try:
            feed["instruments"][symbol] = _instrument(symbol, year_start(end), end, fetch, last_session)
        except (OSError, ValueError, HTTPException):
            print(f"投信の分配履歴を確認できません: {symbol}", file=sys.stderr)
