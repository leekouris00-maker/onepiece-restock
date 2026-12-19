"""The offline replay tool (audit/replay.py, 20 Dec 2026): it must stay offline, leave the data files alone, and its
"every rule a listing fails" breakdown must agree with the pipeline's own first reason for every listing.

Run:  python -m unittest tests.test_audit_replay
"""
import hashlib
import os
import sys
import unittest
from unittest import mock

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "audit"))
import replay  # noqa: E402
import top_pick as tp  # noqa: E402

DATA = ("ebay_value.json", "ebay_comps.json", "top_pick_checks.json", "ebay_checked_sold.json", "deal_check.json",
        "market_catalog.json", "jp_catalog.json")


def digest(name):
    with open(os.path.join(ROOT, name), "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


class Helpers(unittest.TestCase):
    def test_sale_ids_are_read_from_ebay_addresses(self):
        self.assertEqual(replay.sale_id("https://www.ebay.com/itm/147196562754?nordt=true"), "147196562754")
        self.assertEqual(replay.sale_id("https://www.ebay.com.au/itm/one-piece-nami/366683562606"), "366683562606")
        self.assertIsNone(replay.sale_id("https://example.com/nothing"))

    def test_every_rejection_sentence_the_pick_rules_write_has_a_name(self):
        for why in ("title says 'psa 10'", "too cheap to trust", "too cheap to trust (the card alone is 63% under before postage)",
                    "postage not shown", "language not confirmed", "photo shows another version", "seller feedback", "listed over 6 hours ago",
                    "card not in the catalog", "card name doesn't match the number", "price falling", "no price history",
                    "not under TCGplayer market", "too few Japanese copies to compare", "Japanese prices too spread out",
                    "not under the cheaper Japanese copies", "lots listed but nothing selling", "nothing to value it on yet", "not a candidate",
                    f"needs {tp.LOOSE_MIN_SOLD}+ eBay sales of this exact card in {tp.LOOSE_SOLD_DAYS} days to value it",
                    "recent sales too spread out (mixed versions)", "card not worth enough", "priced at or above what it's worth",
                    "not far enough under what it's worth", "not far enough under recent eBay sales", "not under the cheaper recent sales",
                    "saving too small", "not enough to go on (few sales, a new seller or an unmatched photo)",
                    "'manga' differs between the title and Nami: a different version"):
            self.assertNotIn(replay.reason_kind(why), ("passes", "different printing (reprint)"), why)
        self.assertEqual(replay.reason_kind(None), "passes")

    def test_the_offline_switch_refuses_connections(self):
        import socket
        real = socket.socket
        try:
            replay.offline()
            with self.assertRaises(RuntimeError):
                socket.socket().connect(("127.0.0.1", 9))
        finally:
            socket.socket = real


@unittest.skipUnless(all(os.path.exists(os.path.join(ROOT, n)) for n in DATA), "the saved data files aren't here")
class OnTheSavedData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.before = {n: digest(n) for n in DATA}
        with mock.patch("socket.socket.connect", side_effect=AssertionError("the replay opened a network connection")):
            cls.f, cls.s, cls.g = replay.run(ROOT)

    def test_no_data_file_is_changed(self):
        self.assertEqual({n: digest(n) for n in DATA}, self.before)

    def test_the_overlapping_reasons_agree_with_the_pipelines_own_first_reason(self):
        for name, d in self.f["paths"].items():
            if d["self_check_mismatches"] is not None:
                self.assertEqual(d["self_check_mismatches"], 0, name)

    def test_first_rejections_add_up_to_the_kept_listings(self):
        for name, d in self.f["paths"].items():
            self.assertEqual(sum(d["first_rejection"].values()), self.f["retained"], name)
            self.assertEqual(d["first_rejection"].get("passes", 0), d["pass_every_rule"], name)

    def test_the_report_is_written_from_the_results(self):
        text = replay.report(self.f, self.s, self.g)
        for part in ("## 1. Deals funnel", "## 2. Sold-price integrity", "## 3. Cards that titles alone cannot tell apart"):
            self.assertIn(part, text)


if __name__ == "__main__":
    unittest.main()
