"""Mobile browser checks using synthetic balances, not actual user financial data.

Run: python scripts/check_asset_log_pro_mobile.py --app /path/to/built/app --out /path/to/evidence
Linux Playwright WebKit approximates Safari; it is not an iOS device or OS.
"""
from __future__ import annotations
import argparse
import functools
import http.server
import json
import shutil
import tempfile
import threading
import traceback
from datetime import datetime, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

FIXTURE = {
    "schema_version": 1, "date": "2026-12-05", "updated_at": datetime.now(timezone.utc).isoformat(),
    "total_jpy": 30_000_000, "complete": True, "status": "ok",
    "comparisons": {"day": {"base_date": "2026-12-04", "base_jpy": 29_900_000,
                            "change_jpy": 100_000, "change_pct": 0.33,
                            "gross_change_jpy": 100_000, "cash_flow_jpy": 0},
                    "week": None, "month": None, "ytd": None},
    "holdings": [{"category": "etf", "symbol": "TEST", "quantity": 31, "name": "検証専用の長い日本語ファンド名・米国株式投資信託",
                  "curr_jpy": 7_000_000, "change_pct": 0.33, "curr_date": "2026-12-04", "stale": False, "missing": False},
                 {"category":"fund","symbol":"04311181","quantity":123456,"name":"iFreeNEXT FANG+","curr_jpy":10_000_000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"etf","symbol":"QQQ","name":"QQQ","curr_jpy":3000000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"fund","symbol":"29313233","name":"ニッセイNASDAQ100","curr_jpy":1000000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"fund","symbol":"89311265","name":"SBI NASDAQ100","curr_jpy":1000000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"etf","symbol":"VTI","name":"VTI","curr_jpy":3000000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"etf","symbol":"VYM","name":"VYM","curr_jpy":2000000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"fund","symbol":"89311199","name":"SBI S&P500","curr_jpy":1000000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"etf","symbol":"HDV","name":"HDV","curr_jpy":1000000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"fund","symbol":"8931224C","name":"SBI SCHD","curr_jpy":500000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"fund","symbol":"79314186","name":"イノベーションAI","curr_jpy":494000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False},
                 {"category":"etf","symbol":"DRAM","name":"DRAM","curr_jpy":6000,"change_pct":0.1,"curr_date":"2026-12-04","stale":False,"missing":False}],
    "history": [{"date": "2026-12-03", "total_jpy": 29_000_000, "complete": True, "stale": False},
                {"date": "2026-12-04", "total_jpy": 29_900_000, "complete": True, "stale": False},
                {"date": "2026-12-05", "total_jpy": 30_000_000, "complete": True, "stale": False}],
    "direct_usd_per_yen_jpy": 150_000,
    "dividends": {"status":"partial","as_of":"2026-12-05","period_start":"2025-12-06",
       "years":{"rate":150,"fx_date":"2026-12-04","rows":[
           {"symbol":"TEST","totals":{"2024":1,"2025":1.25,"2026":1.1},
            "events":[{"ex_date":"2025-03-01","amount":0.5,"pay_date":None},
                      {"ex_date":"2025-09-01","amount":0.75,"pay_date":None}]}]},
       "covered_count":2,"holding_count":12,"coverage_pct":25,"covered_annual_jpy":3000,"annual_jpy":None,
       "rows":[{"symbol":"TEST","category":"etf","yield_pct":0.03,"annual_jpy":2100,"event_count":1,"latest_ex_date":"2026-06-01"},
               {"symbol":"8931224C","category":"fund","yield_pct":0.18,"annual_jpy":900,"event_count":1,"latest_ex_date":"2026-06-29"}],"monthly":[{"month":"2026-06","covered_jpy":3000}],"excluded":[{"symbol":"FUND","reason":"未取得"}]},
    "attribution": {"status":"complete","covered_count":1,"holding_count":1,"coverage_pct":100,
        "snapshot":{"base_date":"2026-12-04","date":"2026-12-05","gross_change_jpy":100000,"estimated_flow_jpy":0,"market_change_jpy":100000},
        "groups":[{"base_date":"2026-12-03","date":"2026-12-04","price_jpy":-200000,"fx_jpy":350000,"nav_jpy":0,"rounding_jpy":0,"change_jpy":150000,
                   "rows":[{"symbol":"TEST","change_jpy":150000}]}],"excluded":[]},
}
KEY = "asset-log-pro:private:encrypted:v1"
PASS = "synthetic-test-passphrase-2026"

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

def check_page(page, tab):
    page.locator(f'nav button[data-tab="{tab}"]').tap()
    expect(page.locator("#"+tab)).to_be_visible()
    expect(page.locator(f'nav button[data-tab="{tab}"]')).to_have_attribute("aria-current", "page")
    assert page.locator("main>section:visible").count() == 1
    width = page.evaluate("({scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth})")
    assert width["scroll"] <= width["client"] + 1, (tab, width)
    for button in page.locator("nav button").all():
        box = button.bounding_box()
        assert box and box["height"] >= 44 and box["width"] >= 44, (tab, box)

