import json, sys, unittest
from unittest import mock
sys.path.insert(0, __import__('os').path.join(__import__('os').path.dirname(__file__), '..'))
import push_alerts as P

class R:
    def __init__(self, obj): self.b = json.dumps(obj).encode()
    def read(self): return self.b
    def __enter__(self): return self
    def __exit__(self, *a): pass

class T(unittest.TestCase):
    def go(self, answer):
        seen = {}
        def fake(req, timeout=0):
            seen['url'] = req.full_url; seen['body'] = json.loads(req.data)
            return R(answer)
        with mock.patch('urllib.request.urlopen', fake):
            r = P.send(None, {"expo": "ExponentPushToken[abc]"}, {"title": "T", "body": "B", "url": "https://onemate.au/card/t:1", "tag": "t:1"})
        return r, seen
    def test_ok(self):
        r, seen = self.go({"data": {"status": "ok", "id": "x"}})
        self.assertEqual(r, "ok")
        self.assertEqual(seen['url'], "https://exp.host/--/api/v2/push/send")
        self.assertEqual(seen['body']['to'], "ExponentPushToken[abc]")
        self.assertEqual(seen['body']['data']['url'], "https://onemate.au/card/t:1")
    def test_list_answer(self):
        self.assertEqual(self.go({"data": [{"status": "ok"}]})[0], "ok")
    def test_gone(self):
        self.assertEqual(self.go({"data": {"status": "error", "message": "x", "details": {"error": "DeviceNotRegistered"}}})[0], "gone")
    def test_error(self):
        self.assertTrue(self.go({"data": {"status": "error", "message": "MessageTooBig"}})[0].startswith("error expo"))
    def test_network(self):
        with mock.patch('urllib.request.urlopen', side_effect=OSError("down")):
            self.assertTrue(P.send(None, {"expo": "t"}, {"title": "a"}).startswith("error expo"))
if __name__ == '__main__':
    unittest.main()
