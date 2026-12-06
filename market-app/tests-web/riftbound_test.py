# Riftbound game switch (7 Dec 2026): python3 spa.py web-dist, then python3 riftbound_test.py 390 (phone) or 1366 (computer).
# Collection, watchlist and prices switch with the game; One Piece-only tools hide; real riftbound_catalog.json from the repo.
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
REPO=os.environ.get('REPO', '/home/claude/onepiece-restock/')
UID='11111111-1111-1111-1111-111111111111'
SHOTS=os.environ.get('SHOTS', '/tmp/')
def owned_rows():
    base=dict(qty=1, kind='Card', notes='', status='owned', added='2026-11-20', grp='Binder', paid=None, value=None, sold_for=None, num=None, photo=None, updated_at='2026-11-20T00:00:00Z', cond='Raw', lang='EN')
    return [dict(base, id='o1', card='t:415183', name='Eustass Kid'),
            dict(base, id='o3', card='t:408197', name='Starter deck', kind='Sealed', cond='Sealed', value=400),
            dict(base, id='r1', card='r:652854', name='Yasuo, Remorseful (Alternate Art)', paid=60),
            dict(base, id='r2', card='r:653102', name='Ahri, Nine-Tailed Fox (Signature)', cond='PSA 10', grp='Slabs'),
            dict(base, id='r3', card='r:m-r3', name='Riftbound playmat', kind='Other', cond='Sealed', value=45)]
async def main(width, tag):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':width,'height':844 if width<900 else 900})
        sess={'access_token':'x','token_type':'bearer','expires_in':999999,'expires_at':4102444800,'refresh_token':'r','user':{'id':UID,'email':'t@x','aud':'authenticated','role':'authenticated'}}
        await ctx.add_init_script(f"if(!sessionStorage.getItem('init')){{sessionStorage.setItem('init','1');localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});localStorage.setItem('getStartedClosed','true');}}")
        saved=[]
        async def sb(route):
            u=route.request.url
            if '/rest/v1/owned' in u and route.request.method=='GET': return await route.fulfill(json=owned_rows())
            if '/rest/v1/owned' in u: saved.append(route.request.post_data); return await route.fulfill(json=[])
            if '/rest/v1/watchlist' in u and route.request.method=='GET': return await route.fulfill(json=[{'card':'r:652850','below':None,'above':None,'created_at':'2026-12-01T00:00:00Z','deal_below':None,'notified':None,'notified_at':None},{'card':'t:415183','below':None,'above':None,'created_at':'2026-12-01T00:00:00Z','deal_below':None,'notified':None,'notified_at':None}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live':False,'owner':False,'member':False})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path=route.request.url.split('/master/',1)[1].split('?')[0]
            f=REPO+path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        def router(r):
            u=r.request.url
            if 'localhost' in u: return asyncio.ensure_future(r.continue_())
            if 'supabase.co' in u: return asyncio.ensure_future(sb(r))
            if 'raw.githubusercontent.com' in u: return asyncio.ensure_future(raw(r))
            if 'tcgplayer-cdn' in u: return asyncio.ensure_future(r.fulfill(path='/home/claude/onepiece-restock/market-app/public/icon-192.png', content_type='image/png'))
            return asyncio.ensure_future(r.abort())
        await ctx.route('**/*', router)
        pg = await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        res=[]
        async def text(): return await pg.evaluate('document.body.innerText')
        async def check(name, must=(), mustnot=()):
            t=await text(); miss=[s for s in must if s not in t]; bad=[s for s in mustnot if s in t]
            res.append((name, True if not miss and not bad else f'missing {miss} found {bad} :: '+t[:400].replace('\n',' | ')))
        async def go(path, wait=4000): await pg.goto('http://localhost:8765'+path); await pg.wait_for_timeout(wait)
        async def shot(n): await pg.screenshot(path=f'{SHOTS}{tag}-{n}.png')
        await go('/', 5000); await check('home op', ['One Piece']); await shot('1-home-op')
        await go('/portfolio'); await check('collection op only', ['Eustass Kid'], ['Yasuo', 'playmat'])
        # switch
        await go('/', 4000)
        await pg.get_by_label('Game: One Piece. Change game').first.click(); await pg.wait_for_timeout(1200)
        await check('sheet', ['Which game?', 'Riftbound']); await shot('2-sheet')
        await pg.get_by_role('radio', name='Riftbound').first.click(); await pg.wait_for_timeout(3500)
        await go('/portfolio')
        await check('collection rb', ['Yasuo', 'Ahri', 'Riftbound playmat'], ['Eustass Kid', 'Starter deck']); await shot('3-collection-rb')
        await go('/market', 5000); await check('market rb', ['Riftbound', 'Main sets', 'Origins', 'Rising this week'], ['Restocks', 'Ban list', 'Deck sets']); await shot('4-market-rb')
        await go('/', 5000); await check('home rb', ['Riftbound', 'Collection value'], ['Scan your first card']); await shot('5-home-rb')
        await go('/search', 3000)
        inp = pg.locator('input').first; await inp.fill('ogn 76'); await pg.wait_for_timeout(1500)
        await check('search number', ['Yasuo, Remorseful']); await shot('6-search')
        await inp.fill('ahri signature'); await pg.wait_for_timeout(1500); await check('search words', ['Ahri, Nine-Tailed Fox'])
        await go('/card/r:652854', 4000); await check('card page', ['OGN-076a', 'Yasuo', 'Add more', 'Open on TCGplayer'], ['Add Japanese copy', 'Japanese version']); await shot('7-card')
        hrefs = await pg.evaluate("[...document.querySelectorAll('img')].map(i=>i.src).filter(s=>s.includes('tcgplayer'))")
        res.append(('card picture from TCGplayer', True if any('652854' in h for h in hrefs) else hrefs[:3]))
        await go('/watchlist', 3000); await check('watchlist rb only', ['Sona'], ['Eustass'])
        await go('/item/new', 3000)
        await pg.locator('input').first.fill('Test binder RB'); await pg.wait_for_timeout(500)
        await go('/', 4000); await check('still rb after reload', ['Riftbound'])
        # palette command / sheet back to op
        await pg.get_by_label('Game: Riftbound. Change game').first.click(); await pg.wait_for_timeout(1000)
        await pg.get_by_role('radio', name='One Piece').first.click(); await pg.wait_for_timeout(3500)
        await go('/portfolio'); await check('back to op', ['Eustass Kid'], ['Yasuo'])
        await go('/market', 4000); await check('market op tabs back', ['Restocks', 'Meta', 'Promos'])
        res.append(('no page errors', not errs or errs[:3]))
        await b.close()
        for n,ok in res: print(('PASS' if ok is True else 'FAIL'), tag, '·', n, '' if ok is True else ok)
w = int(sys.argv[1]) if len(sys.argv) > 1 else 390
asyncio.run(main(w, 'phone' if w < 900 else 'computer'))
