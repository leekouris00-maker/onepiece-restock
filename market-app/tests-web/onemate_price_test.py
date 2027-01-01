# Browser check (1 Jan 2027): the OneMate price on a card page and its record on the owner page
# (src/onemateprice.jsx, src/ompview.js, onemate_price.py).
#   member, not a tester   no panel, and the price file is not downloaded for them (PRICE_LIVE is false)
#   tester                 a price built on the card's own sales (sources, shares, "counted as", confidence, BETA);
#                          an estimate (called an estimate, no confidence word); a card with no price; a missing file
#   owner                  /owner › Price sources: what is in use, what is waiting and why, each method's record
# Uses the real onemate_price/ files and onemate_price_model.json from the repo.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/onemate_price_test.py OUTDIR
import asyncio, glob, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
MODEL = json.load(open(REPO + 'onemate_price_model.json'))
CAT = json.load(open(REPO + 'market_catalog.json'))

found, priced = {}, set()
for f in sorted(glob.glob(REPO + 'onemate_price/[0-9]*.json')):
    j = json.load(open(f))
    for k, v in j['items'].items():
        priced.add(k)
        moved = [s for s in v['src'] if s[0] != 'sold' and abs(s[2] - s[1]) >= 0.005]
        if v['b'] == 'sales' and len(v['src']) == 2 and moved and v.get('c') and v['p'] * j['fx'] >= 60 and not v.get('f') and 'sales' not in found: found['sales'] = (k, v, j['fx'])
        if v['b'] == 'estimate' and moved and v['p'] * j['fx'] >= 60 and 'estimate' not in found: found['estimate'] = (k, v, j['fx'])
SALES, EST = found['sales'], found['estimate']
NONE = next('t:' + str(c[0]) for c in CAT['cards'] if c[5] == 'card' and c[6] and 't:' + str(c[0]) not in priced)


def aud(v):
    big = abs(v) >= 100
    return 'A$' + (f'{abs(v):,.0f}' if big else f'{abs(v):,.2f}')


fails = []
async def run(case, steps, member=False, tester=False, owner=False, files='ok', width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 1400}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        seen = {'price': 0, 'model': 0}
        async def sb(route):
            u, m = route.request.url, route.request.method
            if m == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}, {'key': 'pro_price', 'value': 'A$4.99 a month'}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': member or owner, 'source': 'stripe' if member else None})
            if '/rpc/am_tester' in u: return await route.fulfill(json=tester or owner)
            if '/rpc/am_owner' in u: return await route.fulfill(json={'owner': owner, 'claimable': False})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            if path.startswith('onemate_price/'):
                seen['price'] += 1
                if files == 'gone': return await route.fulfill(status=404, body='')
            if path == 'onemate_price_model.json':
                seen['model'] += 1
                if files == 'gone': return await route.fulfill(status=404, body='')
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
        async def go(path, wait=6500, shot=None):
            await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)
            if shot: await pg.screenshot(path=f'{OUT}/omp-{case}-{shot}.png', full_page=True)
            return await txt()
        async def panel(name):
            el = pg.get_by_test_id(name).first
            if not await el.count(): return ''
            await el.scroll_into_view_if_needed()
            await pg.screenshot(path=f'{OUT}/omp-{case}-{name}.png')
            return await el.inner_text()
        async def fits(): return await pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
        await steps(dict(go=go, txt=txt, check=check, seen=seen, pg=pg, fits=fits, panel=panel))
        check(not errs, 'no page errors' + (': ' + '; '.join(errs)[:300] if errs else ''))
        await b.close()


async def hidden(t):
    w = await t['go']('/card/' + SALES[0])
    t['check']('OneMate price' not in w and 'OneMate estimate' not in w, 'no panel for a member who is not a tester')
    t['check'](t['seen']['price'] == 0, 'the price file is not downloaded')

