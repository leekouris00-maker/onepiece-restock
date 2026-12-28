# Browser check (28 Dec 2026): what a member who isn't a tester must not see (src/buy.jsx, src/palette.jsx, app/help.jsx),
# the watchlist while it loads or fails (src/data.js loadFavs) and no email on the poster (src/posterview.jsx).
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/prelaunch_test.py   (BASE= another address)
import asyncio, json, os
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
BASE = os.environ.get('BASE', 'http://localhost:8765')
UID, KEY = '11111111-1111-1111-1111-111111111111', 't:485262'
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
FAV = {'user_id': UID, 'card': KEY, 'below': 50, 'above': None, 'deal_below': None, 'deal_nm': False, 'notified': None, 'notified_at': None, 'created_at': '2026-12-01T00:00:00Z'}

async def run(p, case, tester=False, favs='ok'):
    print(case)
    st = {'favs': favs, 'saved': []}
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await b.new_context(viewport={'width': 390, 'height': 2600})
    sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
            'user': {'id': UID, 'email': 'private.name@example.com', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
    await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
    async def sb(r):
        u, m = r.request.url, r.request.method
        if m == 'OPTIONS': return await r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}, body='ok')
        if '/rest/v1/watchlist' in u:
            if m == 'POST': st['saved'].append(json.loads(r.request.post_data)); return await r.fulfill(status=201, json=[])
            if 'card=eq' in u: return await r.fulfill(json=[FAV])
            if st['favs'] == 'slow': await asyncio.sleep(6)
            if st['favs'] == 'fail': return await r.fulfill(status=500, json={'code': 'XX000', 'message': 'upstream timed out'})
            if st['favs'] == 'missing': return await r.fulfill(status=404, json={'code': 'PGRST205', 'message': "Could not find the table 'public.watchlist' in the schema cache"})
            return await r.fulfill(json=[FAV])
        if '/rest/v1/app_settings' in u: return await r.fulfill(json=[{'key': 'pro_live', 'value': True}])
        if '/rpc/my_plan' in u: return await r.fulfill(json={'live': True, 'owner': False, 'member': False})
        if '/rpc/am_tester' in u: return await r.fulfill(json=tester)
        if '/rpc/am_owner' in u: return await r.fulfill(json={'owner': False, 'claimable': False})
        if '/rpc/' in u: return await r.fulfill(json=None)
        if '/auth/v1/user' in u: return await r.fulfill(json=sess['user'])
        return await r.fulfill(json=[])
    async def raw(r):
        f = REPO + r.request.url.split('/master/', 1)[1].split('?')[0]
        return await (r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else r.fulfill(status=404, body=''))
    async def go(r):
        u = r.request.url
        if u.startswith(BASE): return await r.continue_()
        if 'supabase.co' in u: return await sb(r)
        if 'raw.githubusercontent' in u: return await raw(r)
        return await r.fulfill(status=404, body='')
    await ctx.route('**/*', go)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    async def text(path, wait=5000):
        await pg.goto(BASE + path); await pg.wait_for_timeout(wait); return await pg.inner_text('body')
    if favs == 'ok':
        t = await text('/card/' + KEY); check('eBay Australia' in t, 'card page: buy box there'); check(('Check the price' in t) == tester, 'card page: Check the price only for testers')
        t = await text('/help', 3500); check(('(beta)' in t) == tester, 'All functions: beta tools only for testers'); check('Sign in to use this' not in t, 'no "Sign in to use this" when signed in'); check('Points shop' in t and '(preview)' not in t, 'Points shop, no (preview)')
        await pg.keyboard.press('Control+k'); await pg.wait_for_timeout(600); await pg.keyboard.type('https://www.ebay.com.au/itm/123456789012'); await pg.wait_for_timeout(600)
        check(('Check this deal' in await pg.inner_text('body')) == tester, 'pasted eBay link: Check this deal only for testers')
        await text('/poster'); lab = await pg.locator('[aria-label^="Wanted poster"]').first.get_attribute('aria-label')
        check('private' not in lab and 'Collector' in lab, f'poster: no email in the name ({lab})')
    else:
        t = await text('/account', 2500); check('.sql' not in t, 'Profile: no SQL file named')
        check(('saved on this device only' in t) == (favs == 'missing'), 'Profile: device-only line only when the table is missing')
        await text('/card/' + KEY, 5000); btn = pg.get_by_text('Watch this card').first
        if favs == 'fail' and await btn.count():
            await btn.click(); await pg.wait_for_timeout(1200)
            check(len(st['saved']) == 1 and st['saved'][0].get('below') == 50, f"failed load: starring saves to the account and keeps the alert already there {st['saved']}")
    check(not errs, f'no page errors {errs[:2]}'); await b.close()

async def main():
    async with async_playwright() as p:
        await run(p, 'member, not a tester'); await run(p, 'tester', tester=True)
        await run(p, 'watchlist slow', favs='slow'); await run(p, 'watchlist fails', favs='fail'); await run(p, 'table missing', favs='missing')
    print('all passed' if not fails else f'{len(fails)} FAILED'); raise SystemExit(1 if fails else 0)
asyncio.run(main())
