"""Set facts for OneMate's set bounties (13 Dec 2026).

Reads market_catalog.json and works out, for every main set (booster / extra / starter), the same things the
app's setProgress() in market-app/src/points.js works out: the card-number prefix (OP05), how many different
card numbers the set has, its Leaders and its Secret Rares, and its release date. The database checks every
set bounty against these, so a phone can't claim a set is smaller than it is.

    python set_info.py market_catalog.json --sql      # prints the insert for a .sql file
    python set_info.py market_catalog.json --push     # writes them to Supabase (SUPABASE_URL, SUPABASE_SERVICE_KEY)

--push never fails the job it runs in: no secrets, or a database without the set_info table yet, just prints why.
"""
import json
import os
import re
import sys
import urllib.request
from collections import Counter, defaultdict

KINDS = {'booster', 'extra', 'starter'}
PRE = re.compile(r'^[A-Z]{2,4}\d{2}$')


def build(cat):
    groups = defaultdict(list)
    for x in cat['cards']:
        # [id, group, num, name, rarity, type, ...]
        if x[5] == 'card' and x[2]:
            groups[x[1]].append(x)
    by_pre = {}
    for s in cat['sets']:
        if s.get('kind') not in KINDS:
            continue
        cards = groups.get(s['id'], [])
        count = Counter(c[2].split('-')[0].upper() for c in cards)
        if not count:
            continue
        # most common prefix; ties go to the first one seen, like the app's sort
        pre = sorted(count.items(), key=lambda kv: -kv[1])[0][0]
        if not PRE.match(pre):
            continue
        mine = [c for c in cards if c[2].upper().startswith(pre + '-')]
        size = len({c[2].upper() for c in mine})
        if size < 10 or size > 400:
            continue
        had = by_pre.get(pre)
        if had and size <= had['size']:
            continue
        by_pre[pre] = {
            'code': pre,
            'name': re.sub(r'^(ST-\d+|[A-Z]{2,4}-?\d{2}):\s*', '', s['name']),
            'kind': s['kind'],
            'set_id': str(s['id']),
            'released': s.get('date') or None,
            'size': size,
            'leaders': sorted({c[2].upper() for c in mine if c[4] == 'L'}),
            'secs': sorted({c[2].upper() for c in mine if c[4] == 'SEC'}),
        }
    return sorted(by_pre.values(), key=lambda r: r['code'])


def q(v):
    return 'null' if v is None else "'" + str(v).replace("'", "''") + "'"


def arr(xs):
    return "'{" + ','.join(xs) + "}'"


def sql(rows):
    vals = ',\n'.join(f"({q(r['code'])},{q(r['name'])},{q(r['kind'])},{q(r['set_id'])},{q(r['released'])},{r['size']},{arr(r['leaders'])},{arr(r['secs'])})"
                      for r in rows)
    return ("insert into public.set_info (code, name, kind, set_id, released, size, leaders, secs) values\n" + vals +
            "\non conflict (code) do update set name = excluded.name, kind = excluded.kind, set_id = excluded.set_id, released = excluded.released,\n"
            "  size = excluded.size, leaders = excluded.leaders, secs = excluded.secs, updated_at = now();\n")


def push(rows):
    url, key = os.environ.get('SUPABASE_URL'), os.environ.get('SUPABASE_SERVICE_KEY')
    if not url or not key:
        print('set_info: no Supabase secrets, skipped')
        return
    req = urllib.request.Request(url.rstrip('/') + '/rest/v1/set_info?on_conflict=code', method='POST',
                                 data=json.dumps(rows).encode(),
                                 headers={'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json',
                                          'Prefer': 'resolution=merge-duplicates,return=minimal'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            print(f'set_info: {len(rows)} sets saved ({r.status})')
    except Exception as e:  # table not there yet (SQL not run) or Supabase down: the prices job carries on
        print(f'set_info: not saved ({e})')


if __name__ == '__main__':
    cat = json.load(open(sys.argv[1], encoding='utf-8'))
    rows = build(cat)
    if '--push' in sys.argv:
        push(rows)
    else:
        print(sql(rows))
