import unittest
from unittest.mock import patch
import deal_alerts as worker
import alert_rules as rules


def item(title="Nami OP01-016 English NM", **changes):
    row = dict(title=title, itemId="v1|123456789012|0", condition="Ungraded",
               price=dict(currency="AUD", value="40.00"), buyingOptions=["FIXED_PRICE"],
               shippingOptions=[dict(shippingCost=dict(value="5.50", currency="AUD"))],
               image=dict(imageUrl="https://i.ebayimg.com/images/g/example/s-l400.jpg"),
               itemLocation=dict(country="AU"))
    return {**row, **changes}


def person(uid="a", key="t:1", cap="45.50", nm=False):
    return dict(user_id=uid, card=key, deal_below=cap, deal_nm=nm)


def picture(key="t:1", **changes):
    return dict(dict(k=key, names={key:"Nami"}, compared=1, drawing=[key], status="match"), **changes)


class Alerts(unittest.TestCase):
    def check_rows(self, rows, items, result, saved=True, seen=None, preview=False):
        cat = dict(sets=[], cards=[["1","a","OP01-016","Nami","","card"],
                                   ["2","a","OP01-016","Nami (Parallel)","","card"]])
        jp = dict(sets=[], cards=[["OP01-016","j","OP01-016","Nami","","","","",""]])
        with patch.object(worker, "search", return_value=items) as search, \
             patch.object(worker.art_match, "check", return_value=result) as photo, \
             patch.object(worker.P,"sb",return_value=[{}] if saved else []) as sb, \
             patch.object(worker.P,"send",return_value="ok") as send:
            subs = [dict(user_id=p["user_id"],sub=p["user_id"]) for p in rows]
            counts = worker.process(rows,cat,jp,None,None,None,subs,seen or set(),float("inf"),preview=preview)
            self.search,self.photo,self.sb,self.send = search,photo,sb,send
            return counts

    def test_postage(self):
        self.assertEqual(rules.delivered(item()),4550)
        for opts in ([],[{}],[dict(shippingCost=dict(currency="USD",value="0"))],
                     [dict(shippingCostType="CALCULATED",shippingCost=dict(currency="AUD",value="0"))]):
            self.assertIsNone(rules.delivered(item(shippingOptions=opts)))
        self.assertEqual(rules.delivered(item(shippingOptions=[dict(shippingCost=dict(currency="AUD",value="0"))])),4000)

    def test_amounts(self):
        for v in ("-2","nan",None,"7.234","1e2",True):
            self.assertIsNone(rules.cents(v))
        self.assertIsNone(rules.delivered(item(price=dict(currency="USD",value="35"))))

    def test_negative_titles(self):
        for extra in ("JP","PSA10","BGS 9","proxy","LP","creased","x4","2 cards","OP02-001","bundle","signed","played","not NM"):
            self.assertTrue(rules.eligible(item("Nami OP01-016 English "+extra),"OP01-016","en"),extra)
        self.assertTrue(rules.eligible(item("Nami OP01-016"),"OP01-016","en"))
        self.assertTrue(rules.eligible(item("Nami OP01-0162 English"),"OP01-016","en"))

    def test_formats(self):
        for row in [item(condition="Graded"),item(condition=""),item(buyingOptions=["AUCTION"]),
                    item(itemLocation={"country":"US"}),item(image={}),item(itemId="v1|123456789012|1")]:
            self.assertTrue(rules.eligible(row,"OP01-016","en"))

    def test_conflicting_printing(self):
        for word in ("Alt Art","Manga","PRB-01","Promo"):
            self.assertFalse(rules.consistent("English OP01-016 Nami "+word,"OP01-016","Nami OP01"))

    def test_photo_must_resolve_one_key(self):
        for result in [picture("t:2"),picture(status="unsure"),picture(status="off"),
                       picture(compared=0),picture(drawing=["t:1","t:2"])]:
            self.check_rows([person()],[item()],result)
            self.sb.assert_not_called()
            self.send.assert_not_called()

    def test_budget_and_concurrent_watchers(self):
        rows=[person(),person("b",cap="45.49"),person("c","t:2")]
        result=self.check_rows(rows,[item(),item()],picture())
        self.assertEqual(result["new"],1)
        self.assertEqual(self.send.call_args.args[1],"a")
        self.assertEqual(self.sb.call_args.args[2][0]["price"],45.50)
        self.search.assert_called_once()
        self.send.assert_called_once()

    def test_nm(self):
        self.check_rows([person(nm=True),person("b")],[item("Nami OP01-016 ENG")],picture())
        self.assertEqual(self.send.call_args.args[1],"b")
        self.check_rows([person(nm=True)],[item("Nami OP01-016 ENG Near Mint")],picture())
        self.send.assert_called_once()

    def test_japanese(self):
        key="j:OP01-016"
        self.check_rows([person(),person("b",key)],[item("Nami OP01-016 Japanese")],picture(key))
        self.assertEqual(self.send.call_args.args[1],"b")
        self.assertEqual(self.photo.call_args.kwargs["ja_key"],key)

    # 25 Dec 2026: most Australian titles never say "English"; eBay's own Language field may answer instead
    def test_a_silent_title_uses_ebays_language_field(self):
        with patch.object(worker, "stated_language", return_value="en") as ask:
            self.check_rows([person()], [item("Nami OP01-016 NM")], picture())
        ask.assert_called_once()
        self.send.assert_called_once()

    def test_a_silent_title_ebay_cannot_settle_is_never_alerted(self):
        for said in (None, "jp"):
            with patch.object(worker, "stated_language", return_value=said):
                self.check_rows([person()], [item("Nami OP01-016 NM")], picture())
            self.send.assert_not_called()

    def test_no_look_up_when_nobody_would_be_told(self):
        for rows, it, seen in ([person(cap="10.00")], item("Nami OP01-016 NM"), None), \
                              ([person()], item("Nami OP01-016 PSA10"), None), \
                              ([person()], item("Nami OP01-016 Chinese"), None), \
                              ([person()], item("Nami OP01-016 NM"), {("a", item()["itemId"])}):
            with patch.object(worker, "stated_language") as ask:
                self.check_rows(rows, [it], picture(), seen=seen)
            ask.assert_not_called()

    def test_look_ups_are_capped(self):
        items = [item("Nami OP01-016 NM", itemId=f"v1|12345678901{i}|0") for i in range(8)]
        with patch.object(worker, "stated_language", return_value=None) as ask:
            counts = self.check_rows([person()], items, picture())
        self.assertEqual(ask.call_count, worker.LOOKUPS_PER_RUN)
        self.assertEqual(counts["language_next_run"], 8 - worker.LOOKUPS_PER_RUN)

    def test_every_card_is_searched_within_two_hours(self):
        for n in (1, 8, 9, 30, 100):
            cat = dict(sets=[], cards=[[str(i), "a", f"OP01-{i:03d}", "Nami", "", "card"] for i in range(1, n + 1)])
            rows = [person(key=f"t:{i}") for i in range(1, n + 1)]
            asked = []
            with patch.object(worker, "search", side_effect=lambda tok, q, *a: asked.append(q) or []):
                for slot in range(1000, 1004):
                    with patch.object(worker.time, "time", return_value=slot * worker.SLOT):
                        before = len(asked)
                        worker.process(rows, cat, dict(sets=[], cards=[]), None, None, None, [], set(), float("inf"))
                        self.assertLessEqual(len(asked) - before, max(worker.CARDS_PER_RUN, -(-n // 4)))
            self.assertEqual(len(set(asked)), n)

    def test_preview_does_not_send_or_insert(self):
        counts = self.check_rows([person()],[item()],picture(),preview=True)
        self.assertEqual(counts["would_alert"],1)
        self.sb.assert_not_called()
        self.send.assert_not_called()

    def test_duplicate_insert(self):
        self.check_rows([person()],[item()],picture(),saved=False)
        self.sb.assert_called_once()
        self.send.assert_not_called()

    def test_seen(self):
        self.check_rows([person()],[item()],picture(),seen={("a",item()["itemId"])})
        self.photo.assert_not_called()
        self.send.assert_not_called()

    def test_membership_read_error(self):
        with patch.object(worker.P,"sb",side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                worker.P.pro_state(strict=True)

    def test_pages(self):
        with patch.object(worker.P,"sb",side_effect=[[1,2],[3],[]]) as sb:
            self.assertEqual(list(worker.pages("watchlist?select=card")),[1,2,3])
            self.assertIn("offset=3",sb.call_args.args[1])

    def test_wrong_link(self):
        self.assertEqual(rules.destination(item(itemWebUrl="https://www.ebay.com.au/itm/987654321000")),
                         "https://www.ebay.com.au/itm/123456789012")
