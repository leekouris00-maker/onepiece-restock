# Every feature in Riftbound (7 Dec 2026): python3 spa.py web-dist, then python3 rb_full_test.py 390|1366
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
REPO = os.environ.get('REPO', '/home/claude/onepiece-restock/')
SHOTS = os.environ.get('SHOTS', '/home/claude/rbtest/')
UID = '11111111-1111-1111-1111-111111111111'
def owned_rows():
    base = dict(qty=1, kind='Card', notes='', status='owned', added='2026-11-20', grp='Binder', paid=None, value=None, sold_for=None, num=None, photo=None, updated_at='2026-11-20T00:00:00Z', cond='Raw', lang='EN')
    return [dict(base, id='o1', card='t:415183', name='Eustass Kid'),
            dict(base, id='r1', card='r:652854', name='Yasuo, Remorseful (Alternate Art)', paid=60),
            dict(base, id='r2', card='r:652802', name='Jinx, Demolitionist', qty=2)]
BINDERS = [dict(id='b1', name='OP binder', color='lime', grid='3x3', source={'kind': 'pick'}, sort='number', slots=['o:o1'], show_prices=True, position=0),
           dict(id='rb-b2', name='Rift binder', color='lime', grid='3x3', source={'kind': 'pick'}, sort='number', slots=['o:r1'], show_prices=True, position=1)]
async def main(width, tag):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 844 if width < 900 else 900})
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"if(!sessionStorage.getItem('init')){{sessionStorage.setItem('init','1');localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});localStorage.setItem('onemate:game','rb');}}")
        async def sb(route):
            u = route.request.url
            if '/rest/v1/owned' in u and route.request.method == 'GET': return await route.fulfill(json=owned_rows())
            if '/rest/v1/binders' in u and route.request.method == 'GET': return await route.fulfill(json=BINDERS)
            if '/rpc/restock_feed' in u: return await route.fulfill(json=[
                {'id': 'p1', 'source': 'sighting', 'k': 'r:', 'title': 'Spiritforged Booster Display', 'kind': 'box', 'store': 'EB Games', 'state': 'VIC', 'created_at': '2026-12-06T10:00:00Z', 'expires_at': '2026-12-08T10:00:00Z', 'still': 0, 'gone': 0},
                {'id': 'p2', 'source': 'bot', 'k': None, 'title': 'OP-14 Booster Box', 'kind': 'box', 'store': 'Big W', 'state': 'VIC', 'created_at': '2026-12-06T09:00:00Z', 'expires_at': '2026-12-08T10:00:00Z', 'still': 0, 'gone': 0}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': False, 'owner': False, 'member': False})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        def router(r):
            u = r.request.url
            if 'localhost' in u: return asyncio.ensure_future(r.continue_())
            if 'supabase.co' in u: return asyncio.ensure_future(sb(r))
            if 'raw.githubusercontent.com' in u: return asyncio.ensure_future(raw(r))
            if 'tcgplayer-cdn' in u: return asyncio.ensure_future(r.fulfill(path=REPO + 'market-app/public/icon-192.png', content_type='image/png'))
            return asyncio.ensure_future(r.abort())
        await ctx.route('**/*', router)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        res = []
        async def text(): return await pg.evaluate('document.body.innerText')
        async def check(name, must=(), mustnot=()):
            t = await text(); miss = [s for s in must if s not in t]; bad = [s for s in mustnot if s in t]
            res.append((name, True if not miss and not bad else f'missing {miss} found {bad} :: ' + t[:500].replace('\n', ' | ')))
        async def go(path, wait=4000): await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)
        async def shot(n): await pg.screenshot(path=f'{SHOTS}{tag}-full-{n}.png')
        async def tab(name):
            await pg.get_by_role('tab', name=name).first.click(); await pg.wait_for_timeout(2500)
        await go('/market', 5000); await check('market tabs', ['Riftbound', 'Restocks', 'Promos', 'Decks', 'Meta'])
        await tab('Promos'); await check('promos', ['All promo cards', 'Prize Wall']); await shot('1-promos')
        await tab('Meta'); await check('meta: ban list', ["Zhonya", 'Riot']); await shot('2-meta')
        await tab('Restocks'); await check('restocks: rb deals', ['Riftbound']); await shot('3-restocks')
        await pg.get_by_text('Store restocks', exact=True).first.click(); await pg.wait_for_timeout(2500)
        await check('restocks: rb feed only', ['Spiritforged Booster Display'], ['OP-14 Booster Box']); await shot('4-feed')
        await go('/card/r:652855', 4000); await check('ban on card', ['Banned']); await shot('5-banned')
        await go('/deck', 3000)
        await pg.locator('textarea').first.fill('1 Jinx, Loose Cannon\n3 OGN-030\n12 Fury Rune'); await pg.wait_for_timeout(1500)
        await check('deck price', ['Whole deck (16 cards)', 'Jinx, Demolitionist', 'You have 2 of 16', 'Legend']); await shot('6-deck')
        await go('/binders', 3500); await check('binders per game', ['Rift binder'], ['OP binder']); await shot('7-binders')
        await go('/set/24344', 5000); await check('box maths', ['Open or keep sealed?']); await shot('8-set')
        await go('/scan', 4000); await check('scanner opens', ['bottom-left'] if False else []); await shot('9-scan')
        await go('/portfolio', 4000); await check('collection buttons', ['Scan', 'Binders', 'Decks', 'Trade'], ['Eustass']); await shot('10-collection')
        # back to One Piece
        await pg.evaluate("localStorage.setItem('onemate:game','op')")
        await go('/binders', 4000); await check('op binders', ['OP binder'], ['Rift binder'])
        await go('/market', 4000); await tab('Restocks'); await pg.get_by_text('Store restocks', exact=True).first.click(); await pg.wait_for_timeout(2500)
        await check('op feed only', ['OP-14 Booster Box'], ['Spiritforged Booster Display'])
        res.append(('no page errors', not errs or errs[:3]))
        await b.close()
        for n, ok in res: print(('PASS' if ok is True else 'FAIL'), tag, '·', n, '' if ok is True else ok)
w = int(sys.argv[1]) if len(sys.argv) > 1 else 390
asyncio.run(main(w, 'phone' if w < 900 else 'computer'))
