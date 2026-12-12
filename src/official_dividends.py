"""Explicit issuer-verified snapshot, not extrapolated or silently rolled forward.
HDV historical distributions use issuer's current-share basis (5:1 split).
SBI fund distributions per 10,000 units; not the underlying SCHD's USD payout.
"""
from src.portfolio_dividends import year_start
from datetime import date

AS_OF=date(2026,12,5)
REVIEWED_AS_OF=date(2026,12,11)
HDV_SOURCE="https://www.ishares.com/us/products/239563/ISHARES-CORE-HIGH-DIVIDEND-ETF"
SBI_SOURCE="https://www.sbiam.co.jp/fund/report/sa_2024122003.html"
HDV=[("2025-12-16","2025-12-19",.250576),("2026-03-17","2026-03-20",.168592),
     ("2026-06-15","2026-06-18",.185049),("2026-07-15","2026-07-20",.087389),
     ("2026-08-19","2026-08-24",.104616),("2026-09-16","2026-09-21",.055959),
     ("2026-10-21","2026-10-26",.106319),("2026-11-18","2026-11-23",.064542)]
SBI=[("2025-12-29",90),("2026-03-30",95),("2026-06-29",90),("2026-09-28",95)]

# Manually checked public distribution facts, not a recurring scrape or an
# entitlement to redistribute vendor datasets. The verified period is fixed.
# The 2026-12-11 review confirmed that HDV and SBI histories below are unchanged.
ZERO_REVIEWED = {
    "FTNT": ("USD", "https://investor.fortinet.com/investor-faqs"),
    "29313233": ("JPY", "https://www.nam.co.jp/report/pdf2/y122308a-261125.pdf"),
    "89311199": ("JPY", "https://apl.wealthadvisor.jp/webasp/sbi_am/sp/basic/sa_2019092601.html"),
    "04311181": ("JPY", "https://www.daiwa-am.co.jp/funds/detail/3346/detail_top.html"),
    "79314186": ("JPY", "https://www.smd-am.co.jp/fund/179702/dividend/"),
    "89311265": ("JPY", "https://sbiam.co.jp/fund/memo/sa_2026052101.html"),
}
# SBI NASDAQ100 was launched on 2026-05-21, first settlement 2027-05-11.
# DRAM is deliberately absent: a blank issuer table cannot prove a zero payout.
# Independently checked issuer amounts retain full distribution precision.
USD_REVIEWED = {
    "VYM": ("https://advisors.vanguard.com/investments/products/vym/vanguard-high-dividend-yield-etf",
        [("2025-12-19","2025-12-23",.9474),("2026-03-20","2026-03-24",.8617),
         ("2026-06-18","2026-06-23",.9795),("2026-09-18","2026-09-22",.8869)]),
    "VTI": ("https://advisors.vanguard.com/investments/products/vti/vanguard-morningstar-total-stock-market-etf",
        [("2025-12-22","2025-12-24",.9508),("2026-03-27","2026-03-31",.9982),
         ("2026-06-26","2026-06-30",1.0437),("2026-09-28","2026-09-30",.9555)]),
    "QQQ": ("https://www.invesco.com/us/en/financial-products/etfs/invesco-qqq-trust-series-1.html",
        [("2025-12-22","2025-12-31",.79408),("2026-03-23","2026-03-27",.73282),
         ("2026-06-22","2026-07-10",.81349),("2026-09-21","2026-10-08",.75143)]),
}
def merge_verified_snapshot(feed):
    # Exact verified date only. A later run must retrieve a fresh issuer history.
    if feed.get("as_of") not in (AS_OF.isoformat(), REVIEWED_AS_OF.isoformat()) or feed.get("is_sample") is not False:
        return feed
    end=date.fromisoformat(feed["as_of"])
    common={"verified":True,"split_review":False,"period_start":year_start(end).isoformat(),"period_end":end.isoformat()}
    feed["schedule"]=[
        {"symbol":"HDV","ex_date":"2026-12-15","pay_date":"2026-12-18","status":"scheduled",
         "source":"https://www.ishares.com/us/literature/shareholder-letters/isharesandblackrocketfsdistributionschedule.pdf"},
        {"symbol":"8931224C","ex_date":"2026-12-28","pay_date":None,"status":"scheduled",
         "source":"https://www.sbiam.co.jp/fund/memo/sa_2024122003.html"}]
    feed["instruments"]["HDV"]={**common,"currency":"USD","unit_size":1,"source":HDV_SOURCE,
         "events":[{"ex_date":ex,"pay_date":pay,"amount":value} for ex,pay,value in HDV]}
    feed["instruments"]["8931224C"]={**common,"currency":"JPY","unit_size":10000,"source":SBI_SOURCE,
         "events":[{"ex_date":ex,"amount":value} for ex,value in SBI]}
    if end == REVIEWED_AS_OF:
        for symbol,(source,events) in USD_REVIEWED.items():
            feed["instruments"][symbol]={**common,"currency":"USD","unit_size":1,
                "source":source,"events":[{"ex_date":ex,"pay_date":pay,"amount":value}
                                        for ex,pay,value in events]}
        for symbol,(currency,source) in ZERO_REVIEWED.items():
            # A conflicting nonempty live history is not silently replaced.
            if feed["instruments"].get(symbol,{}).get("events"):
                continue
            feed["instruments"][symbol]={**common,"currency":currency,
                "unit_size":10000 if currency=="JPY" else 1,
                "source":source,"events":[],"zero_confirmed":True}
    return feed
