"""feed_post.py: only buyable One Piece shop stock from shops that let the bot in goes to the app's feed."""
import io
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import feed_post as fp

FINDS = [
    {"id": "box|Shop A|op14", "kind": "Booster box", "name": "OP-14 Booster Box", "shop": "Shop A", "price": 179.95, "url": "https://a.example/op14"},
    {"id": "new|Shop B|op13", "kind": "New listing", "name": "OP-13 Booster Pack", "shop": "Shop B", "price": 9.0, "url": "https://b.example/op13", "opened": True},
    {"id": "new|Shop B|jp", "kind": "New listing", "group": "jp", "name": "OP-15 Booster Box", "shop": "Shop B", "price": 120, "url": "https://b.example/jp", "available": True},
    {"id": "new|Shop C|soon", "kind": "New listing", "name": "OP-16 Booster Box", "shop": "Shop C", "price": None, "url": "https://c.example/soon"},
    {"id": "single|x", "kind": "Single", "name": "Luffy", "shop": "Shop A", "price": 50, "url": "https://a.example/luffy"},
    {"id": "v|x", "kind": "Sealed", "value_pick": True, "name": "Tin", "shop": "Shop A", "price": 5, "url": "https://a.example/tin"},
    {"id": "poke|x", "kind": "Booster box", "game": "pokemon", "name": "Pokémon box", "shop": "Shop A", "price": 200, "url": "https://a.example/pk"},
    {"id": "link|x", "kind": "Sealed", "link_watch": True, "name": "Watched", "shop": "Shop A", "price": 5, "url": "https://a.example/w"},
    {"id": "box|Refusing|op14", "kind": "Booster box", "name": "OP-14 Booster Box", "shop": "Refusing Shop", "price": 170, "url": "https://r.example/op14"},
    {"id": "box|Http|op14", "kind": "Booster box", "name": "OP-14 Booster Box", "shop": "Http Shop", "price": 170, "url": "http://h.example/op14"},
    {"id": "box|Shop A|op14", "kind": "Booster box", "name": "OP-14 Booster Box", "shop": "Shop A", "price": 179.95, "url": "https://a.example/op14"},
]


def test_rows_only_public_restocks():
    rows = fp.rows_for(FINDS, refused=["refusing shop"], today="2026-11-27")
    assert [r["title"] for r in rows] == ["OP-14 Booster Box", "OP-13 Booster Pack", "Japanese OP-15 Booster Box"]
    assert rows[0] == {"ext_id": "bot:box|Shop A|op14:2026-11-27", "title": "OP-14 Booster Box", "kind": "box", "price": "179.95",
                       "store": "Shop A", "state": "ONLINE", "url": "https://a.example/op14", "note": ""}
    assert rows[1]["kind"] == "pack" and rows[2]["kind"] == "box"


def test_kind_of():
    assert fp.kind_of("OP-14 Booster Box Case", "Booster box") == "case"
    assert fp.kind_of("ST-29 Starter Deck") == "deck"
    assert fp.kind_of("Promo Pack Vol 7") == "pack"
    assert fp.kind_of("Playmat") == "other"


def test_post_off_without_token():
    assert fp.post({}, FINDS) is None


def test_post_sends_rows(monkeypatch):
    sent = {}

    class R(io.BytesIO):
        def __enter__(self): return self
        def __exit__(self, *a): return False

    def opener(req, timeout=0):
        sent["url"], sent["body"], sent["key"] = req.full_url, json.loads(req.data), req.headers.get("Apikey")
        return R(b"3")
    n = fp.post({"app_feed_token": "tok", "app_anon_key": "anon"}, FINDS, refused=["Refusing Shop"], opener=opener)
    assert n == 3
    assert sent["url"].endswith("/rest/v1/rpc/bot_post_restock") and sent["key"] == "anon"
    assert sent["body"]["token"] == "tok" and len(sent["body"]["rows"]) == 3


def test_post_never_raises():
    def boom(req, timeout=0): raise OSError("offline")
    assert fp.post({"app_feed_token": "tok", "app_anon_key": "anon"}, FINDS, opener=boom) is None
    assert fp.post({"app_feed_token": "tok", "app_anon_key": "anon", "app_feed": False}, FINDS) is None


def test_sold_out_listings_are_not_restocks():
    f = {"id": "new|B|x", "kind": "New listing", "name": "EB-06 Booster Box", "shop": "B", "price": 215.0, "url": "https://b.example/eb06"}
    assert fp.rows_for([dict(f, available=False, note="pre-order, listed, not buyable yet")]) == []
    assert fp.rows_for([f]) == []                                                     # not known to be buyable
    got = fp.rows_for([dict(f, available=True, note="pre-order, in stock (over your $300.00 max)")])
    assert [(r["title"], r["note"]) for r in got] == [("EB-06 Booster Box", "Pre-order")]      # never the bot owner's own max


def test_sync_says_what_sold_out_and_what_is_still_there():
    a, b, c, j = (f"https://{x}.example/p" for x in "abcj")
    st = {"feed_live": {}}
    fp.remember(st["feed_live"], [{"url": u} for u in (a, b, c, j)], 1000)
    shops = {"A": [{"url": a, "available": True}], "B": [{"url": b, "available": False}], "C": None,
             "JB": [{"url": j, "available": False, "quiet": True}], "D": [{"url": "https://d.example/p", "available": False}]}
    sent = []

    class R(io.BytesIO):
        def __enter__(self): return self
        def __exit__(self, *x): return False

    def opener(req, timeout=0):
        sent.append((req.full_url.rsplit("/", 1)[-1], json.loads(req.data)))
        return R(b"2")
    cfg = {"app_feed_token": "tok", "app_anon_key": "anon"}
    assert fp.sync(cfg, st, shops, 2000, opener) == 2
    assert sent == [("bot_sync_restocks", {"token": "tok", "seen": [a], "gone": [b]})]      # a shop not read, or read earlier: silence
    assert set(st["feed_live"]) == {a, c, j}
    assert fp.sync(cfg, st, {"A": [{"url": a, "available": True}]}, 2100, opener) is None    # nothing new: not every check
    assert fp.sync(cfg, st, {"A": [{"url": a, "available": False}]}, 2200, opener) == 2      # a sell-out doesn't wait
    assert len(sent) == 2
    fp.remember(st["feed_live"], [], 1000 + fp.LIVE_KEEP + 1)
    assert st["feed_live"] == {}


def test_sync_waits_for_the_database_update():
    import urllib.error
    st = {"feed_live": {"https://a.example/p": {"t": 1, "in": True}}}
    calls = []

    def opener(req, timeout=0):
        calls.append(1)
        raise urllib.error.HTTPError(req.full_url, 404, "no function", {}, io.BytesIO(b""))
    cfg, shops = {"app_feed_token": "t", "app_anon_key": "k"}, {"A": [{"url": "https://a.example/p", "available": False}]}
    assert fp.sync(cfg, st, shops, 1000, opener) is None
    assert fp.sync(cfg, st, shops, 2000, opener) is None
    assert len(calls) == 1 and "https://a.example/p" in st["feed_live"]
    assert fp.sync({}, st, shops, 9e9, opener) is None                                 # switched off
