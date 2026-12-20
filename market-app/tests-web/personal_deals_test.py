# Browser check (20 Dec 2026): "Find my cards" on the watchlist and "Compare one or two shops" on a deck
# (src/personalDeals.jsx, src/watchOffers.js).
#   free / pro      not testers: nothing shown, and neither file is downloaded for them
#   locked tester   a tester on a free account while Pro is on: nothing (useTester && !lockedFor, as shipped)
#   tester          a tester with Pro: "Your eBay watchlist" only, never the shops
#   owner           both; the shops stay owner-only while DECK_SHOPS_LIVE is false (src/soon.js)
# Also: an old feed, no connection, a slow download, old shop readings, postage typed in, a wide screen, and
# "Check printing" opening the Deal Checker filled in without running a check.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/personal_deals_test.py OUTDIR
import asyncio, json, os, sys, time
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
CAT, JP = json.load(open(REPO + 'market_catalog.json')), json.load(open(REPO + 'jp_catalog.json'))
SP, M = json.load(open(REPO + 'shop_prices.json')), json.load(open(REPO + 'meta.json'))

# two English cards whose number has one printing only, and a Japanese parallel whose label is the only one like it
by_num = {}
for c in CAT['cards']:
    if c[5] == 'card' and c[2]: by_num.setdefault(c[2], []).append(c)
singles = [v[0] for k, v in sorted(by_num.items()) if len(v) == 1 and k.startswith('OP') and '(' not in v[0][3]]
EN, TOP = singles[0], singles[1]
labels = {}
for c in JP['cards']:
    lab = (c[2], (c[3] + (f' ({c[8]})' if c[8] else '')).lower()); labels[lab] = labels.get(lab, 0) + 1
JA = next(c for c in JP['cards'] if c[8] == 'Parallel' and labels[(c[2], (c[3] + ' (Parallel)').lower())] == 1)
K_EN, K_TOP, K_JA = 't:' + EN[0], 't:' + TOP[0], 'j:' + JA[0]

def listing(n, num, lang, card, name, price, post, gst, **more):
    return dict({'id': f'v1|{n}|0', 'url': f'https://www.ebay.com.au/itm/{n}', 'title': f'TESTROW {name} {num}', 'num': num, 'lang': lang, 'lang_by': 'title',
                 'card': card, 'price': price, 'post': post, 'gst': gst, 'total': round(price + post + gst, 2), 'post_guess': False, 'image': None,
                 'seen': time.time() - 120, 'pcheck': {'v': 'match', 'name': name}, 'tr': {'g': 'A', 'w': []}}, **more)
def feed(age=120):
    now = int(time.time() - age)
    return {'updated': now, 'board': [], 'solid': [], 'queue': [], 'suggest': None, 'suggest_queue': [],
            'pick': listing(111111111111, TOP[2], 'en', K_TOP, TOP[3], 40, 5, 4.5, photo='match', evidence_version=2, sellers_named=0,
                            sale_ids=['1', '2', '3'], checked=now, printing_key=K_TOP, tier=1, why=[]),
            'items': [listing(222222222222, EN[2], 'en', K_EN, EN[3], 18, 2, 2),
                      listing(333333333333, EN[2], 'en', K_EN, EN[3], 30, 0, 3),                     # dearer copy of the same card: not shown
                      listing(444444444444, JA[2], 'ja', None, JA[3] + ' (Parallel)', 9, 1, 1),
                      listing(555555555555, EN[2], 'en', K_EN, EN[3], 5, 0, 0.5, tr={'g': 'C', 'w': ['cheap']})]}   # risky: never shown
FAVS = [{'card': K_EN, 'below': None, 'above': None, 'deal_below': 25, 'created_at': '2026-12-01T00:00:00Z'},
        {'card': K_TOP, 'below': None, 'above': None, 'deal_below': 40, 'created_at': '2026-12-01T00:00:00Z'},
        {'card': K_JA, 'below': None, 'above': None, 'deal_below': None, 'created_at': '2026-12-01T00:00:00Z'}]

# a deck the real shop covers, and three shops read just now: the first is the real one, the others are made up
def cover(dk): return sum(1 for num, n in dk['cards'] if any(e[0] == 0 for e in SP['cards'].get(num, [])))
DK = max(M['decks'], key=cover)
def shops(age_hours=1):
    sp = json.loads(json.dumps(SP)); now = int(time.time() - age_hours * 3600)
    sp['shops'] = [dict(sp['shops'][0], read=now), {'name': 'Fixture Cards', 'base': 'https://fixture-cards.example', 'read': now, 'n': 9},
                   {'name': 'Third Shop', 'base': 'https://third-shop.example', 'read': now, 'n': 9}]
    for i, (num, n) in enumerate(DK['cards']):
        rows = sp['cards'].setdefault(num, []); mine = next((e for e in rows if e[0] == 0), None)
        if mine and i % 2: rows.append([1, round(mine[1] * 0.5, 2), 'fixture-' + num.lower(), 1000 + i, ''])      # half price on every second card
        if i % 5 == 0: rows.append([2, 999, 'third-' + num.lower(), 2000 + i, ''])
    rows = sp['cards'].setdefault(EN[2], [])
    if not any(e[0] == 0 for e in rows): rows.append([0, 3.5, 'real-' + EN[2].lower(), 31, 'Regular'])
    rows.append([1, 999, 'fixture-' + EN[2].lower(), 32, ''])          # the made-up shop is always the dearer one
    return sp

