from hunter_pages import pages


def test_full_pages_and_tail():
    def sb(method, path):
        assert method == "GET"
        offset = int(path.split("offset=")[1])
        return list(range(offset, min(2017, offset + 1000)))
    assert list(pages(sb, "watchlist?order=user_id,card")) == list(range(2017))