def check_purchase(page, source, sample, out, name, full):
    # The public prices and dates in this scenario are synthetic and internally consistent.
    check_page(page, "studio")
    before = page.locator("#replayPng").get_attribute("src")
    graphic = page.locator("#postGraphicPreview").get_attribute("src")
    check_page(page, "home")
    page.locator("#openPurchase").tap()
    expect(page.locator("#purchaseForm")).to_be_visible()
    page.locator("#buyBudget").fill("1,000,000")
    page.locator("#buySymbol").select_option("89311265")
    page.locator("#buyNav summary").tap()
    page.locator("#buyUnits").fill("６００，０００")
    page.locator("#buyPrice").fill("12000")
    expect(page.locator("#buyEstimate")).to_contain_text("720,000円")
    page.locator("#useEstimate").tap()
    page.locator("#buyApply").tap()
    expect(page.locator("#buySummary")).to_contain_text("30,720,000円")
    expect(page.locator("#buyApply")).to_be_disabled()
    expect(page.locator("#buyRemainder")).to_have_text("予算内の上限を入力")
    page.locator("#buyRemainder").tap()
    expect(page.locator("#buyAmount")).to_have_value("1000000")
    expect(page.locator("#buySummary")).to_contain_text("30,720,000円")
    page.locator("#buySymbol").select_option("VTI")
    expect(page.locator("#buyNav")).to_be_hidden()
    page.locator("#buyRemainder").tap()
    expect(page.locator("#buyAmount")).to_have_value("280000")
    page.locator("#buyApply").tap()
    expect(page.locator("#buySummary")).to_contain_text("予算残り 0円")
    expect(page.locator("#buyRows")).to_contain_text("16.67% → 18.45%")
    assert page.locator("#buyRows .purchase-row").count() == 10
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")
    page.locator("#buySummary").evaluate("el=>el.scrollIntoView({block:'start'})")
    page.screenshot(path=str(out / f"{name}-purchase.png"))
    page.locator('[data-purchase-mode="individual"]').tap()
    assert page.locator("#buyRows .purchase-row").count() == 12
    expect(page.locator("#buyRows")).to_contain_text("1,720,000円")
    if full:
        page.locator('[data-purchase-mode="grouped"]').tap()
        page.locator("#buyBudget").fill("2000000")
        page.locator("#buySymbol").select_option("QQQ")
        page.locator("#buyGoal summary").tap()
        page.locator("#buyWeight").fill("20")
        expect(page.locator("#buyRequired")).to_contain_text("600,000円")
        page.locator("#useRequired").tap()
        page.locator("#buyApply").tap()
        expect(page.locator("#buyRows")).to_contain_text("16.67% → 20.00%")
        page.locator("#buyAmount").fill("500000")
        page.locator("#buyApply").tap()
        expect(page.locator("#buySummary")).to_contain_text("31,500,000円")
        page.locator("#buyBudget").fill("1499999")
        expect(page.locator("#buyRows")).to_be_empty()
        expect(page.locator("#buyPending")).to_contain_text("予算を超え")
        page.locator('button[aria-label="QQQの試算を取消"]').tap()
        expect(page.locator("#buySummary")).to_contain_text("31,000,000円")
        page.locator("#buyAmount").fill("987654321")
        expect(page.locator("#buyApply")).to_be_disabled()
        check_page(page, "home")
        expect(page.locator("#total")).to_have_text("30,000,000円")
        check_page(page, "studio")
        assert before and before == page.locator("#replayPng").get_attribute("src")
        assert graphic and graphic == page.locator("#postGraphicPreview").get_attribute("src")
        check_page(page, "settings")
        page.locator("#lock").tap()
        for field in ("buyBudget", "buyAmount", "buyUnits", "buyPrice", "buyWeight"):
            expect(page.locator("#"+field)).to_have_value("")
        expect(page.locator("#buyList")).to_be_empty()
        check_page(page, "plan")
        page.locator("#buyAmount").fill("123456")
        page.locator("#buyApply").tap()
    source.write_text(json.dumps({**sample, "updated_at": datetime.now(timezone.utc).isoformat()}), encoding="utf-8")
    page.locator("#refresh").tap()
    expect(page.locator("#buyList")).to_be_empty()
    expect(page.locator("#buyAmount")).to_have_value("")
    check_page(page, "studio")