async def tester_sales(t):
    k, v, fx = SALES
    w = await t['go']('/card/' + k, shot='card')
    p = await t['panel']('omp')
    t['check']('OneMate price' in w and aud(v['p'] * fx) in p, f'the price in A$ ({aud(v["p"] * fx)})')
    t['check']('from 2 sources' in p and 'eBay sold' in p and 'TCGplayer' in p, 'both sources named')
    own = {s[0]: s for s in v['src']}
    t['check'](aud(own['sold'][1] * fx) in p and aud(own['tcg'][1] * fx) in p, 'each source’s own figure is shown')
    t['check'](f'counted as {aud(own["tcg"][2] * fx)}' in p and p.count('counted as') == 1, 'the guide says what it was counted as; the card’s own sales are never moved')
    t['check']('of the price' in p and 'Confidence' in p and v['c'].capitalize() in p, 'shares and the confidence word')
    t['check'](f'{v["sold"][0]} sale day' in p, 'how many sale days are behind it')
    t['check']('BETA' in w and 'The OneMate price is being tested' in w, 'marked as being tested')
    t['check']('Market intelligence' in w, 'it sits beside what the page already shows; nothing is replaced')
    t['check'](await t['fits'](), 'fits a 390px phone')

async def tester_estimate(t):
    k, v, fx = EST
    w = await t['go']('/card/' + k)
    p = await t['panel']('omp')
    t['check']('OneMate estimate' in w and aud(v['p'] * fx) in p, f'called an estimate ({aud(v["p"] * fx)})')
    t['check']('not a sold price' in p and 'Confidence' not in p, 'says it is not a sold price; no confidence word')
    t['check'](f'counted as {aud(v["src"][0][2] * fx)}' in p and aud(v['src'][0][1] * fx) in p, 'the guide’s own figure beside what it was counted as')
    t['check']('of the price' not in p, 'one source: no share')

async def tester_none(t):
    w = await t['go']('/card/' + NONE)
    t['check']('No OneMate price for this card yet' in w and (await t['pg'].get_by_test_id('omp').count()) == 0, 'a card with no price says so and shows no figure')

async def tester_gone(t):
    w = await t['go']('/card/' + SALES[0])
    t['check']('No OneMate price for this card yet' in w, 'a missing file: the same plain line')
    t['check'](t['seen']['price'] >= 1, 'the file was asked for')

async def owner_sources(t):
    w = await t['go']('/owner', 5000)
    t['check']('Price sources' in w, 'the section is listed')
    await t['pg'].get_by_text('Price sources', exact=True).locator('visible=true').first.click(); await t['pg'].wait_for_timeout(2500)
    w = await t['txt']()
    await t['pg'].screenshot(path=f'{OUT}/omp-owner-sources.png', full_page=True)
    en = MODEL['walk_forward']['en']
    t['check']('English cards' in w and 'Japanese cards' in w and f'Built {MODEL["built"]}' in w, 'both languages and the build date')
    t['check']('In the price now: eBay sold, TCGplayer' in w, 'what is in the price now')
    t['check']('Cardmarket is measured but not used yet: ' + MODEL['not_in_use']['en:cm'] in w, 'what is waiting, and why')
    t['check'](f'{en["all"]["onemate"]["mae"]:g}% off' in w and f'{en["all"]["today"]["mae"]:g}% off' in w and 'What the page shows today' in w, 'the OneMate price beside what the page shows today')
    t['check'](f'{en["all"]["onemate"]["n"]:,} checks' in w, 'every figure has its number of checks')
    t['check']('Does Cardmarket help?' in w and 'With its own sales hidden' in w, 'the Cardmarket check and the estimate check')
    t['check']('too few to say' in w, 'Japanese Cardmarket: too few cards, so no figure')
    t['check'](await t['fits'](), 'fits a 390px phone')

async def owner_gone(t):
    w = await t['go']('/owner', 5000)
    await t['pg'].get_by_text('Price sources', exact=True).locator('visible=true').first.click(); await t['pg'].wait_for_timeout(2000)
    w = await t['txt']()
    t['check']('hasn’t been built yet' in w and '% off' not in w, 'no model file: says so, no figure')


async def main():
    await run('member', hidden, member=True)
    await run('tester-sales', tester_sales, tester=True)
    await run('tester-estimate', tester_estimate, tester=True)
    await run('tester-none', tester_none, tester=True)
    await run('tester-gone', tester_gone, tester=True, files='gone')
    await run('owner', owner_sources, owner=True)
    await run('owner-wide', owner_sources, owner=True, width=1280)
    await run('owner-gone', owner_gone, owner=True, files='gone')
    print('\nALL OK' if not fails else f'\n{len(fails)} FAILED:\n  ' + '\n  '.join(fails))
    sys.exit(1 if fails else 0)

asyncio.run(main())
