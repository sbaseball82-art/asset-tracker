import unittest
from src.lookthrough.compute import Fund, Constituent, FundConstituents, look_through
from src.portfolio_overlap import overlap_analysis

class OverlapTest(unittest.TestCase):
    def test_classes_routes_and_pairs(self):
        funds=[Fund("A","A","etf",100),Fund("B","B","etf",100)]
        cons={"A":FundConstituents("A",(Constituent("GOOG",30,sector="Communication Services"),Constituent("GOOGL",20,sector="Communication Services"),Constituent("X",50,sector="Technology"))),
              "B":FundConstituents("B",(Constituent("GOOGL",40,sector="Communication Services"),Constituent("X",60,sector="Energy")))}
        d=overlap_analysis(look_through(funds,cons,200),cons)
        self.assertEqual(d["overlap_company_count"],2)
        self.assertEqual(d["overlap_amount_jpy"],200)
        g=next(r for r in d["company_top30"] if r["company_key"]=="GOOGL")
        self.assertEqual(g["amount_jpy"],90)
        self.assertEqual(g["route_count"],2)
        self.assertEqual(g["tickers"],["GOOG","GOOGL"])
        self.assertEqual(d["product_pairs"][0]["matched_amount_jpy"],90)
        self.assertEqual(next(r for r in d["company_top30"] if r["company_key"]=="X")["sector"],"セクター未確認")
        self.assertEqual(sum(r["amount_jpy"] for r in d["sector_overlap"]),200)
    def test_same_route_is_not_overlap(self):
        funds=[Fund("A","A","etf",100)]
        cons={"A":FundConstituents("A",(Constituent("BRK.A",20),Constituent("BRK.B",80)))}
        d=overlap_analysis(look_through(funds,cons,100),cons)
        self.assertEqual(d["company_top30"][0]["route_count"],1)
        self.assertEqual(d["overlap_company_count"],0)
        self.assertEqual(d["product_pairs"],[])

    def test_rounding_reconciles(self):
        funds=[Fund("A","A","etf",49.8),Fund("B","B","etf",49.8)]
        items=tuple(Constituent("T"+str(i),1,sector="Technology") for i in range(100))
        cons={f.id:FundConstituents(f.id,items) for f in funds}
        d=overlap_analysis(look_through(funds,cons,99.6),cons)
        self.assertEqual(d["overlap_amount_jpy"],99.6)
        self.assertEqual(d["sector_overlap"][0]["overlap_jpy"],99.6)
        self.assertEqual(d["product_pairs"][0]["matched_amount_jpy"],49.8)
