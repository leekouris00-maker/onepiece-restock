# Browser check (27 Dec 2026): the currency choice. The exchange rates here are made up (round numbers).
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/currency_test.py [folder for screenshots]
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CAT = json.load(open(REPO + 'market_catalog.json', encoding='utf-8'))
FX, K = CAT['meta']['fx'], 't:' + max((c for c in CAT['cards'] if c[5] == 'card' and c[6] and re.match(r'OP\d\d-\d{3}$', c[2])), key=lambda c: c[6])[0]
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)

async def run(p, case, rates, width=390, saved=None):
    print(case)
    cat = {**CAT, 'meta': {**{k: v for k, v in CAT['meta'].items() if k != 'rates'}, **({'rates': rates} if rates else {})}}
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await b.new_context(viewport={'width': width, 'height': 900})
    await ctx.add_init_script("localStorage.setItem('pref:toured', '1');" + (f"if (!localStorage.getItem('cur')) localStorage.setItem('cur', '{saved}');" if saved else ''))
    async def raw(route):
        path = route.request.url.split('/master/', 1)[1].split('?')[0]
        if path == 'market_catalog.json': return await route.fulfill(json=cat)
        await (route.fulfill(path=REPO + path, content_type='application/json') if os.path.isfile(REPO + path) else route.fulfill(status=404, body=''))
    async def any_(r):
        u = r.request.url
        if 'localhost' in u: await r.continue_()
        elif 'raw.githubusercontent.com' in u: await raw(r)
        elif 'supabase.co' in u: await r.fulfill(json=[], headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'})
        else: await r.abort()
    await ctx.route('**/*', any_)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    async def go(path, wait): 
        await pg.goto('http://localhost:8765' + path); await pg.get_by_text(wait).first.wait_for(timeout=25000); await pg.wait_for_timeout(1200)
        return await pg.inner_text('body')
    async def shot(n):
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/{n}.png')
    t = await go('/settings', 'A$ Australian')
    if not rates:
        check('£ British' not in t and 'US$ American' in t, 'no rates yet: only A$ and US$ offered')
        t = await go('/card/' + K, 'US$1 =')
        check('US$1 = A$' in t and '£' not in t, 'a saved £ choice shows A$ meanwhile')
        check(await pg.evaluate("localStorage.getItem('cur')") == saved, 'and the choice is kept')
    else:
        check(all(x in t for x in ['US$ American', '£ British', '€ Euro', 'NZ$ New Zealand']), 'all five offered')
        for label, sym, line in [('£ British', '£', '£0.8'), ('€ Euro', '€', '€0.9'), ('NZ$ New Zealand', 'NZ$', 'NZ$1.7'), ('US$ American', 'US$', f'A${FX}'), ('A$ Australian', 'A$', f'A${FX}')]:
            await go('/settings', '£ British'); await pg.get_by_text(label, exact=True).click(); await pg.wait_for_timeout(400)
            if sym == '£': await shot(f'settings-{width}')
            t = await go('/card/' + K, 'US$1 =')
            check(re.search(re.escape(sym) + r'[\d,]+', t) and f'US$1 = {line}' in t, f'{label}: card page follows, small print agrees')
            check('NaN' not in t and 'undefined' not in t, f'{label}: no broken numbers')
            if sym == '£':
                await shot(f'card-{width}')
                await pg.get_by_text('Price alert', exact=True).first.click(); await pg.wait_for_timeout(500)
                box = pg.get_by_label('Tell me if it drops to (£)')
                if not await box.count(): box = pg.locator('input[inputmode=decimal]').first
                check('Tell me if it drops to (£)' in await pg.inner_text('body'), 'alert box asks in £')
                await box.fill('80'); await pg.get_by_text('Set alert', exact=True).click(); await pg.wait_for_timeout(900)
                favs = await pg.evaluate("Object.entries(localStorage).filter(([k, v]) => v.includes('\"below\"')).map(x => x[1]).join()")
                want = round(80 / 0.8 * FX, 2); check(f'"below":{want:g}' in favs, f'£80 saved as A${want:g}')
                t = await go('/watchlist', 'alert below'); check('alert below £80.00' in t, 'watchlist reads it back as £80')
                await shot(f'watchlist-{width}')
        t = await go('/', 'Rising'); check('A$' in t and '£' not in t, 'back to A$ on Home')
    check(not errs, f'no page errors {errs[:1]}')
    await b.close()

async def main():
    async with async_playwright() as p:
        R = {'GBP': 0.8, 'EUR': 0.9, 'NZD': 1.7}
        await run(p, 'phone', R)
        await run(p, 'computer', R, width=1280)
        await run(p, 'price file without rates', None, saved='GBP')
    print('ALL OK' if not fails else f'{len(fails)} FAILED'); sys.exit(bool(fails))
asyncio.run(main())
