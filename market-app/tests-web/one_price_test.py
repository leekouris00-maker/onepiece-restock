# Browser check (3 Jan 2027): one price for a card everywhere (src/shown.js, src/data.js, onemate_prices.json).
#   tester   the same figure on the card's page, in the collection, on its set's page, in search and in the deck price; the
#            collection's total is the sum of those; a card whose sales disagree goes by the US price in both places
#   tester   price file missing: everything as it was
#   member   the file isn't downloaded and no page mentions it. With BASE=http://localhost:8766 (a build of master served
#            beside this one) every page's words are also compared with that build's.
# Uses the repo's real files: run `python onemate_price.py` first when onemate_prices.json isn't there.
# Usage: python tests-web/spa.py web-dist &  then  [BASE=...] python tests-web/one_price_test.py OUTDIR
import asyncio, glob, json, os, re, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
HERE, BASE = 'http://localhost:8765', os.environ.get('BASE')
UID = '11111111-1111-1111-1111-111111111111'
CAT = json.load(open(REPO + 'market_catalog.json')); FX = CAT['meta']['fx']
C = {'t:' + str(c[0]): c for c in CAT['cards']}
SETS = {s['id']: s for s in CAT['sets']}
ONE = json.load(open(REPO + 'onemate_prices.json'))['items']
by_num = {}
for c in CAT['cards']:
    if c[5] == 'card' and c[2]: by_num.setdefault(c[2], []).append('t:' + str(c[0]))
far = lambda k: C[k][6] and abs(ONE[k][0] / C[k][6] - 1) > 0.05
# a well-rated card, an estimate and a low rating, each clearly off the US price, and one whose sales give no price
GOOD = next(k for k, v in ONE.items() if v[1] in (0, 1) and v[0] * FX >= 40 and far(k))
GUESS = next(k for k, v in ONE.items() if v[1] == 5 and v[0] * FX >= 60 and far(k))
SOLO = max((k for k, v in ONE.items() if v[0] and C[k][6] and re.match(r'(OP|ST|EB)\d\d-\d{3}$', C[k][2]) and len(by_num[C[k][2]]) == 1),
           key=lambda k: abs(ONE[k][0] - C[k][6]))      # the only version of its number, furthest from its US price
MIXED = next((k for k, v in ONE.items() if v[0] is None and C[k][6] and C[k][6] * FX >= 5), None)
OWN = [(GOOD, 2), (GUESS, 1)] + ([(MIXED, 1)] if MIXED else [])
def shown(usd):
    v = usd * FX; return 'A$' + (f'{v:,.0f}' if abs(v) >= 1000 else f'{v:,.2f}')
worth = lambda k: ONE[k][0] if ONE[k][0] else C[k][6]
num = lambda t: float(re.sub(r'[^\d.]', '', t))
fails = []
def check(ok, what):
    print(('  ok   ' if ok else '  FAIL ') + what)
    if not ok: fails.append(what)

def owned():
    return [{'id': f'o{i}', 'user_id': UID, 'card': k, 'name': C[k][3], 'qty': q, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'grp': 'Other', 'paid': None,
             'value': None, 'notes': '', 'status': 'owned', 'sold_for': None, 'added': '2026-11-01', 'num': C[k][2], 'photo': None, 'sold_at': None,
             'updated_at': '2026-12-01T00:00:00Z'} for i, (k, q) in enumerate(OWN)]

