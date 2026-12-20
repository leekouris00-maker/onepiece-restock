"""Offline acceptance tests. No network, credentials, or user data."""
import datetime as dt
import unittest
from unittest.mock import patch
import ebay_value as ev
import pick_evidence as pe

NOW = 1800000000
DAY = dt.datetime.fromtimestamp(NOW, dt.timezone.utc).date()
CAT = {"meta": {"fx": 1.5}, "cards": [
    ["1", "s", "OP09-004", "Shanks (SP)", "SR", "card", 100, 90, [[30, 98], [7, 99]]]]}
URL = "https://i.ebayimg.com/images/g/example/s-l500.jpg"


def match(key="t:1"):
    return dict(status="match", k=key, group=[key], drawing=[key], compared=2, names={key: "Card", "other": "Alt"})


class Proof(unittest.TestCase):
    def setUp(self):
        self.x = dict(id="v1|123456789123|0", title="One Piece Shanks OP09-004 SP English NM",
                      image=URL, lang="en", num="OP09-004", card="t:1", lang_by="ebay", total=90,
                      price=90, post=0, seller_id="owner", seller=["100", 500], where="Australia",
                      found=NOW-300, ref=150, ref_name="Shanks (SP)")
        self.item = dict(itemId=self.x["id"], title=self.x["title"], image={"imageUrl": URL},
                         localizedAspects=[dict(name="Language", value="English")],
                         condition="Ungraded", itemLocation={"country":"AU"}, buyingOptions=["FIXED_PRICE"],
                         seller=dict(username="owner",feedbackPercentage="100",feedbackScore=500),
                         estimatedAvailabilities=[dict(estimatedAvailabilityStatus="IN_STOCK")],
                         price={"value":90,"currency":"AUD"},
                         shippingOptions=[dict(shippingCost={"value":0,"currency":"AUD"})])
        self.live = dict(item=self.item, search_ok=True, next=160)
        self.sales = [dict(title=self.x["title"], image=URL, seller=f"user{i}", item_id=str(987654321000+i),
                           price=90, card=dict(graded=False, language="en"), sold=str(DAY-dt.timedelta(days=1)))
                      for i in range(5)]
        self.comps = {"items":{"t:1":dict(v=2, median=100, count=12, newest=str(DAY))}}
        self.checked = {"used":[str(DAY), 5]}
        self.gate = pe.Evidence(CAT, {}, self.comps, self.checked, "test", ev.language, 60)
        self.api = self.enterContext(patch.object(pe.ec,"call",return_value={"items":self.sales}))
        self.art = self.enterContext(patch.object(pe.art_match,"check",return_value=match()))

    def result(self):
        return self.gate.evaluate(self.x,self.live,NOW)

    def test_reprices_from_independent_sales(self):
        p = self.result()
        self.assertEqual((p["worth"],p["under"],p["sold_n"],p["tier"]), (135,45,5,1))
        self.assertEqual(len(p["sale_ids"]),5)
        self.assertEqual(self.checked["used"][1],6)

    def test_accepted_offers_never_value_a_pick(self):
        # 20 Dec 2026: an accepted offer isn't a known price. Two of five sales are offers at a silly price: they
        # are left out, the price doesn't move, and three sales are too few for a Top pick (Best right now takes 3).
        for i, flag in ((0, "best_offer"), (1, "offer")):
            self.sales[i].update({flag: True, "price": 500})
        p = self.result()
        self.assertEqual((p["sold_n"], p["sold"], p["tier"]), (3, 135, 2))
        self.assertEqual(len(p["market"]["ev"]), 3)
        self.sales[2]["accepted_offer"] = 1
        self.gate.calls = 0                      # a new run (one sold search a run)
        self.assertEqual(self.result(), "insufficient independent photo-matched sales")

    def test_pick_carries_its_sales_evidence(self):
        self.sales[4].update(sold=str(DAY-dt.timedelta(days=40)), price=100)
        p = self.result()
        m = p["market"]
        self.assertEqual((m["v"], m["day"], m["fx"], m["ok"], m["age"]), (1, str(DAY), 1.5, True, 1))
        self.assertEqual(m["n"], {"7": 4, "30": 4, "90": 5})          # the 40-day-old sale is in the 90-day window only
        self.assertEqual((m["w"]["90"]["n"], m["w"]["90"]["median"], m["w"]["7"]["median"]), (5, 90, 90))
        self.assertEqual(sorted(e[2] for e in m["ev"]), sorted(s["item_id"] for s in self.sales))
        self.assertTrue(all(e[1] in (90, 100) for e in m["ev"]))       # US$, as sold: the app converts with m["fx"]
        self.assertEqual(m["sc"]["typical"], 90)
        self.assertIn(m["conf"]["band"], ("very_high", "high", "moderate", "limited"))
        self.assertNotIn(self.x["id"].split("|")[1], [e[2] for e in m["ev"]])   # never the pick's own listing

    def test_snapshot_failure_never_stops_a_pick(self):
        with patch.object(pe.mv, "valuation", side_effect=RuntimeError("boom")):
            p = self.result()
        self.assertEqual(p["tier"], 1)
        self.assertNotIn("market", p)

    def test_wrong_printing_cannot_move_price(self):
        self.sales[0]["price"]=500
        self.art.side_effect=[match(),match("t:2")]+[match()]*4
        p=self.result()
        self.assertEqual((p["sold_n"],p["sold"],p["tier"]),(4,135,2))

    def test_multiple_japanese_parallels(self):
        title="One Piece Nami EB05-055 Parallel Japanese"
        self.x.update(lang="ja",num="EB05-055",card=None,title=title)
        self.item.update(title=title,localizedAspects=[dict(name="Language",value="Japanese")])
        for sale in self.sales:
            sale.update(title=title,card=dict(graded=False,language="ja"))
        a,b=match("j:EB05-055_p2"),match("j:EB05-055_p1")
        self.art.side_effect=[a,b,b,b,a,a]
        self.assertIn("insufficient",self.result())

    def test_duplicate_ids_and_sellers(self):
        for i,it in enumerate(self.sales):
            it["seller"]="only"+str(i%2)
        self.assertIn("insufficient",self.result())

    def test_duplicate_ids(self):
        for it in self.sales:
            it["item_id"]="999999999999"
        self.assertIn("insufficient",self.result())

    def test_excluded_sales(self):
        for change in [dict(card={"graded":True}),dict(card={}),dict(price=-1),dict(units_sold=2),
                       dict(currency="JPY"),dict(seller="owner"),dict(sold="2020-01-01"),
                       dict(item_id="123456789123"),dict(image=""),dict(card={"graded":False,"language":"ja"}),
                       dict(title=self.x["title"]+" PSA 10"),dict(title=self.x["title"]+" x4"),
                       dict(title=self.x["title"]+" Japanese"),dict(title="Nami OP01-016 English")]:
            with self.subTest(change=change):
                self.assertIsNone(pe.sold_row(dict(self.sales[0],**change),self.x,ev.language,DAY))

    def test_no_confidence(self):
        for change in [dict(status="off"),dict(status="unsure"),dict(compared=1),dict(drawing=["t:1","other"])]:
            self.art.return_value=dict(match(),**change)
            self.assertIsInstance(self.result(),str)
        self.api.assert_not_called()

    def test_cheaper_competitor(self):
        self.live["next"]=115
        self.assertIn("undercut",self.result())

    def test_out_of_stock(self):
        self.item["estimatedAvailabilities"]=[]
        self.assertIn("stock",self.result())

    def test_no_budget(self):
        self.checked["used"][1]=60
        self.assertIn("budget",self.result())
        self.api.assert_not_called()

    def test_failed_search(self):
        self.live["search_ok"]=False
        self.assertIsInstance(self.result(),str)
        self.api.assert_not_called()

    def test_wrong_language(self):
        self.item["localizedAspects"][0]["value"]="Japanese"
        self.assertIsInstance(self.result(),str)

    def test_changed_postage(self):
        self.item["shippingOptions"]=[]
        self.assertIn("cost",self.result())

    def pipeline(self, approved):
        def verify(*args,live):
            live.update(self.live)
            return "ok",[],2
        with patch.object(ev,"verify",side_effect=verify) as check:
            pick,pending,_=ev.pick_now("","",{"items":[self.x]},CAT,self.comps,None,NOW,
                reviews={"approved":{self.x["id"]} if approved else set(),"rejected":set(),"banned":set()},
                cache={self.x["id"]:{"total":90,"verdict":"ok","at":NOW}},evidence=self.gate,log=lambda *_:None)
            check.assert_called_once()
            return pick,pending

    def test_approval_still_required(self):
        pick,pending=self.pipeline(False)
        self.assertIsNone(pick)
        self.assertEqual(pending["worth"],135)

    def test_approved_still_needs_proof(self):
        self.art.return_value={"status":"off"}
        self.assertEqual(self.pipeline(True),(None,None))

    def test_approved(self):
        pick,pending=self.pipeline(True)
        self.assertEqual(pick["printing_key"],"t:1")
        self.assertIsNone(pending)

    def test_unavailable_reviews_never_auto_publish(self):
        result=ev.pick_now("","",{"items":[self.x]},CAT,self.comps,None,NOW,
                           reviews=None,evidence=self.gate,log=lambda *_:None)
        self.assertEqual(result,(None,None,0))
        self.api.assert_not_called()

    def test_failed_candidate_moves_down_temporarily(self):
        self.gate.defer(self.x,NOW)
        self.assertTrue(self.gate.deferred(self.x,NOW+1800))
        self.assertFalse(self.gate.deferred(self.x,NOW+7201))

    def test_japanese_positive(self):
        title="One Piece Nami EB05-055 Parallel Japanese"
        self.x.update(lang="ja",num="EB05-055",card=None,title=title)
        self.item.update(title=title,localizedAspects=[dict(name="Language",value="Japanese")])
        for sale in self.sales:
            sale.update(title=title,card=dict(graded=False,language="ja"))
        self.art.return_value=match("j:EB05-055_p2")
        p=self.result()
        self.assertEqual((p["printing_key"],p["ref"]),("j:EB05-055_p2",135))

    def test_sales_with_no_seller_named_still_count(self):
        # 20 Dec 2026 (Lee): CompsAPI's saved sales carry no seller; the photo, title, language and item id still have to fit
        for sale in self.sales:
            sale.pop("seller")
        p = self.result()
        self.assertEqual((p["sold_n"], p["sellers_named"], len(set(p["sale_ids"]))), (5, 0, 5))
        self.assertNotIn("different sellers", p["why"][0])

    def test_a_named_seller_still_counts_once_and_never_the_listings_own(self):
        self.sales[0]["seller"] = "owner"                 # the listing's own seller
        self.sales[1]["seller"] = self.sales[2]["seller"] = "same"
        self.sales[3].pop("seller")
        p = self.result()
        self.assertEqual((p["sold_n"], p["sellers_named"]), (3, 2))      # one of "same", user4, and the unnamed one

    def test_no_reserved_slot_means_no_search_this_run(self):
        # 20 Dec 2026: the run only keeps a sold search back when a listing could use it (API budget unchanged)
        self.gate.reserved = False
        self.assertIn("budget", self.result())
        self.api.assert_not_called()
        self.assertEqual(self.checked["used"][1], 5)

    def test_members_read_the_cards_name_not_its_key(self):
        p = self.result()
        self.assertTrue(p["why"][0].startswith("Shanks (SP): the photo matches our picture, and so do 5 sales from different sellers"), p["why"][0])
        self.assertNotIn("t:1", " ".join(p["why"]))

    def test_a_japanese_pick_is_named_in_words_and_searched_by_name(self):
        title = "One Piece Nami EB05-055 Parallel Japanese"
        self.x.update(lang="ja", num="EB05-055", card=None, title=title)
        self.item.update(title=title, localizedAspects=[dict(name="Language", value="Japanese")])
        for sale in self.sales:
            sale.update(title=title, card=dict(graded=False, language="ja"))
        jpc = {"j:EB05-055_p2": ("EB05-055", "Nami", "Parallel 2", None, "")}
        self.gate = pe.Evidence(CAT, jpc, self.comps, self.checked, "test", ev.language, 60)
        self.art.return_value = match("j:EB05-055_p2")
        p = self.result()
        self.assertTrue(p["why"][0].startswith("Nami EB05-055 (Parallel 2), Japanese: the photo matches"), p["why"][0])
        self.assertIn("Nami", self.api.call_args.kwargs["q"])

    def test_real_verify_handoff(self):
        with patch.object(ev,"get_item",return_value=self.item), patch.object(ev,"other_copies",return_value=[]), \
             patch("pick_photo.check",return_value={"verdict":"unsure"}), patch.object(ev,"art_look",return_value={"verdict":"unsure"}):
            pick,_,_=ev.pick_now("","",{"items":[self.x]},CAT,self.comps,None,NOW,
                reviews={"approved":{self.x["id"]},"rejected":set(),"banned":set()},evidence=self.gate,log=lambda *_:None)
            self.assertEqual(pick["worth"],135)