fails = []
async def run(case, member=False, tester=False, owner=False, pro_live=True, feed_mode='ok', shop_age=1, width=390, steps=None):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 2600}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1'); window.open = u => {{ (window.__opened = window.__opened || []).push(String(u)); return null; }};")
        seen = {'feed': 0, 'shops': 0, 'starts': 0}
        async def sb(route):
            u = route.request.url
            if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': pro_live}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': pro_live, 'owner': owner, 'member': member or owner, 'source': 'stripe' if member else None})
            if '/rpc/am_tester' in u: return await route.fulfill(json=tester or owner)
            if '/rpc/am_owner' in u: return await route.fulfill(json={'owner': owner, 'claimable': False})
            if '/rpc/deal_check_start' in u: seen['starts'] += 1; return await route.fulfill(json={'ok': False, 'why': 'beta'})
            if '/rest/v1/watchlist' in u: return await route.fulfill(json=FAVS if route.request.method == 'GET' else [])
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            if path == 'ebay_value.json':
                seen['feed'] += 1
                if feed_mode == 'offline': return await route.abort()
                if feed_mode == 'slow': await asyncio.sleep(6)
                return await route.fulfill(json=feed(4 * 3600 if feed_mode == 'stale' else 120))
            if path == 'shop_prices.json':
                seen['shops'] += 1
                return await route.fulfill(json=shops(shop_age))
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        def handle(r):
            u = r.request.url
            if 'localhost' in u: return asyncio.ensure_future(r.continue_())
            if 'supabase.co' in u: return asyncio.ensure_future(sb(r))
            if 'raw.githubusercontent.com' in u: return asyncio.ensure_future(raw(r))
            return asyncio.ensure_future(r.abort())
        await ctx.route('**/*', handle)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        async def txt(): return await pg.evaluate('document.body.innerText')
        def check(ok, what):
            print(('  ok   ' if ok else '  FAIL ') + f'{case}: {what}')
            if not ok: fails.append(f'{case}: {what}')
        async def go(path, wait=6000, shot=None):
            await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)
            if shot: await pg.screenshot(path=f'{OUT}/personal-{case}-{shot}.png', full_page=True)
            return await txt()
        async def tap(label, wait=1200):
            await pg.get_by_text(label, exact=False).first.click(); await pg.wait_for_timeout(wait); return await txt()
        await steps(dict(go=go, tap=tap, txt=txt, check=check, seen=seen, pg=pg))
        check(not errs, 'no page errors' + (': ' + '; '.join(errs)[:300] if errs else ''))
        await b.close()

async def hidden(t):
    w = await t['go']('/watchlist', shot='watchlist')
    t['check'](EN[3].split(' (')[0] in w, 'the watchlist itself is there')
    t['check']('Find my cards' not in w and 'Your eBay watchlist' not in w and 'Compare Australian shops' not in w, 'no Find my cards panel, no lock, no Pro tag for it')
    t['check'](t['seen']['shops'] == 0, 'shop prices are not downloaded')
    d = await t['go']('/topdeck/' + DK['id'], 7000)
    t['check']('Buy the cards' in d and 'eBay Australia' in d, 'deck: the eBay searches are there')
    t['check']('Compare one or two shops' not in d and 'Fixture Cards' not in d and SP['shops'][0]['name'] not in d, 'deck: no shops and no shop comparison')
    t['check'](t['seen']['shops'] == 0, 'deck: shop prices are not downloaded')

async def tester_steps(t):
    w = await t['go']('/watchlist', shot='watchlist')
    t['check']('Find my cards' in w and 'Your eBay watchlist' in w, 'the eBay section shows')
    t['check']('Compare Australian shops' not in w and t['seen']['shops'] == 0, 'no shops for a tester, and no shop download')
    t['check']('A$22.00' in w and 'A$18.00 + A$2.00 postage + A$2.00 estimated GST' in w, 'the cheapest copy, delivered, with its parts')
    t['check']('A$33.00' not in w and 'A$5.50' not in w, 'the dearer copy and the risky listing are left out')
    t['check']('A$3.00 below your deal limit' in w, 'difference is against the deal limit the person set')
    t['check']('A$9.50 above your deal limit' in w, 'a listing over the limit says so')
    t['check'](w.count('Top Pick') == 1 and w.count('Possible match') == 2, 'only the evidence-backed pick is called Top Pick')
    t['check']('Japanese' in w and 'A$11.00' in w, 'the Japanese parallel is matched by its unique label')
    t['check']('saving' not in w.lower() and 'below market' not in w.lower(), 'no market-saving claim')
    t['check']('is being tested' in w, 'marked as being tested')
    w = await t['tap']('Within my deal limit')
    t['check']('A$22.00' in w and 'A$49.50' not in w and 'A$11.00' not in w, 'filter: within my deal limit')
    await t['tap']('Within my deal limit')
    await t['pg'].get_by_text('Check printing', exact=True).first.click(); await t['pg'].wait_for_timeout(3500)
    val = await t['pg'].evaluate("[...document.querySelectorAll('input,textarea')].map(e => e.value).join('|')")
    t['check']('/check' in t['pg'].url and 'ebay.com.au/itm/' in val, 'Check printing opens the Deal Checker with the link filled in')
    t['check'](t['seen']['starts'] == 0, 'and no check is spent until the person taps Check')