async def visit(p, base, paths, tester, gone=False, width=390, shots=None):
    """{path: its words}, how often the price file was asked for, page errors"""
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await b.new_context(viewport={'width': width, 'height': 1500}, reduced_motion='reduce')
    sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
            'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
    await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');"
                              f"localStorage.setItem('pref:deckText', {json.dumps(json.dumps('4x' + C[SOLO][2]))});")
    asked, errs, out = [0], [], {}
    async def handle(route):
        u = route.request.url
        if 'localhost' in u: return await route.continue_()
        if 'supabase.co' in u:
            if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}, {'key': 'pro_price', 'value': 'A$4.99 a month'}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': True, 'source': 'stripe'})
            if '/rpc/am_tester' in u: return await route.fulfill(json=tester)
            if '/rpc/am_owner' in u: return await route.fulfill(json={'owner': False, 'claimable': False})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if re.search(r'/rest/v1/owned\b', u) and route.request.method == 'GET': return await route.fulfill(json=owned())
            return await (route.fulfill(json=[]) if '/rest/v1/' in u else route.fulfill(status=404, body=''))
        if 'raw.githubusercontent.com' in u:
            f = u.split('/master/', 1)[1].split('?')[0]
            if f == 'onemate_prices.json':
                asked[0] += 1
                if gone: return await route.fulfill(status=404, body='')
            return await (route.fulfill(path=REPO + f, content_type='application/json') if os.path.isfile(REPO + f) else route.fulfill(status=404, body=''))
        return await route.abort()
    await ctx.route('**/*', handle)
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    for i, path in enumerate(paths):
        await pg.goto(base + path); await pg.wait_for_timeout(6000)
        if path == '/search':
            await pg.get_by_placeholder('Sabo, op13 120').first.fill(C[GOOD][2]); await pg.wait_for_timeout(1500)
        out[path] = await pg.evaluate('document.body.innerText')
        if path.startswith('/card/'):
            h = pg.get_by_test_id('hero-price').first
            out['hero:' + path] = await h.inner_text() if await h.count() else ''
        out['fits:' + path] = await pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
        if shots: await pg.screenshot(path=f'{OUT}/one-{shots}-{i}.png')
    await b.close()
    return out, asked[0], errs

PAGES = ['/portfolio', '/', '/card/' + GOOD, '/card/' + GUESS] + (['/card/' + MIXED] if MIXED else []) + [
    f'/set/{C[GOOD][1]}', '/search', '/deck', '/market', '/sets', '/sell', '/movers', '/watchlist', '/report', '/binders', '/mydecks', '/pnl']

async def main():
    async with async_playwright() as p:
        for width in (390, 1280):
            w, asked, errs = await visit(p, HERE, PAGES, True, width=width, shots=f'tester{width}')
            print(f'-- tester, {width}px')
            total = sum(worth(k) * q for k, q in OWN)
            check(asked >= 1 and not errs, 'the price file is read, no page errors ' + '; '.join(errs)[:300])
            check(shown(total) in w['/portfolio'], f'the collection adds up to {shown(total)}')
            check('of this value rests on good sales' in w['/portfolio'], 'and says how much of it rests on good sales')
            for k, q in OWN:
                name = f'{C[k][3]} {C[k][2]}'
                check(shown(worth(k) * q) in w['/portfolio'], f'{name}: {shown(worth(k))} in the collection')
                if ONE[k][0]: check(w['hero:/card/' + k] == shown(worth(k)), f'{name}: the same on its own page')
                else: check(shown(worth(k)) in w['/card/' + k], f'{name}: the US price on its own page too')
            check(shown(worth(GOOD)) in w[f'/set/{C[GOOD][1]}'], 'the same in its set')
            check(shown(worth(GOOD)) in w['/search'], 'the same in search')
            check(shown(worth(SOLO) * 4) in w['/deck'] and 'OneMate price' in w['/deck'], f'the deck price: 4 × {C[SOLO][2]} = {shown(worth(SOLO) * 4)}')
            check(all(w['fits:' + x] for x in PAGES), 'nothing wider than the screen')
        print('-- tester, no file')
        w, asked, errs = await visit(p, HERE, ['/portfolio', '/deck'], True, gone=True)
        check(asked >= 1 and not errs and shown(C[SOLO][6] * 4) in w['/deck'] and 'good sales' not in w['/portfolio'], 'everything as it was ' + '; '.join(errs)[:200])
        print('-- member')
        w, asked, errs = await visit(p, HERE, PAGES, False)
        check(asked == 0, 'the price file is not downloaded'); check(not errs, 'no page errors ' + '; '.join(errs)[:200])
        check(not any('OneMate price' in w[x] or 'good sales' in w[x] for x in PAGES), 'no page mentions it')
        if BASE:
            old, _, _ = await visit(p, BASE, PAGES, False)
            for x in PAGES:
                a, b = old[x].split('\n'), w[x].split('\n'); d = [(i, j) for i, j in zip(a, b) if i != j][:4]
                check(old[x] == w[x], f'{x}: word for word what master shows' + (f' {len(a)}/{len(b)} {d}' if old[x] != w[x] else ''))
    print('\nALL OK' if not fails else f'\n{len(fails)} FAILED:\n  ' + '\n  '.join(fails)); sys.exit(1 if fails else 0)
asyncio.run(main())
