"""30 Dec 2026: a title with "proxy" anywhere in it never counts as a deal (ebay_value.junk)."""
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import ebay_value as ev  # noqa: E402


class ProxyTitles(unittest.TestCase):
    def test_the_two_listings_that_got_through(self):
        for t in ("Franky ST01-010 1st Anniversary\u2728ProxyFoil One Piece Promo Near Mint\u2728",
                  "Sanji OP01-013 1st Anniversary\u2728ProxyFoil One Piece Promo Near Mint\u2728"):
            self.assertTrue(ev.junk(t), t)
            self.assertIn("proxy", ev.junk_parts(t))

    def test_other_ways_it_is_written(self):
        for t in ("Luffy OP01-003 PROXY", "Luffy OP01-003 proxies foil", "HoloProxy Zoro OP01-001", "Zoro OP01-001 proxycard"):
            self.assertTrue(ev.junk(t), t)

    def test_real_titles_are_untouched(self):
        for t in ("Gecko Moria ST03-004 SP - One Piece Two Legends - NM",
                  "Bandai One Piece Card Game Nami EB02-017 Alt Art Foil 2000 Power Cost 1 EN"):
            self.assertFalse(ev.junk(t), t)

    def test_no_card_name_contains_it(self):
        with open(os.path.join(ROOT, "market_catalog.json"), encoding="utf-8") as f:
            self.assertEqual([c[3] for c in json.load(f)["cards"] if re.search('prox(y|ies)', str(c[3]).lower())], [])


class SoldPricesTest(unittest.TestCase):
    """30 Dec 2026: the sold-price title check had the same gap, so a proxy's sale could count towards the real card's price."""

    def test_a_proxys_sale_never_counts(self):
        import ebay_comps as ec
        t = {"num": "ST01-010", "lang": "en", "tags": frozenset(), "others": [], "ref": "Franky"}
        self.assertIsNone(ec.sale_why("Franky ST01-010 One Piece Near Mint", 3.0, t))
        for title in ("Franky ST01-010 ProxyFoil One Piece Near Mint", "Franky ST01-010 One Piece proxies"):
            self.assertIsNotNone(ec.sale_why(title, 3.0, t), title)

    def test_top_pick_and_don_checks_catch_it_too(self):
        import ebay_comps as ec
        import top_pick as tp
        for title in ("Sanji OP01-013 ProxyFoil", "Sanji OP01-013 FoilProxy", "Sanji OP01-013 proxy"):
            self.assertTrue(tp.red_flag(title), title)
        self.assertIsNone(tp.red_flag("Sanji OP01-013 Near Mint approximately A5"))
        self.assertTrue(ec.DON_JUNK.search("one piece gold don!! card proxyfoil"))


if __name__ == "__main__":
    unittest.main()
