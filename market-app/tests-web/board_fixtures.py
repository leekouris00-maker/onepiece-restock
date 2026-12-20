# Deals board browser fixtures (rebuilt 20 Dec 2026): the folder board_test.py reads as RAW.
#
# board_test.py needs five feeds that were only ever made by hand in /tmp and were lost with the machine that made them:
#   ebay_value.json        10 board rows, no top pick (rows of every kind: checked, solid, fair)
#   ebay_value_short.json  the first 3 rows
#   ebay_value_pick.json   a top pick + the other 9 rows
#   ebay_value_empty.json  no board, no pick, no solid value
#   ebay_value_old.json    a file from before the board: no "board", 2 solid value rows
# This makes them again, the same way every time, from the saved feed in the repository (the listings, prices and
# reasons are real; only which rows are on the board and their kind tags are set here), and links every other data
# file the site loads. Nothing is fetched and no file in the repository is changed.
#
#   python tests-web/board_fixtures.py [/tmp/raw/]      then:  RAW=/tmp/raw/ python tests-web/board_test.py
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
KINDS = ['checked', 'checked', 'solid', 'solid', 'solid', 'fair', 'fair', 'solid', 'fair', 'fair']
LABEL = {'checked': 'Checked', 'solid': 'Solid value', 'fair': 'Fair price'}      # ebay_value.BOARD_LABELS + top_pick.SOLID['name']
TIER = {'checked': 4, 'fair': 4, 'solid': 3}                                         # ebay_value.BOARD_TIER, top_pick.SOLID_TIER


def rows(feed):
    """Ten board rows: the saved board first, then saved solid value rows, then feed listings with a sold check
    (dressed as fair-price rows from their own numbers), never the same listing twice."""
    # board_test.py tells a row by the first 40 characters of its title, so a row is only used when no other listing
    # in the feed starts the same way (three sellers list "Tashigi SP EB03-018 SR Parallel Heroines…"): otherwise a
    # locked row would look "visible" because another seller's copy is in the open list
    start = lambda x: ' '.join(str(x.get('title') or '').split())[:40]
    count = {}
    for x in feed.get('items') or []:
        if not x.get('gone'):
            count[start(x)] = count.get(start(x), 0) + 1
    out, seen = [], set()
    for src in (feed.get('board') or [], feed.get('solid') or []):
        for r in src:
            if r.get('id') not in seen and r.get('title') and r.get('total') and count.get(start(r), 0) <= 1:
                seen.add(r['id']); out.append(dict(r))
    for x in feed.get('items') or []:
        tr = x.get('tr') or {}
        if len(out) >= 10:
            break
        if x.get('id') in seen or x.get('gone') or not tr.get('s') or not x.get('total') or x['total'] >= tr['s'] or count.get(start(x), 0) > 1 \
                or x.get('lang') != 'ja' or not x.get('seller') or tr.get('g') not in ('A', 'B'):      # a "caution" listing never fills the board
            continue
        seen.add(x['id'])
        worth = float(tr['s'])
        out.append({**{k: x.get(k) for k in ('id', 'title', 'url', 'image', 'price', 'post', 'gst', 'total', 'where', 'offers', 'lang', 'lang_by', 'num', 'card',
                                             'ref', 'ref_kind', 'ref_n', 'ref_name', 'found', 'listed', 'seller', 'seller_id')},
                    'tier': 3, 'score': 10.0, 'worth': worth, 'sold': worth, 'sold_n': tr.get('n') or 3, 'under': round(worth - x['total'], 2),
                    'pct': round((worth - x['total']) / worth * 100, 1), 'base': 'sold', 'worth_from': 'sold', 'resale': False, 'gain': 0, 'roi': 0,
                    'why': [f"{round((worth - x['total']) / worth * 100)}% under recent eBay sales of this exact card"], 'picked': int(feed.get('updated') or 0),
                    'checked': int(feed.get('updated') or 0), 'trust': 0.8, 'photo': 'match'})
    if len(out) < 10:
        raise SystemExit(f'only {len(out)} usable rows in the saved feed: the board fixtures need 10')
    out = out[:10]
    out.sort(key=lambda r: -float(r.get('pct') or 0))            # the board is ranked: the best saving first
    for r, kind in zip(out, KINDS):
        r.update(kind=kind, label=LABEL[kind], tier=TIER[kind])
    return out


def build(dest, root=ROOT):
    os.makedirs(dest, exist_ok=True)
    feed = json.load(open(os.path.join(root, 'ebay_value.json'), encoding='utf-8'))
    board = rows(feed)
    base = {k: v for k, v in feed.items() if k not in ('board', 'solid', 'pick', 'pending', 'queue', 'suggest', 'suggest_queue')}
    base.update(pick=None, pending=None, queue=[], suggest=None, suggest_queue=[])
    solid = [dict(r, kind=None, tier=3, label='Solid value') for r in board if r['kind'] != 'fair']
    pick = {k: v for k, v in dict(board[0], tier=2, label='Best right now', since=board[0].get('picked')).items() if k != 'kind'}
    files = {
        'ebay_value.json': dict(base, board=board, solid=solid),
        'ebay_value_short.json': dict(base, board=board[:3], solid=solid[:3]),
        'ebay_value_pick.json': dict(base, pick=pick, board=[dict(pick, kind='top')] + board[1:], solid=solid[1:]),      # ebay_value.board_now: the pick leads the board as kind "top"
        'ebay_value_empty.json': dict(base, board=[], solid=[], items=[]),
        'ebay_value_old.json': {k: v for k, v in dict(base, solid=[{k: v for k, v in r.items() if k != 'kind'} for r in solid[:2]]).items()},
    }
    for name, data in files.items():
        with open(os.path.join(dest, name), 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    linked = 0
    for name in sorted(os.listdir(root)):                        # every other data file the site reads, as saved
        src, dst = os.path.join(root, name), os.path.join(dest, name)
        if name in files or name.startswith('.') or not (name.endswith('.json') or name in ('ebay_sold', 'price_history', 'card_signals')):
            continue
        if os.path.lexists(dst):
            if not os.path.islink(dst):
                continue
            os.remove(dst)
        os.symlink(src, dst); linked += 1
    return files, linked


if __name__ == '__main__':
    dest = sys.argv[1] if len(sys.argv) > 1 else '/tmp/raw/'
    made, linked = build(dest)
    print(f'{dest}: {", ".join(sorted(made))} written; {linked} data files linked from {ROOT}')
    for name, data in sorted(made.items()):
        print(f'  {name}: {len(data.get("board") or [])} board rows, pick {"yes" if data.get("pick") else "no"}, {len(data.get("solid") or [])} solid')
