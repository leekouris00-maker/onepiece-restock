# Browser check of where Japanese promos came from (13 Dec 2026): Market › Promos (English + Japanese, "BASE SHOP" pick,
# search by source), a card page's "From:" line and version chips, and the main Search finding "base shop".
# Supabase and raw GitHub files are stubbed (raw files come from this repo). Usage:
#   python tests-web/spa.py web-dist &   then   python tests-web/promo_sources_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
fails = []

def check(case, cond, what):
    print(('ok   ' if cond else 'FAIL ') + case + ': ' + what)
    if not cond: fails.append(case + ': ' + what)

async def main(width):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 2400}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        async def sb(route):
            u = route.request.url
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': True, 'source': 'stripe'})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        case = f'{width}px'

        # Market › Promos
        await pg.goto('http://localhost:8765/market?tab=promos'); await pg.wait_for_timeout(9000)
        t = await pg.evaluate('document.body.innerText')
        if 'Skip' in t: await pg.get_by_text('Skip', exact=True).first.click(); await pg.wait_for_timeout(800)
        check(case, 'All promo cards' in t and 'EN + JP' in t, 'Promos tab shows the language menu')
        await pg.screenshot(path=f'{OUT}/{case}-promos.png', full_page=True); await pg.get_by_label('Where it came from', exact=False).first.click(); await pg.wait_for_timeout(600); await pg.get_by_text('BASE SHOP', exact=True).last.click(force=True); await pg.wait_for_timeout(1500)
        t = await pg.evaluate('document.body.innerText')
        await pg.screenshot(path=f'{OUT}/{case}-promos-baseshop.png', full_page=True)
        check(case, '6 cards matching “BASE SHOP”' in t, 'BASE SHOP pick finds the 6 BASE SHOP cards')
        check(case, 'Enel' in t and 'Usopp' in t and 'Perona' in t, 'Enel, Usopp, Perona listed')
        check(case, 'JP BASE SHOP Limited Card Collection Vol. 1' in t, 'rows say where they came from')
        box = pg.get_by_placeholder('Search promos', exact=False).first
        await box.fill('flagship 2024 winner'); await pg.wait_for_timeout(1500)
        t = await pg.evaluate('document.body.innerText')
        check(case, 'Flagship Battle Apr 2024 winner prize' in t or 'Flagship Battle Jan 2024 winner prize' in t, 'search by source words')
        await box.fill('treasure cup'); await pg.wait_for_timeout(1500)
        t = await pg.evaluate('document.body.innerText')
        check(case, 'Treasure Cup' in t, 'English promos still searchable by their source (TCGplayer name)')

        # card page: Usopp's BASE SHOP version
        await pg.goto('http://localhost:8765/card/j%3AOP10-042_p3'); await pg.wait_for_timeout(8000)
        t = await pg.evaluate('document.body.innerText')
        await pg.screenshot(path=f'{OUT}/{case}-card-usopp.png', full_page=True)
        check(case, 'From: BASE SHOP Limited Card Collection Vol. 1' in t, 'card page From: line')
        check(case, 'BASE SHOPリミテッドカードコレクションvol.1' in t, 'Bandai wording under it')
        check(case, 'Japanese · Official Playmat Limited Edition Vol. 3' in t and 'Japanese · Mera Mera no Mi Battle top-placing prize' in t,
              'other versions named by where they came from')
        await pg.get_by_text('From:', exact=False).first.click(force=True); await pg.wait_for_timeout(3000)
        t = await pg.evaluate('document.body.innerText')
        check(case, '6 cards matching “BASE SHOP Limited Card Collection Vol. 1”' in t, 'From: opens every promo from it')

        # main search
        await pg.goto('http://localhost:8765/search'); await pg.wait_for_timeout(7000)
        await pg.locator('input').first.fill('base shop enel'); await pg.wait_for_timeout(2500)
        t = await pg.evaluate('document.body.innerText')
        await pg.screenshot(path=f'{OUT}/{case}-search.png', full_page=False)
        check(case, 'OP05-098' in t and 'BASE SHOP' in t, 'Search "base shop enel" finds the BASE SHOP Enel')
        check(case, not errs, 'no page errors ' + (str(errs[:2]) if errs else ''))
        await b.close()

async def all_():
    for w in (390, 1300): await main(w)
asyncio.run(all_())
print('FAILED: ' + '; '.join(fails) if fails else 'ALL OK')
sys.exit(1 if fails else 0)
