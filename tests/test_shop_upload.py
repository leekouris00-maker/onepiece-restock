"""shop_upload.py: the PC bot sends each singles shop's in-stock prices to the app's database."""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shop_prices  # noqa: E402
import shop_upload as su  # noqa: E402

NOW = 1_797_000_000
CFG = {"app_feed_token": "tok", "app_anon_key": "pub"}


def store():
    return {"v": 1, "shops": {
        "Elemental Arcade": {"base": "https://elementalarcade.com.au", "scans": [NOW - 3600, NOW - 60]},
        "Good Games": {"base": "https://tcg.goodgames.com.au", "scans": [NOW - 50 * 86400]},
        "Mayhem": {"base": "https://www.mayhemcollectables.com.au", "scans": [NOW - 120]},
    }, "items": {
        "Elemental Arcade|nami-op01016": {"n": "Nami - OP01-016 [Romance Dawn]", "v": 111, "p": [[NOW - 3600, 3.0, 1], [NOW - 60, 2.5, 1]]},
        "Elemental Arcade|zoro-op01025": {"n": "Roronoa Zoro - OP01-025 [Romance Dawn]", "v": 112, "p": [[NOW - 60, 9.0, 0]]},
        "Elemental Arcade|kaido-op01094": {"n": "Kaido - OP01-094 [Romance Dawn]", "v": 113, "p": [[NOW - 3600, 5.0, 1]], "gone": NOW - 60},
        "Good Games|nami": {"n": "Nami - OP01-016", "v": 211, "p": [[NOW - 50 * 86400, 1.0, 1]]},
        "Mayhem|nami-op01-016": {"n": "Nami OP01-016", "v": 311, "p": [[NOW - 120, 2.0, 1]]},
    }}


class Resp:
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def read(self): return b"1"


class Tests(unittest.TestCase):
    def test_fresh_shops_in_stock_only(self):
        rows = su.rows_for(store(), now=NOW)
        self.assertEqual([r[0] for r in rows], ["Elemental Arcade", "Mayhem"])           # Good Games: read 50 days ago
        name, base, read, items = rows[0]
        self.assertEqual((base, read), ("https://elementalarcade.com.au", NOW - 60))
        self.assertEqual(items, [["nami-op01016", "Nami - OP01-016 [Romance Dawn]", 2.5, 111]])   # not the sold-out or delisted one

    def test_refused_shops_never_sent(self):
        self.assertEqual([r[0] for r in su.rows_for(store(), refused=["www.mayhemcollectables.com.au"], now=NOW)], ["Elemental Arcade"])
        self.assertEqual([r[0] for r in su.rows_for(store(), refused=["elemental arcade"], now=NOW)], ["Mayhem"])
        self.assertEqual([r[0] for r in su.rows_for(store(), names={"Mayhem"}, now=NOW)], ["Mayhem"])

    def test_send(self):
        sent = []

        def opener(req, timeout=0):
            sent.append((req.full_url, json.loads(req.data.decode()), req.get_header("Apikey")))
            return Resp()
        self.assertEqual(su.send(CFG, store(), names={"Elemental Arcade"}, opener=opener, now=NOW), 1)
        url, body, key = sent[0]
        self.assertTrue(url.endswith("/rest/v1/rpc/bot_put_shop_prices"))
        self.assertEqual(key, "pub")
        self.assertEqual(body, {"p_token": "tok", "p_shop": "Elemental Arcade", "p_base": "https://elementalarcade.com.au",
                                "p_read_at": NOW - 60, "p_items": [["nami-op01016", "Nami - OP01-016 [Romance Dawn]", 2.5, 111]]})

    def test_off_or_not_set_up_or_failing(self):
        self.assertIsNone(su.send({}, store(), now=NOW))
        self.assertIsNone(su.send(dict(CFG, shop_upload=False), store(), now=NOW))

        def boom(req, timeout=0):
            raise OSError("no network")
        self.assertEqual(su.send(CFG, store(), opener=boom, now=NOW), 0)                  # never raises

    def test_what_is_sent_is_what_the_app_file_is_built_from(self):
        reads = {name: {"base": base, "read": read, "items": items} for name, base, read, items in su.rows_for(store(), now=NOW)}
        out = shop_prices.build(reads, now=NOW)
        self.assertEqual([s["name"] for s in out["shops"]], ["Elemental Arcade", "Mayhem"])
        self.assertEqual(out["cards"], {"OP01-016": [[0, 2.5, "nami-op01016", 111, ""], [1, 2.0, "nami-op01-016", 311, ""]]})


if __name__ == "__main__":
    unittest.main()