def check_replay(page, source, out, name, full):
    from datetime import timedelta
    today = (datetime.now(timezone.utc) + timedelta(hours=9)).date()
    totals = [29_950_000, 30_100_000, 29_900_000, 30_200_000, None, 29_990_000, 30_000_000, 30_000_000]
    history = [dict(date=str(today - timedelta(days=7-i)), total_jpy=v, complete=True, stale=False)
               for i, v in enumerate(totals) if v is not None]
    sample = {**FIXTURE, 'history': history, 'date': str(today), 'comparisons': {}, 'attribution': None}
    sample['holdings'] = [{**row, 'curr_date': str(today - timedelta(days=1))} for row in FIXTURE['holdings']]
    source.write_text(json.dumps(sample), encoding="utf-8")
    page.locator("#refresh").tap()
    check_page(page, "home")
    expect(page.locator("#asof")).to_contain_text(str(today))
    page.locator("#openReplay").tap()
    page.locator('[data-replay-period="7"]').tap()
    expect(page.locator("#replayNote")).to_contain_text("比較可 5日")
    expect(page.locator("#replayDelta")).to_contain_text("前暦日差 0円")
    page.locator("#replayBack").tap()
    expect(page.locator("#replayDelta")).to_contain_text("+10,000円")
    page.locator('[data-replay-jump="worst"]').tap()
    expect(page.locator("#replayDelta")).to_contain_text("-200,000円")
    page.locator('[data-replay-jump="peak"]').tap()
    expect(page.locator("#replayBalance")).to_have_text("30,200,000円")
    page.locator("#replayNext").tap()
    expect(page.locator("#replayBalance")).to_have_text("記録なし")
    page.locator('[data-replay-mode="quiz"]').tap()
    expect(page.locator("#replayCaption")).to_contain_text("何日")
    expect(page.locator("#replayPng")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")
    page.locator('[data-replay-mode="answer"]').tap()
    expect(page.locator("#replayCaption")).to_contain_text("増加3日、減少1日、同額1日")
    img = page.locator("#replayPng")
    img.screenshot(path=str(out / f"{name}-replay-answer.png"))
    if full:
        png = img.get_attribute("src")
        check_page(page, "plan")
        page.locator("#gross").fill("9876.54")
        check_page(page, "studio")
        assert png == img.get_attribute("src")
        with page.expect_download() as event:
            page.locator("#replaySave").tap()
        blob = event.value.path().read_bytes()
        assert blob[:8] == bytes.fromhex("89504e470d0a1a0a")
        assert (int.from_bytes(blob[16:20],"big"), int.from_bytes(blob[20:24],"big")) == (1080,1350)
        # Prior mocks do not survive navigation. Never write the tester's OS clipboard.
        page.evaluate("""Object.defineProperty(navigator,'clipboard',{configurable:true,
            value:{writeText:async s=>{window.replayCopied=s}}})""")
        page.locator("#replayCopy").tap()
        expect(page.locator("#replayStatus")).to_contain_text("コピーしました")
        assert page.evaluate("window.replayCopied") == page.locator("#replayCaption").text_content()
        page.evaluate("() => { navigator.clipboard.writeText = async()=>{throw Error('denied')} }")
        page.locator("#replayCopy").tap()
        expect(page.locator("#replayStatus")).to_contain_text("手動でコピー")
        assert page.evaluate("getSelection().toString()") == page.locator("#replayCaption").text_content()
    check_purchase(page, source, sample, out, name, full)
    source.write_text(json.dumps({**sample, "status": "degraded"}), encoding="utf-8")
    page.locator("#refresh").tap()
    expect(img).to_be_hidden()
    assert img.get_attribute("src") is None
    expect(page.locator("#replayCaption")).to_be_empty()
    expect(page.locator("#replaySave")).to_be_disabled()
    expect(page.locator("#replayCopy")).to_be_disabled()


def run(browser_type, name, device, url, out, source, full=False):
    browser = browser_type.launch()
    context = browser.new_context(**device)
    page = context.new_page()
    errors, outbound = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: outbound.append((r.method, r.url, r.post_data or "")))
    page.on("dialog", lambda d: d.accept())
    page.set_default_timeout(15000)
    page.goto(url)
    expect(page.locator("#total")).to_have_text("30,000,000円")
    expect(page.locator("#day")).to_contain_text("+100,000円")
    expect(page.locator("#asof")).to_contain_text("資産記録日 2026-12-05")
    expect(page.locator("#homeComparisons")).to_contain_text("未確認")
    expect(page.locator("#brief")).to_contain_text("30,000,000円")
    expect(page.locator("#brief")).to_contain_text("概算拠出調整後")
    expect(page.locator("#brief")).to_contain_text("上位商品区分の集中度")
    check_page(page,"analysis")
    page.locator("#lifeMonth").evaluate("(el)=>{el.value='2026-12';el.dispatchEvent(new Event('input'))}")
    expect(page.locator("#lifeDates")).to_contain_text("SBI 入金目安")
    page.locator("#lifeBroker").select_option("rakuten")
    expect(page.locator("#lifeDates")).to_contain_text("楽天 反映目安")
    page.locator("#lifeNext").tap()
    expect(page.locator("#lifeDates")).to_contain_text("QQQ")
    page.locator("#incomeCard summary").filter(has_text="増配率と受取額").tap()
    expect(page.locator("#lifeGrowth")).to_contain_text("+7.55%")
    page.locator("#lifeGrowth").screenshot(path=str(out / f"{name}-growth.png"))
    page.locator("#incomeCard summary").filter(has_text="増配率と受取額").tap()
    check_page(page,"plan")
    for key,val in dict(self=1234,partner=456,cash=45,locked=60,value=3000,
                        balance=1200,age=41,ownPay=51,partnerPay=21,cost=19,
                        work=24,laterPay=24).items():
        page.locator("#life-"+key).fill(str(val))
    expect(page.locator("#familyPlan")).to_contain_text("34,900,000円")
    expect(page.locator("#familyPlan")).to_contain_text("3億円に初到達")
    page.locator("#familyPlan input[type=checkbox]").check()
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")
    page.locator("#familyPlan").screenshot(path=str(out / f"{name}-family.png"))
    check_page(page,"settings")
    page.locator("#lock").tap()
    expect(page.locator("#life-partner")).to_have_value("")
    expect(page.locator("#familyPlan")).not_to_contain_text("34,900,000円")
    check_page(page,"home")
    page.locator("#openShareLab").tap()
    expect(page.locator("#shareLab")).to_be_visible()
    page.locator("#labWage").fill("2000")
    expect(page.locator("#labLabor")).to_contain_text("50.00")
    page.locator("#shareLab summary").nth(6).tap()
    page.locator("#labSpend").fill("50000")
    page.locator("#labRate").fill("0")
    expect(page.locator("#labFuture")).to_contain_text("12,000,000円")
    page.locator('nav button[data-tab="settings"]').tap()
    page.locator("#lock").tap()
    expect(page.locator("#labWage")).to_have_value("")
    expect(page.locator("#labSpend")).to_have_value("")
    page.locator('nav button[data-tab="home"]').tap()
    assert page.locator("#chart line").count() == 5
    expect(page.locator("#historyStats")).to_contain_text("+1,000,000円")
    page.locator("[data-history-days=\"7\"]").tap()
    expect(page.locator("[data-history-days=\"7\"]")).to_have_attribute("aria-pressed","true")
    expect(page.locator("#chartCaption")).to_contain_text("3件の記録")
    page.locator("[data-history-days=\"all\"]").tap()
    expect(page.locator("[data-history-days=\"all\"]")).to_have_attribute("aria-pressed","true")
    page.locator("[data-history-days=\"90\"]").tap()
    expect(page.locator("#allocationChart .viz-donut")).to_be_visible()
    expect(page.locator("#allocationChart .viz-legend")).to_contain_text("FANG+")
    expect(page.locator("#allocationChart .viz-legend")).not_to_contain_text("04311181")
    expect(page.locator("#allocationChart .viz-legend")).to_contain_text("NASDAQ100")
    expect(page.locator("#allocationChart .viz-legend")).to_contain_text("16.7%")
    expect(page.locator("#allocationChart .viz-legend")).not_to_contain_text("その他")
    assert page.locator("#allocationChart .viz-legend-row").count()==10
    page.locator("[data-allocation-mode=\"individual\"]").tap()
    assert page.locator("#allocationChart .viz-legend-row").count()==12
    expect(page.locator("#allocationChart .viz-legend")).to_contain_text("QQQ")
    page.locator("[data-allocation-mode=\"grouped\"]").tap()
    assert page.locator("#allocationChart .viz-legend-row").count()==10
    expect(page.locator("#allocationChart .viz-legend")).to_contain_text("DRAM")
    expect(page.locator("#allocationChart .viz-legend")).to_contain_text("0.02%")
    page.locator("#allocationChart details summary").tap()
    expect(page.locator("#allocationChart details")).to_contain_text("QQQ")
    expect(page.locator("#allocationChart details")).to_contain_text("NASDAQ100（ニッセイ）")
    expect(page.locator("#allocationChart details")).to_contain_text("NASDAQ100（SBI）")
    page.locator("#allocationChart details summary").tap()
    assert page.locator("#goals .viz-ring").count()==3
    expect(page.locator("#goals .viz-ring svg").first).to_have_attribute("aria-label","1億円：30.0%")
    assert page.locator("#homeIncomeGoals .viz-ring").count()==3
    expect(page.locator("#dividendHome")).to_contain_text("3,000円")
    expect(page.locator("#dividendHome .line").filter(has_text="うち投信分配金")).to_contain_text("900円")
    expect(page.locator("#dividendHome")).to_contain_text("一部のみ取得")
    page.locator("#openAnnual").tap()
    expect(page.locator("#annualCard")).to_be_visible()
    expect(page.locator("#distributionYear")).to_have_value("2025")
    instrument=page.locator('#annualReport [data-symbol="TEST"]')
    expect(instrument).to_contain_text("+25.00%")
    expect(instrument).to_contain_text("5,812円")
    if full:
        page.locator("#balanceEditor summary").tap()
        for d, quantity in [("2025-01-01","10"),("2025-08-01","20")]:
            page.locator("#balanceSymbol").select_option("TEST")
            page.locator("#balanceDate").fill(d)
            page.locator("#balanceQuantity").fill(quantity)
            page.locator("#balanceSave").tap()
        expect(page.locator("#balanceList .balance-entry")).to_have_count(2)
        page.locator("#balanceEditor summary").tap()
        instrument.locator("summary").tap()
        expect(instrument).to_contain_text("3,000円")
        expect(instrument).to_contain_text("10株")
        expect(instrument).to_contain_text("20株")
        instrument.screenshot(path=str(out / f"{name}-annual.png"))
        page.locator("#distributionYear").select_option("2026")
        expect(instrument.locator("summary")).to_contain_text("年途中")
        page.locator("#distributionYear").select_option("2025")
        instrument.locator("summary").tap()
    check_page(page,"home")
    page.locator("#openHoldings").tap()
    expect(page.locator("#holdingSummary")).to_contain_text("30,000,000円")
    expect(page.locator("#holdings .holding-row")).to_have_count(12)
    expect(page.locator("#holdings")).to_contain_text("数量未確認")
    page.locator('[data-holding-kind="fund"]').tap()
    expect(page.locator("#holdings")).to_contain_text("123,456口")
    expect(page.locator("#holdings")).not_to_contain_text("31株")
    expect(page.locator("#holdingSummary")).to_contain_text("13,994,000円")
    page.locator('[data-holding-kind="etf"]').tap()
    expect(page.locator("#holdings")).to_contain_text("31株")
    expect(page.locator("#holdingSummary")).to_contain_text("16,006,000円")
    page.locator('[data-holding-kind="stocks"]').tap()
    expect(page.locator("#holdingSummary")).to_contain_text("該当銘柄なし")
    page.locator('[data-holding-kind="all"]').tap()
    expect(page.locator("#holdings .holding-row")).to_have_count(12)
    page.screenshot(path=str(out / f"{name}-holdings.png"))
    for tab in ["home", "analysis", "plan", "studio", "settings"]:
        check_page(page, tab)
        # WebKit caps bitmaps at 32767 device pixels. Keep the full page and
        # original emulated screen density, exporting only the image at CSS scale.
        size = page.evaluate("({w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight,d:devicePixelRatio})")
        tile = int(30000 / size["d"])
        if size["h"] <= tile:
            page.screenshot(path=str(out / f"{name}-{tab}.png"), full_page=True)
        else:
            for y in range(0, size["h"], tile):
                suffix = f"-{y}" if y else ""
                page.screenshot(path=str(out / f"{name}-{tab}{suffix}.png"), full_page=True, scale="css",
                                clip=dict(x=0, y=y, width=size["w"], height=min(tile, size["h"]-y)))
    if full:
        check_page(page,"home")
        expect(page.locator("#dcHomeBalance")).to_have_text("未登録・要確認")
        page.locator("#openDc").tap()
        expect(page.locator("#plan")).to_be_visible()
        expect(page.locator("#dcDetails")).to_have_attribute("open","")
        page.locator("#dcDetails summary").tap()
        check_page(page,"home")
        page.locator("#openDividends").tap()
        expect(page.locator("#analysis")).to_be_visible()
        expect(page.locator("#riskConcentration")).to_contain_text("上位3区分")
        expect(page.locator("#riskDrawdown")).to_contain_text("0.00%")
        expect(page.locator("#riskDrawdown .viz-svg")).to_be_visible()
        page.locator("[data-risk-days=\"30\"]").tap()
        expect(page.locator("[data-risk-days=\"30\"]")).to_have_attribute("aria-pressed","true")
        expect(page.locator("#dividendDetailCard")).to_be_visible()
        expect(page.locator("#dividendSummary")).to_contain_text("権利落ち月別")
        expect(page.locator("#dividendSummary .viz-donut")).to_be_visible()
        expect(page.locator("#holdings")).to_contain_text("FANG+")
        expect(page.locator("#holdings")).not_to_contain_text("04311181")
        expect(page.locator("#dividendSummary svg[aria-label=\"権利落ち月別の配当参考額\"]")).to_be_visible()
        check_page(page, "analysis")
        expect(page.locator("#snapshotBridge")).to_contain_text("+100,000円")
        expect(page.locator("#quoteAttribution")).to_contain_text("+150,000円")
        expect(page.locator("#quoteAttribution")).to_contain_text("-200,000円")
        page.locator("#quoteAttribution summary").first.tap()
        expect(page.locator("#quoteAttribution details")).to_contain_text("TEST")
        expect(page.locator("#dividendSummary")).to_contain_text("3,000円")
        expect(page.locator("#dividendSummary .line").filter(has_text="投信・SBI SCHD")).to_contain_text("900円")
        expect(page.locator("#dividendSummary")).to_contain_text("投信は決算月")
        expect(page.locator("#dividendSummary")).to_contain_text("全体の年間配当額ではありません")
        expect(page.locator("#dividendSummary .line").first).to_contain_text("未確認")
        page.locator("#receiptDate").fill("2024-07-12")
        page.locator("#receiptSymbol").fill("GROSS")
        page.locator("#receiptGross").fill("8765")
        page.locator("#addReceipt").tap()
        expect(page.locator("#incomeActual")).to_contain_text("8,765円")
        expect(page.locator("#incomeActual")).to_contain_text("未確認")
        receipt_toggle = page.locator("details:has(> #incomeReceipts) > summary")
        receipt_toggle.tap()
        expect(page.locator("#incomeReceipts")).to_contain_text("8,765円")
        page.locator("#incomeReceipts button").first.tap()
        expect(page.locator("#incomeReceipts button")).to_have_count(0)
        receipt_toggle.tap()
        page.locator("#receiptDate").fill("2025-12-01")
        page.locator("#receiptSymbol").fill("TEST")
        page.locator("#receiptGross").fill("1000")
        page.locator("#receiptNet").fill("900")
        page.locator("#addReceipt").tap()
        page.locator("#incomeYear").fill("2025")
        expect(page.locator("#incomeActual")).to_contain_text("900円")
        by_symbol=page.locator("#incomeBySymbol")
        expect(by_symbol.locator('[data-symbol="TEST"]')).to_contain_text("900円")
        expect(by_symbol.locator('[data-symbol="TEST"]')).to_contain_text("1,000円")
        monthly=page.locator("#incomeMonthly")
        expect(monthly.locator("[data-month]")).to_have_count(12)
        expect(monthly.locator('[data-month="12"]')).to_contain_text("900円")
        expect(monthly.locator('[data-month="12"]')).to_contain_text("1,000円")
        expect(monthly.locator('[data-month="12"] progress')).to_have_attribute("aria-label","12月の記録済み税引後配当")
        expect(monthly.locator('[data-month="01"]')).to_contain_text("未記録")
        expect(monthly.locator('[data-month="01"] progress')).to_have_count(0)
        page.locator("#incomeYear").fill("2024")
        expect(by_symbol).to_contain_text("受取記録なし")
        expect(by_symbol.locator("[data-symbol]")).to_have_count(0)
        expect(monthly.locator('[data-month="12"]')).to_contain_text("未記録")
        page.locator("#incomeYear").fill("2025")
        expect(monthly.locator('[data-month="12"]')).to_contain_text("900円")
        expect(page.locator("#incomeGrowth")).to_contain_text("2025年")
        page.locator("#scheduleSymbol").fill("TEST")
        page.locator("#schedulePay").fill("2027-01-15")
        page.locator("#addSchedule").tap()
        expect(page.locator("#privateCalendar")).to_contain_text("2027-01-15")
        page.locator("#useLedger").tap()
        expect(page.locator("#simIncome")).to_have_value("900")
        expect(page.locator("#incomeProjection")).to_contain_text("20年後・再投資なし")
        page.locator("#simIncome").fill("100000")
        expect(page.locator("#incomeProjection")).to_contain_text("127,628円")
        expect(page.locator("#incomeProjection .viz-svg")).to_be_visible()
        expect(page.locator("#incomeGrowth .viz-svg")).to_be_visible()
        check_page(page, "plan")
        page.locator("#asset0").fill("1234.56")
        expect(page.locator("#privateTotal")).to_have_text("算出保留")
        expect(page.locator("#privateCoverage")).to_contain_text("公開投資資産のみ：30,000,000円")
        expect(page.locator("#privateCoverage")).to_contain_text("重複確認が必要")
        page.locator("#verified").check()
        expect(page.locator("#privateTotal")).to_have_text("42,345,600円")
        page.locator("#asset0").fill("100")
        expect(page.locator("#verified")).not_to_be_checked()
        page.locator("#verified").check()
        expect(page.locator("#privateTotal")).to_have_text("31,000,000円")
        page.locator("#asset1").fill("-1")
        page.locator("#verified").check()
        expect(page.locator("#privateTotal")).to_have_text("算出保留")
        expect(page.locator("#privateCoverage")).to_contain_text("入力エラー")
        page.locator("#asset1").fill("")
        page.locator("#verified").check()
        # Synthetic DC inputs: the canonical asset4 is counted only once.
        page.locator('summary').filter(has_text="企業型DC：円単位で入力").tap()
        page.locator("#dcYen").fill("1234567")
        page.locator("#applyDcYen").tap()
        expect(page.locator("#asset4")).to_have_value("123.4567")
        expect(page.locator("#dcBalance")).to_have_text("1,234,567円")
        expect(page.locator("#verified")).not_to_be_checked()
        page.locator("#verified").check()
        expect(page.locator("#privateTotal")).to_have_text("32,234,567円")
        page.locator("#dcCost").fill("1200000")
        page.locator("#dcFee").fill("0.1")
        expect(page.locator("#dcMetrics")).to_contain_text("+34,567円")
        expect(page.locator("#dcMetrics")).to_contain_text("1,235円")
        check_page(page,"home")
        expect(page.locator("#dcHomeBalance")).to_have_text("1,234,567円")
        expect(page.locator("#dcHomeMetrics")).to_contain_text("+34,567円")
        expect(page.locator("#dcHomeMetrics")).to_contain_text("1,235円")
        expect(page.locator("#total")).to_have_text("30,000,000円")
        page.locator("#openDc").tap()
        page.locator("#asset4").fill("")
        expect(page.locator("#dcCost")).to_have_value("")
        expect(page.locator("#dcFee")).to_have_value("")
        page.locator("#verified").check()
        expect(page.locator("#privateTotal")).to_have_text("31,000,000円")
        page.locator("#gross").fill("2345.67")
        page.locator("#net").fill("1400")
        page.locator("#expenses").fill("800")
        expect(page.locator("#capacity")).to_contain_text("600万円")
        page.locator("#applyCapacity").tap()
        expect(page.locator("#annual")).to_have_value("600")
        page.locator("#rate").fill("0")
        expect(page.locator("#projection")).to_contain_text("12年後")
        expect(page.locator("#projection")).to_contain_text("29年後")
        expect(page.locator("#projection")).to_contain_text("45年後")
        expect(page.locator("#projection")).to_contain_text("目標別の必要月額")
        expect(page.locator("#projection")).to_contain_text("10年で1億円")
        page.locator("#rate").fill("31")
        expect(page.locator("#projection")).to_contain_text("有効な開始資産")
        page.locator("#rate").fill("0")
        page.locator("#net").fill("3000")
        expect(page.locator("#applyCapacity")).to_be_disabled()
        page.locator("#net").fill("1400")
        # Public graphic must exclude private input and be a real 1200x675 PNG.
        check_page(page, "studio")
        expect(page.locator("#postGraphicPreview")).to_be_visible()
        expect(page.locator("#savePostGraphic")).to_be_enabled()
        graphic=page.locator("#postGraphicPreview").get_attribute("src")
        assert graphic.startswith("data:image/png;base64,")
        assert page.locator("#postGraphicPreview").evaluate("(e)=>e.naturalWidth===1200&&e.naturalHeight===675")
        with page.expect_download(timeout=15000) as image_download:
            page.locator("#savePostGraphic").tap()
        image_file=image_download.value
        assert image_file.suggested_filename=="asset-log-pro-2026-12-05.png"
        png=image_file.path().read_bytes()
        assert png[:8]==bytes.fromhex("89504e470d0a1a0a")
        assert int.from_bytes(png[16:20],"big")==1200 and int.from_bytes(png[20:24],"big")==675
        check_page(page, "plan")
        original_gross=page.locator("#gross").input_value()
        page.locator("#gross").fill("7777")
        check_page(page, "studio")
        assert page.locator("#postGraphicPreview").get_attribute("src")==graphic
        check_page(page, "plan")
        page.locator("#gross").fill(original_gross)
        check_page(page, "studio")
        # Deliberately fail Clipboard API; verify selectable fallback, not OS clipboard.
        page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('test denied'))}})")
        page.locator("#copyAI").tap()
        expect(page.locator("#aiManual")).to_be_visible()
        text = page.locator("#aiManual").input_value()
        assert "30000000" in text and "2345.67" not in text and "passphrase" not in text
        assert "concentration" in text and "売買推奨" in text
        check_page(page, "settings")
        page.locator("#passphrase").fill(PASS)
        page.locator("#save").tap()
        expect(page.locator("#storageStatus")).to_contain_text("暗号化して")
        encrypted = page.evaluate("(key)=>localStorage.getItem(key)", KEY)
        assert encrypted and all(secret not in encrypted for secret in ["2345.67",PASS,"2027-01-15"])
        assert set(json.loads(encrypted)) == {"v","salt","iv","data"}
        with page.expect_download(timeout=15000) as downloaded:
            page.locator("#exportBackup").tap()
        saved_file=downloaded.value
        assert saved_file.suggested_filename=="asset-log-pro-encrypted-backup.json"
        backup_bytes=saved_file.path().read_bytes()
        assert json.loads(backup_bytes)==json.loads(encrypted)
        assert b"2345.67" not in backup_bytes and PASS.encode() not in backup_bytes
        check_page(page,"home")
        page.locator("#openDc").tap()
        page.locator("#dcYen").fill("1234567")
        page.locator("#applyDcYen").tap()
        page.locator("#dcCost").fill("1200000")
        page.locator("#dcFee").fill("0.1")
        check_page(page,"home")
        expect(page.locator("#dcHomeBalance")).to_have_text("1,234,567円")
        expect(page.locator("#dcHomeMetrics")).to_contain_text("+34,567円")
        expect(page.locator("#dcHomeMetrics")).to_contain_text("1,235円")
        check_page(page,"settings")
        page.locator("#lock").tap()
        check_page(page,"home")
        expect(page.locator("#dcHomeBalance")).to_have_text("未登録・要確認")
        expect(page.locator("#dcHomeMetrics")).not_to_contain_text("34,567円")
        expect(page.locator("#dcHomeMetrics")).not_to_contain_text("1,235円")
        check_page(page, "plan")
        expect(page.locator("#gross")).to_have_value("")
        check_page(page, "settings")
        page.locator("#passphrase").fill("incorrect-passphrase-123")
        page.locator("#unlock").tap()
        expect(page.locator("#storageStatus")).to_contain_text("失敗")
        page.locator("#passphrase").fill(PASS)
        page.locator("#unlock").tap()
        expect(page.locator("#storageStatus")).to_have_text("復元しました。")
        check_page(page, "plan")
        expect(page.locator("#gross")).to_have_value("2345.67")
        expect(page.locator("#annual")).to_have_value("600")
        check_page(page,"analysis")
        expect(page.locator("#privateCalendar")).to_contain_text("2027-01-15")
        expect(page.locator("#incomeGrowth")).to_contain_text("900円")
        expect(page.locator("#balanceList .balance-entry")).to_have_count(2)
        page.reload()
        expect(page.locator("#total")).to_have_text("30,000,000円")
        check_page(page, "plan")
        expect(page.locator("#gross")).to_have_value("")
        check_page(page, "settings")
        page.locator("#passphrase").fill(PASS)
        page.locator("#unlock").tap()
        expect(page.locator("#storageStatus")).to_have_text("復元しました。")
        page.locator("#clear").tap()
        expect(page.locator("#storageStatus")).to_have_text("消去しました。")
        assert page.evaluate("(key)=>localStorage.getItem(key)", KEY) is None
        # Restore after local storage deletion, with wrong password and corrupted file first.
        def choose_backup(content):
            page.locator("#backupFile").set_input_files({"name":"backup.json","mimeType":"application/json","buffer":content})
        choose_backup(b'{"salary":"2345.67"}')
        page.locator("#passphrase").fill(PASS)
        page.locator("#importBackup").tap()
        expect(page.locator("#backupStatus")).to_contain_text("失敗")
        assert page.evaluate("(key)=>localStorage.getItem(key)", KEY) is None
        choose_backup(backup_bytes)
        page.locator("#passphrase").fill("incorrect-passphrase-123")
        page.locator("#importBackup").tap()
        expect(page.locator("#backupStatus")).to_contain_text("失敗")
        assert page.evaluate("(key)=>localStorage.getItem(key)", KEY) is None
        page.locator("#passphrase").fill(PASS)
        page.locator("#importBackup").tap()
        expect(page.locator("#backupStatus")).to_contain_text("バックアップから復元しました")
        assert json.loads(page.evaluate("(key)=>localStorage.getItem(key)", KEY))==json.loads(encrypted)
        check_page(page,"plan")
        expect(page.locator("#gross")).to_have_value("2345.67")
        expect(page.locator("#verified")).not_to_be_checked()
        check_page(page,"settings")
        # A failed import must preserve the existing record.
        choose_backup(b'{}')
        page.locator("#passphrase").fill(PASS)
        page.locator("#importBackup").tap()
        expect(page.locator("#backupStatus")).to_contain_text("失敗")
        assert json.loads(page.evaluate("(key)=>localStorage.getItem(key)", KEY))==json.loads(encrypted)
        page.locator("#clear").tap()
        assert page.evaluate("(key)=>localStorage.getItem(key)", KEY) is None
        # Synthetic lookthrough: malformed optional data must not erase the public total.
        row={"ticker":"TEST","company_key":"TEST","amount_jpy":30000000,"via":[{"symbol":"TEST","amount_jpy":30000000}]}
        report={"schema_version":1,"is_sample":False,"date":FIXTURE["date"],"total_jpy":30000000,
                "covered_jpy":30000000,"uncovered_jpy":0,"unresolved_jpy":0,"excluded_jpy":0,
                "status":"ready","mixed_price_dates":False,"positions":[row],"sources":{"TEST":{"as_of":FIXTURE["date"],"proxy":None}},
                "overlap":{"company_top30":[row],"overlap_top30":[],"overlap_amount_jpy":0,
                "sector_overlap":[{"name":"情報技術","amount_jpy":30000000,"overlap_jpy":0}],"product_pairs":[]}}
        source.write_text(json.dumps({**FIXTURE,"lookthrough":report},ensure_ascii=False),encoding="utf-8")
        page.locator("#refresh").tap()
        check_page(page,"analysis")
        # Deferred UI must stay absent even when optional input is ready, partial or malformed.
        expect(page.locator("#lookthroughCard")).to_have_count(0)
        expect(page.locator("#companyExposureChart")).to_have_count(0)
        expect(page.locator("#total")).to_have_text("30,000,000円")
        for optional in (None, {"status":"unavailable"}, {"overlap":[None]}):
            source.write_text(json.dumps({**FIXTURE,"lookthrough":optional},ensure_ascii=False),encoding="utf-8")
            page.locator("#refresh").tap()
            expect(page.locator("#lookthroughCard")).to_have_count(0)
            expect(page.locator("#total")).to_have_text("30,000,000円")
        # Valid snapshot, but no usable dividend rows: preserve diagnostics.
        source.write_text(json.dumps({**FIXTURE,"dividends":{"status":"unavailable","rows":[],"excluded":[{"symbol":"TEST","reason":"期間欠損"}]}},ensure_ascii=False),encoding="utf-8")
        page.locator("#refresh").tap()
        check_page(page,"analysis")
        expect(page.locator("#dividendSummary")).to_contain_text("期間欠損")
        expect(page.locator("#dividendSummary")).to_contain_text("未算出")
        # Expire a valid preview without refresh or navigation.
        from datetime import datetime, timezone, timedelta
        near=(datetime.now(timezone.utc)-timedelta(days=4)+timedelta(seconds=8)).isoformat()
        source.write_text(json.dumps({**FIXTURE,"updated_at":near},ensure_ascii=False),encoding="utf-8")
        page.locator("#refresh").tap()
        check_page(page,"studio")
        expect(page.locator("#postGraphicPreview")).to_be_visible()
        expect(page.locator("#postGraphicPreview")).to_be_hidden(timeout=15000)
        expect(page.locator("#savePostGraphic")).to_be_disabled()
        assert page.locator("#postGraphicPreview").get_attribute("src") is None
        # Serve changed JSON through actual HTTP rather than route interception:
        # service workers can bypass page.route in browser automation.
        for patch, quality in [
            ({"complete": False, "total_jpy": None}, "価格不足"),
            ({"status": "degraded"}, "旧価格等"),
            ({"updated_at": "2000-01-01T00:00:00Z"}, "更新日時が古い"),
        ]:
            source.write_text(json.dumps({**FIXTURE, **patch}, ensure_ascii=False), encoding="utf-8")
            page.locator("#refresh").tap()
            expect(page.locator("#status")).to_have_text("データ要確認", timeout=15000)
            check_page(page, "home")
            expect(page.locator("#quality")).to_contain_text(quality)
            expect(page.locator("#total")).to_have_text("算出保留")
            assert page.locator("#allocationChart .viz-donut").count()==0
            expect(page.locator("#goals .viz-ring svg").first).to_have_attribute("aria-label","1億円：未算出")
            check_page(page, "analysis")
            expect(page.locator("#quoteAttribution")).to_contain_text("不足")
            expect(page.locator("#dividendSummary")).to_contain_text("未算出")
            check_page(page, "studio")
            expect(page.locator("#copyPost")).to_be_disabled()
            expect(page.locator("#savePostGraphic")).to_be_disabled()
            expect(page.locator("#postGraphicPreview")).to_be_hidden()
        source.unlink()
        page.locator("#refresh").tap()
        expect(page.locator("#status")).to_have_text("取得失敗・要確認", timeout=15000)
        source.write_text(json.dumps(FIXTURE, ensure_ascii=False), encoding="utf-8")
        page.locator("#refresh").tap()
        expect(page.locator("#status")).to_have_text("公開データを反映", timeout=15000)
        # Confirm manifest and icons; iOS Home Screen installation requires a real device.
        manifest=page.request.get(url+"manifest.webmanifest").json()
        assert manifest["display"]=="standalone"
        for icon in ["apple-touch-icon.png","icon-192.png","icon-512.png"]:
            response=page.request.get(url+icon)
            assert response.ok and response.body().startswith(b"\x89PNG\r\n\x1a\n")
        page.wait_for_function("!!navigator.serviceWorker?.controller", timeout=20000)
        cached=page.evaluate("""async()=>{const keys=await caches.keys();const entries=await Promise.all(keys.filter(k=>k.startsWith('asset-log-pro-shell-')).map(async k=>(await (await caches.open(k)).keys()).map(r=>r.url)));return entries.flat()}""")
        assert any(x.endswith("/app.js") for x in cached) and not any("/data/" in x for x in cached)
        # Chromium offline reload exercises service-worker response; real iOS offline
        # behavior must still be checked on a device.
        if browser_type.name=="chromium":
            context.set_offline(True)
            page.reload(wait_until="domcontentloaded")
            expect(page.locator("#status")).to_have_text("取得失敗・要確認")
            check_page(page,"plan")
            expect(page.locator("#privateTotal")).to_have_text("算出保留")
            context.set_offline(False)
            page.locator("#refresh").tap()
            expect(page.locator("#status")).to_have_text("公開データを反映")
        # No private values in requests, and no write requests.
        assert all(m=="GET" and "2345.67" not in u+b and PASS not in u+b and "2027-01-15" not in u+b for m,u,b in outbound), outbound
        assert not errors, errors
    check_replay(page, source, out, name, full)
    assert all(m == "GET" and "9876.54" not in u+b and "987654321" not in u+b for m,u,b in outbound)
    assert not errors, errors
    context.close()
    browser.close()
    return {"device":name,"engine":browser_type.name,"status":"PASS","full_interaction":full}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--app",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    args=p.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    results=[]
    with tempfile.TemporaryDirectory() as tmp:
        site=Path(tmp)/"site"
        shutil.copytree(args.app,site)
        source=site/"data"/"portfolio.json"
        source.write_text(json.dumps(FIXTURE,ensure_ascii=False),encoding="utf-8")
        handler=functools.partial(QuietHandler,directory=site)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",0),handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        url=f"http://127.0.0.1:{server.server_port}/"
        try:
            with sync_playwright() as pw:
                def checked(engine, name, device, full):
                    source.write_text(json.dumps(FIXTURE,ensure_ascii=False),encoding="utf-8")
                    try:
                        result=run(engine,name,device,url,args.out,source,full=full)
                    except Exception as exc:
                        traceback.print_exc()
                        result={"device":name,"engine":engine.name,"status":"FAIL","error":str(exc)}
                    results.append(result)
                    print(json.dumps(result,ensure_ascii=False),flush=True)
                for name,width,height in [("iphone-small-320",320,568),("iphone-se-375",375,667),("iphone-390",390,844),("iphone-max-430",430,932),("iphone-landscape",844,390)]:
                    device=dict(pw.devices["iPhone 13"])
                    device.pop("default_browser_type",None)
                    device.update(viewport={"width":width,"height":height},screen={"width":width,"height":height})
                    checked(pw.webkit,name,device,full=name=="iphone-390")
                device=dict(pw.devices["iPhone 13"]);device.pop("default_browser_type",None)
                checked(pw.chromium,"chromium-mobile-crosscheck",device,full=True)
        finally:
            server.shutdown()
            (args.out/"results.json").write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(results,ensure_ascii=False,indent=2))
    if any(r["status"]!="PASS" for r in results):
        raise SystemExit(1)

if __name__=="__main__":
    main()
