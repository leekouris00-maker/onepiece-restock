"""Shop prices for decks (shop_prices.py): the bot's shop readings -> shop_prices.json for the app."""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shop_prices as sp  # noqa: E402

NOW = 1_797_000_000
EA = "https://elementalarcade.com.au"


def record():
    return {"v": 1, "shops": {
        "Elemental Arcade": {"base": EA, "n": 5, "scans": [NOW - 7200, NOW - 3600]},
        "Good Games": {"base": "https://tcg.goodgames.com.au", "n": 1, "scans": [NOW - 40 * 86400]},
        "No Reads": {"base": "https://example.com.au", "scans": []},
    }, "items": {
        "Elemental Arcade|nami-op01016-romance-dawn": {"n": "Nami - OP01-016 [Romance Dawn]", "v": 111, "p": [[NOW - 7200, 3.0, 1], [NOW - 3600, 2.5, 1]]},
        "Elemental Arcade|nami-alternate-art-op01016-romance-dawn": {"n": "Nami (Alternate Art) - OP01-016 [Romance Dawn]", "v": 112, "p": [[NOW - 3600, 40.0, 1]]},
        "Elemental Arcade|zoro-op01025": {"n": "Roronoa Zoro (OP01-025) (Reprint) [Premium Booster -The Best-]", "v": 113, "p": [[NOW - 3600, 9.0, 0]]},
        "Elemental Arcade|sold-then-gone": {"n": "Kaido - OP01-094 [Romance Dawn]", "v": 114, "p": [[NOW - 7200, 5.0, 1]], "gone": NOW - 3600},
        "Elemental Arcade|don-card-gold": {"n": "DON!! Card (Alternate Art) (Gold) [Heroines Edition]", "v": 115, "p": [[NOW - 3600, 30.0, 1]]},
        "Elemental Arcade|mr-1-daz-bonez-eb01027": {"n": "Mr. 1 (Daz.Bonez) (Alternate Art) - EB01-027 [Memorial Collection]", "v": 116, "p": [[NOW - 3600, 59.3, 1]]},
        "Good Games|nami-romance-dawn": {"n": "Nami - OP01-016 [Romance Dawn]", "v": 211, "p": [[NOW - 40 * 86400, 1.0, 1]]},
    }}


class Tests(unittest.TestCase):
    def test_only_in_stock_from_shops_that_were_read(self):
        reads = sp.from_bot_record(record())
        self.assertEqual(sorted(reads), ["Elemental Arcade", "Good Games"])
        handles = [r[0] for r in reads["Elemental Arcade"]["items"]]
        self.assertIn("nami-op01016-romance-dawn", handles)
        self.assertNotIn("zoro-op01025", handles)            # sold out at the last reading
        self.assertNotIn("sold-then-gone", handles)          # no longer listed
        self.assertEqual(reads["Elemental Arcade"]["read"], NOW - 3600)

    def test_refused_shop_left_out(self):
        self.assertNotIn("Elemental Arcade", sp.from_bot_record(record(), refused=["elemental arcade"]))

    def test_cheapest_copy_per_number_and_old_shops_dropped(self):
        out = sp.build(sp.from_bot_record(record()), now=NOW)
        self.assertEqual([s["name"] for s in out["shops"]], ["Elemental Arcade"])     # Good Games: read 40 days ago
        self.assertEqual(out["cards"]["OP01-016"], [[0, 2.5, "nami-op01016-romance-dawn", 111, ""]])
        self.assertEqual(out["cards"]["EB01-027"][0][4], "Alternate Art")              # "(Daz.Bonez)" is the name, not a version
        self.assertNotIn("OP01-025", out["cards"])
        self.assertEqual(len(out["cards"]), 2)                                         # the DON!! card has no number
        self.assertEqual(out["shops"][0]["n"], 3)

    def test_plain_card_shown_when_prices_tie(self):
        reads = {"Shop": {"base": "https://s.example", "read": NOW, "items": [
            ["a-alt", "Nami (Alternate Art) - OP01-016", 2.0, 1], ["a-plain", "Nami - OP01-016", 2.0, 2]]}}
        self.assertEqual(sp.build(reads, now=NOW)["cards"]["OP01-016"][0][2], "a-plain")

    def test_bad_rows_ignored(self):
        reads = {"Shop": {"base": "https://s.example", "read": NOW, "items": [
            ["ok", "Nami - OP01-016", "3.5", "9"], ["BAD HANDLE/..", "Nami - OP01-017", 1, 1], ["free", "Nami - OP01-018", 0, 1],
            ["two", "OP01-016 and OP01-017 bundle", 5, 1], ["short"], None, ["x", "Kaido - OP01-094", "abc", 1]]}}
        out = sp.build(reads, now=NOW)
        self.assertEqual(out["cards"], {"OP01-016": [[0, 3.5, "ok", 9, ""]]})

    def test_version_words(self):
        self.assertEqual(sp.version_words("Nami (Alternate Art) - OP01-016 [Romance Dawn]"), "Alternate Art")
        self.assertEqual(sp.version_words("Charlotte Katakuri (OP11-062) [Starter Deck 34]"), "")
        self.assertEqual(sp.version_words("Buggy - OP09-051 (SP) [The Azure Sea's Seven]"), "SP")
        self.assertEqual(sp.version_words("Mr. 2 (Bentham) - OP02-001"), "")

    def test_from_database(self):
        rows = [{"shop": "Elemental Arcade", "base": EA + "/", "read_at": NOW, "items": [["h", "Nami - OP01-016", 2, 5]]},
                {"shop": "Bad", "base": "http://insecure.example", "read_at": NOW, "items": []}]

        class R:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return json.dumps(rows).encode()
        seen = {}

        def opener(req, timeout=0):
            seen["url"], seen["key"] = req.full_url, req.get_header("Apikey")
            return R()
        reads = sp.from_database("https://db.example/", "KEY", opener)
        self.assertEqual(seen, {"url": "https://db.example/rest/v1/shop_reads?select=shop,base,read_at,items", "key": "KEY"})
        self.assertEqual(reads, {"Elemental Arcade": {"base": EA, "read": NOW, "items": [["h", "Nami - OP01-016", 2, 5]]}})


if __name__ == "__main__":
    unittest.main()