async def owner_steps(t):
    w = await t['go']('/watchlist')
    t['check']('Your eBay watchlist' in w and 'Compare Australian shops' in w, 'eBay section and the shops button')
    t['check'](t['seen']['shops'] == 0, 'shop prices wait for the button')
    w = await t['tap']('Compare Australian shops', 2500)
    await t['pg'].screenshot(path=f'{OUT}/personal-owner-shops.png', full_page=True)
    part = w.split(f'{EN[2]} · 2 shops', 1)[-1]
    t['check'](f'{EN[2]} · 2 shops' in w and -1 < part.find(SP['shops'][0]['name'] + ' · A$') < part.find('Fixture Cards · A$999.00'), 'two shops for a watched number, cheapest first')
    t['check']('Card number only. Language and artwork may differ.' in w and 'Version unspecified' in w, 'says it is the number, not the printing')
    d = await t['go']('/topdeck/' + DK['id'], 7000, shot='deck')
    t['check']('Compare one or two shops' in d and 'before postage' in d, 'deck: comparison before postage')
    t['check']('Any printing by card number' in d and 'requested numbers with recent quotes' in d, 'deck: its limits are stated')
    t['check']('estimated delivered' not in d, 'deck: no delivered total until postage is typed')
    boxes = t['pg'].get_by_label('postage (A$)', exact=False)
    n = await boxes.count()
    t['check'](n >= 2, f'deck: a postage box per shop ({n})')
    for i in range(n): await boxes.nth(i).fill('0' if i == 0 else '9.95')
    await t['pg'].wait_for_timeout(800); d = await t['txt']()
    await t['pg'].screenshot(path=f'{OUT}/personal-owner-deck-post.png', full_page=True)
    t['check']('estimated delivered' in d, 'deck: delivered total once every shop has postage (0 counts as free)')
    await boxes.nth(1).fill('abc'); await t['pg'].wait_for_timeout(600); d = await t['txt']()
    t['check']('Enter an amount such as 9.95' in d and 'estimated delivered' not in d, 'deck: a bad amount is refused, back to before postage')

async def stale_steps(t):
    w = await t['go']('/watchlist', shot='watchlist')
    t['check']('Fresh listings are unavailable' in w and 'A$22.00' not in w, 'an old or missing feed shows no listings')
async def slow_steps(t):
    w = await t['go']('/watchlist', 3000)
    t['check']('Checking listings' in w, 'slow download: says it is checking')
    await t['pg'].wait_for_timeout(6000); w = await t['txt']()
    t['check']('A$22.00' in w, 'and the listings arrive')
async def old_shops_steps(t):
    await t['go']('/watchlist'); w = await t['tap']('Compare Australian shops', 2500)
    t['check']('No recent shop quotes for these numbers.' in w and 'Fixture Cards' not in w, 'shop readings older than 36 hours are not shown')
    d = await t['go']('/topdeck/' + DK['id'], 7000)
    t['check']('Compare one or two shops' not in d, 'deck: no comparison from old readings')
async def wide_steps(t):
    w = await t['go']('/watchlist', shot='watchlist')
    t['check']('Your eBay watchlist' in w and 'A$22.00' in w and 'Compare Australian shops' in w, 'wide screen: the panel renders')

async def main():
    await run('free', steps=hidden)
    await run('pro-not-tester', member=True, steps=hidden)
    await run('locked-tester', tester=True, steps=hidden)
    await run('tester', member=True, tester=True, steps=tester_steps)
    await run('owner', owner=True, steps=owner_steps)
    await run('stale-feed', member=True, tester=True, feed_mode='stale', steps=stale_steps)
    await run('offline', member=True, tester=True, feed_mode='offline', steps=stale_steps)
    await run('slow', member=True, tester=True, feed_mode='slow', steps=slow_steps)
    await run('old-shops', owner=True, shop_age=40, steps=old_shops_steps)
    await run('wide', owner=True, width=1440, steps=wide_steps)
    print(f'\n{len(fails)} failed' if fails else '\nall passed'); sys.exit(1 if fails else 0)
asyncio.run(main())
