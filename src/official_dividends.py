"""Explicit issuer-verified snapshot, not extrapolated or silently rolled forward.
HDV historical distributions use issuer's current-share basis (5:1 split).
SBI fund distributions per 10,000 units; not the underlying SCHD's USD payout.
"""
from src.portfolio_dividends import year_start
from datetime import date

AS_OF=date(2026,12,5)
HDV_SOURCE="https://www.ishares.com/us/products/239563/ISHARES-CORE-HIGH-DIVIDEND-ETF"
SBI_SOURCE="https://www.sbiam.co.jp/fund/report/sa_2024122003.html"
HDV=[("2025-12-16","2025-12-19",.250576),("2026-03-17","2026-03-20",.168592),
     ("2026-06-15","2026-06-18",.185049),("2026-07-15","2026-07-20",.087389),
     ("2026-08-19","2026-08-24",.104616),("2026-09-16","2026-09-21",.055959),
     ("2026-10-21","2026-10-26",.106319),("2026-11-18","2026-11-23",.064542)]
SBI=[("2025-12-29",90),("2026-03-30",95),("2026-06-29",90),("2026-09-28",95)]

def merge_verified_snapshot(feed):
    # Exact verified date only. A later run must retrieve a fresh issuer history.
    if feed.get("as_of")!=AS_OF.isoformat() or feed.get("is_sample") is not False:
        return feed
    common={"verified":True,"split_review":False,"period_start":year_start(AS_OF).isoformat(),"period_end":AS_OF.isoformat()}
    feed["schedule"]=[
        {"symbol":"HDV","ex_date":"2026-12-15","pay_date":"2026-12-18","status":"scheduled",
         "source":"https://www.ishares.com/us/literature/shareholder-letters/isharesandblackrocketfsdistributionschedule.pdf"},
        {"symbol":"8931224C","ex_date":"2026-12-28","pay_date":None,"status":"scheduled",
         "source":"https://www.sbiam.co.jp/fund/memo/sa_2024122003.html"}]
    feed["instruments"]["HDV"]={**common,"currency":"USD","unit_size":1,"source":HDV_SOURCE,
         "events":[{"ex_date":ex,"pay_date":pay,"amount":value} for ex,pay,value in HDV]}
    feed["instruments"]["8931224C"]={**common,"currency":"JPY","unit_size":10000,"source":SBI_SOURCE,
         "events":[{"ex_date":ex,"amount":value} for ex,value in SBI]}
    return feed
