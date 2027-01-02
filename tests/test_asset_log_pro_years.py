from datetime import date
import copy
import unittest

from src.distribution_history import add_history, check_years, us_window
from src.portfolio_dividends import analyze_dividends


def sample(on="2027-01-02"):
    p=dict(date=on,complete=True,status="ok",total_jpy=40000,
           fx=dict(stale=False,rate=150,curr_date=on),
           etf={s:dict(shares=10,curr_jpy=10000,stale=False) for s in ["HDV","VYM","DRAM"]},
           fund={"8931224C":dict(units=20000,curr_jpy=10000)})
    f=dict(as_of=on,schema_version=1,is_sample=False,instruments={})
    return p,f


class CalendarTests(unittest.TestCase):
    def test_reviewed_calendar_and_rolling_reconcile(self):
        p,f=sample()
        add_history(p,f,date(2026,12,31),{},None)
        d=analyze_dividends(p,f)
        self.assertEqual(d['status'],'complete')
        self.assertEqual(d['annual_jpy'],1368+5620+1029+760)
        self.assertEqual(sum(r['covered_jpy'] for r in d['monthly']),d['annual_jpy'])
        self.assertEqual(len(d['calendar']),17)
        rows={r['symbol']:r for r in d['years']['rows']}
        self.assertEqual(rows['HDV']['totals']['2026'],.911809)
        self.assertEqual(rows['VYM']['totals']['2026'],3.747)
        self.assertEqual(rows['8931224C']['totals']['2025'],237)
        self.assertEqual(len(rows['VYM']['events']),4)
        self.assertNotIn('2025',rows['DRAM']['totals'])
        check_years(d['years'],set(rows),date(2027,1,2))

    def test_wrong_total_duplicate_or_extra_fields_rejected(self):
        p,f=sample()
        add_history(p,f,date(2026,12,31),{},None)
        for change in (lambda r:r.update(secret='hidden'),
                       lambda r:r['events'].append(r['events'][0]),
                       lambda r:r['totals'].update({'2026':11}),
                       lambda r:r['events'][0].update(pay_date="2025-01-01")):
            bad=copy.deepcopy(f['years'])
            change(bad['rows'][0])
            with self.assertRaises(ValueError):
                check_years(bad,set(p['etf'])|set(p['fund']),date(2027,1,2))

    def test_buy_changes_estimate_not_distributions(self):
        p,f=sample()
        add_history(p,f,date(2026,12,31),{},None)
        before=analyze_dividends(p,f)
        p['etf']['HDV']['shares']=20
        after=analyze_dividends(p,f)
        self.assertEqual(after['years'],before['years'])
        self.assertEqual(after['annual_jpy']-before['annual_jpy'],1367)

    def test_new_events_roll_only_once(self):
        p,f=sample("2027-03-31")
        sessions=date(2027,3,30)
        events=[dict(ex_date='2027-03-22',amount=1.125)]
        add_history(p,f,sessions,{'VYM':events},None,fetch=lambda _: {})
        d=analyze_dividends(p,f)
        self.assertEqual(d['status'],'partial')
        self.assertEqual([r['symbol'] for r in d['rows']],['VYM'])
        self.assertEqual(d['rows'][0]['event_count'],4)
        self.assertEqual(d['covered_annual_jpy'],round((.9795+.8869+1.0189+1.125)*1500))
        t=next(r for r in d['years']['rows'] if r['symbol']=='VYM')['totals']
        self.assertEqual(t['2026'],3.747)
        self.assertEqual(t['2027'],1.125)

    def test_incomplete_quarter_or_midyear_split(self):
        self.assertFalse(us_window('VYM',[],date(2027,4,1)))
        self.assertFalse(us_window('HDV',[dict(ex_date='2027-01-12',amount=.1)],date(2027,3,1)))
        p,f=sample()
        p['etf']['HDV']['corporate_action_review']=True
        add_history(p,f,date(2026,12,31),{},None)
        self.assertNotIn('HDV',f['instruments'])
        self.assertNotIn('HDV',{r['symbol'] for r in f['years']['rows']})
