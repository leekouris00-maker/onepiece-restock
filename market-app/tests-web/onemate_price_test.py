# Browser check (1 Jan 2027): the OneMate price on a card page and its record on the owner page
# (src/onemateprice.jsx, src/ompview.js, onemate_price.py).
#   member, not a tester   the page as it was: no OneMate price anywhere, and the price file is not downloaded
#   tester                 no source is named in the OneMate price (1 Jan 2027): "Recent sales", "US price guide"; the
#                          owner alone sees which source each figure is
#   tester                 ONE main figure: the OneMate price on top (each figure behind it under it, confidence,
#                          BETA), "How this price is worked out" further down with the same figure, Market
#                          intelligence with no value of its own; an estimate (called an estimate); a card with no
#                          price and a missing file (the page leads with what it always has); a Japanese card (the
#                          panel as it was); a Pro tester (the buying guide set around the figure on top)
#   owner                  /owner › Price sources: what is in use, what is waiting and why, each method's record
#   2 Jan 2027: the rating and its one-sentence reason, "More about this price" (closed until asked), a card whose sales
#                          can't make a price (why, and no figure), two sale days (an estimate), no "Good buy" line under a low rating
# Uses the real onemate_price/ files and onemate_price_model.json from the repo. They have to be version 2: run
# `python onemate_price.py` first when they aren't.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/onemate_price_test.py OUTDIR
import asyncio, glob, json, os, re, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
MODEL = json.load(open(REPO + 'onemate_price_model.json'))
CAT = json.load(open(REPO + 'market_catalog.json'))
CATFX = CAT['meta']['fx']          # the page's own A$ rate: the main figure and everything under it use this one

CARDS = {'t:' + str(c[0]) for c in CAT['cards'] if c[5] == 'card' and c[6]}      # a sealed product or a DON!! card has no main figure
found = {}
for f in sorted(glob.glob(REPO + 'onemate_price/[0-9]*.json')):
    j = json.load(open(f))
    for k, v in j['items'].items():
        if k not in CARDS: continue
        if v.get('no'): found.setdefault('no:' + v['no'], (k, v, j['fx'])); continue
        if v.get('cf') == 'insufficient' and v['p'] * j['fx'] >= 30: found.setdefault('thin', (k, v, j['fx']))
        if v.get('cf') in ('high', 'very_high') and v.get('ch', {}).get('30', [0, 0])[1] >= 5 and abs(v['ch']['30'][0]) >= 1 and v.get('au') and not v.get('f'): found.setdefault('rich', (k, v, j['fx']))
        moved = [s for s in v['src'] if s[0] != 'sold' and abs(s[2] - s[1]) >= 0.005]
        if v['b'] == 'sales' and len(v['src']) == 2 and moved and v.get('cf') in ('high', 'moderate') and v['p'] * j['fx'] >= 60 and not v.get('f') and 'sales' not in found: found['sales'] = (k, v, j['fx'])
        if v['b'] == 'estimate' and moved and v['p'] * j['fx'] >= 60 and 'estimate' not in found: found['estimate'] = (k, v, j['fx'])
if 'sales' not in found: sys.exit('onemate_price/ is from before version 2: run `python onemate_price.py` first')
SALES, EST, THIN, RICH = found['sales'], found['estimate'], found.get('thin'), found.get('rich')
WHYNOT = found.get('no:sales_disagree') or found.get('no:sources_disagree')
WORD = {'very_high': 'Very high', 'high': 'High', 'moderate': 'Moderate', 'low': 'Low'}
# a Japanese card with a price (its page has no main figure: the panel stays as it was)
JP = next((k, v, j['fx']) for f in sorted(glob.glob(REPO + 'onemate_price/jp-*.json')) for j in [json.load(open(f))] for k, v in j['items'].items() if v.get('b') == 'sales')
# a card with a sales-built price AND a Market intelligence value with resale scenarios (for the Pro buying guide)
def _guide():
    for f in sorted(glob.glob(REPO + 'market_intel/[0-9]*.json')):
        mi = json.load(open(f)); pf = REPO + 'onemate_price/' + os.path.basename(f)
        if not os.path.isfile(pf): continue
        op = json.load(open(pf))['items']
        for k, e in mi['items'].items():
            v = op.get(k)
            if e.get('ok') and e.get('sc') and v and v.get('b') == 'sales' and v.get('cf') in ('high', 'moderate') and 0.4 <= v['p'] / e['sc']['typical'] <= 2.5 and abs(v['p'] / e['w']['90']['estimate'] - 1) > 0.05: return k, v, e
GUIDE = _guide()
NONE = EST[0]                      # served without its entry (files='without'): since version 2 nearly every card has one


def aud(v):
    big = abs(v) >= 100
    return 'A$' + (f'{abs(v):,.0f}' if big else f'{abs(v):,.2f}')
def shown(usd):      # src/currency.js show(): two decimals under 1,000
    v = usd * CATFX
    return 'A$' + (f'{v:,.0f}' if abs(v) >= 1000 else f'{v:,.2f}')


NAMES = re.compile(r'ebay|tcgplayer|cardmarket', re.I)      # the OneMate price names none of them (src/ompview.js PLAIN)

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
            if files == 'without' and path.startswith('onemate_price/'):
                j = json.load(open(f)); j['items'].pop(NONE, None)
                return await route.fulfill(json=j)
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
    w = await t['go']('/card/' + SALES[0], shot='card')
    hero = await t['panel']('price-hero')
    t['check']('OneMate' not in w, 'no OneMate price anywhere for a member who is not a tester')
    t['check']('Selling for now on eBay' in hero or 'from TCGplayer' in hero, 'the page leads with what it always has')
    t['check'](t['seen']['price'] == 0, 'the price file is not downloaded')

async def tester_sales(t):
    k, v, fx = SALES
    w = await t['go']('/card/' + k, shot='card')
    own = {s[0]: s for s in v['src']}
    hero = await t['panel']('price-hero')
    t['check']('OneMate price · from recent sales and price guides' in hero and shown(v['p']) in hero, f'the OneMate price leads the page ({shown(v["p"])})')
    t['check']((await t['pg'].get_by_test_id('hero-price').inner_text()) == shown(v['p']), 'it is the big figure')
    t['check'](shown(own['sold'][1]) in hero and shown(own['tcg'][1]) in hero and 'Recent sales' in hero and 'US price guide' in hero, 'each figure behind it is under it, called by its kind')
    t['check'](not NAMES.search(hero), 'no source is named on top')
    t['check']('of the price' in hero and f'{WORD[v["cf"]]} confidence' in hero and 'BETA' in hero, 'shares, the confidence word and BETA')
    t['check']('Selling for now on eBay' not in w and 'from TCGplayer ·' not in hero, 'the old main figure is gone: one figure leads')
    p = await t['panel']('omp')
    t['check']('How this price is worked out' in w and shown(v['p']) in p, 'further down: how it is worked out, with the same figure')
    t['check'](shown(own['sold'][1]) in p and shown(own['tcg'][1]) in p, 'the same figures as on top')
    t['check'](not NAMES.search(p) and 'Recent sales' in p and 'US price guide' in p and 'Only you, the owner' not in p, 'no source is named in the working either')
    t['check'](f'counted as {shown(own["tcg"][2])}' in p and p.count('counted as') == 1, 'the guide says what it was counted as; the card’s own sales are never moved')
    t['check']('of the price' in p and 'Confidence ' not in p, 'shares; the confidence word is not repeated as a row of its own')
    t['check'](hero.count('confidence') == 1 and 'Based on' in hero and 'matching sale' in hero, 'one sentence says what the confidence rests on')
    t['check'](f'{v["sold"][0]} sale day' in p, 'how many sale days are behind it')
    t['check']('The OneMate price is being tested' in w, 'marked as being tested')
    t['check']('Market intelligence' in w and 'Estimated market value' not in w, 'Market intelligence gives no value of its own')
    t['check'](await t['fits'](), f'fits {t["pg"].viewport_size["width"]}px')

async def tester_rich(t):
    k, v, fx = RICH
    w = await t['go']('/card/' + k, shot='card')
    hero = await t['panel']('price-hero')
    t['check']('30 days' in hero, 'the 30-day change is beside the price')
    t['check']('Likely range' not in w, 'the details are closed until asked for')
    await t['pg'].get_by_test_id('omp-more').click(); await t['pg'].wait_for_timeout(400)
    f = await t['panel']('omp-facts')
    t['check'](f'{shown(v["r"][0])} to {shown(v["r"][1])}' in f and 'Likely range' in f, 'the range')
    t['check'](shown(v['au'][0]) in f and 'Sold in Australia' in f, 'the Australian middle')
    t['check']('Change over 30 days' in f and 'within' in f, 'the change, and how close prices like it get')
    t['check'](not NAMES.search(f), 'no source named')
    t['check'](await t['fits'](), 'fits with the details open')

async def tester_thin(t):
    k, v, fx = THIN
    w = await t['go']('/card/' + k, shot='card')
    hero = await t['panel']('price-hero')
    t['check']('OneMate estimate · too few sales for a price' in hero and ' confidence' not in hero, 'two sale days: an estimate, no confidence word')
    t['check']('Too few sales to rate' in hero, 'and it says how few')
    t['check'](not re.search(r'Good buy\s*under', w), 'no good-buy line against it')

async def tester_whynot(t):
    k, v, fx = WHYNOT
    w = await t['go']('/card/' + k, shot='card')
    hero = await t['panel']('price-hero')
    t['check']('OneMate' not in hero, 'no OneMate figure on top')
    t['check']('too far apart' in w and (await t['pg'].get_by_test_id('omp').count()) == 0, 'and the page says why')

async def tester_estimate(t):
    k, v, fx = EST
    w = await t['go']('/card/' + k, shot='card')
    hero = await t['panel']('price-hero')
    t['check']('OneMate estimate' in hero and 'not a sold price' in hero and shown(v['p']) in hero, f'called an estimate on top ({shown(v["p"])})')
    t['check']('confidence' not in hero and 'Sales on record' in hero and 'None yet' in hero and not NAMES.search(hero), 'no confidence word; says it has no sales on record; no source named')
    p = await t['panel']('omp')
    t['check']('How this estimate is worked out' in w and 'not a sold price' in p and not NAMES.search(p), 'the working calls it an estimate too, and names no source')
    t['check'](f'counted as {shown(v["src"][0][2])}' in p and shown(v['src'][0][1]) in p, 'the guide’s own figure beside what it was counted as')
    t['check']('of the price' not in p, 'one source: no share')
    t['check']('Estimated market value' not in w, 'no second value')

async def tester_none(t):
    w = await t['go']('/card/' + NONE)
    hero = await t['panel']('price-hero')
    t['check']('No OneMate price for this card yet' in w and (await t['pg'].get_by_test_id('omp').count()) == 0, 'a card with no price says so and shows no figure')
    t['check']('OneMate' not in hero and ('Selling for now on eBay' in hero or 'from TCGplayer' in hero), 'the page leads with what it always has')

async def tester_gone(t):
    w = await t['go']('/card/' + SALES[0])
    hero = await t['panel']('price-hero')
    t['check']('No OneMate price for this card yet' in w, 'a missing file: the same plain line')
    t['check']('OneMate' not in hero and ('Selling for now on eBay' in hero or 'from TCGplayer' in hero), 'and the page leads with what it always has')
    t['check'](t['seen']['price'] >= 1, 'the file was asked for')

async def tester_japanese(t):
    k, v, fx = JP
    w = await t['go']('/card/' + k, shot='card')
    p = await t['panel']('omp')
    t['check']((await t['pg'].get_by_test_id('price-hero').count()) == 0, 'a Japanese card’s page has no main figure')
    t['check']('OneMate price' in w and aud(v['p'] * fx) in p and 'How this price is worked out' not in w, f'its panel is as it was ({aud(v["p"] * fx)})')
    t['check'](not NAMES.search(p) and 'Recent sales' in p, 'and names no source')

async def owner_card(t):
    k, v, fx = SALES
    w = await t['go']('/card/' + k, shot='card')
    hero = await t['panel']('price-hero')
    t['check']('OneMate price · from 2 sources' in hero and 'eBay sold' in hero and 'TCGplayer' in hero, 'the owner sees which source each figure is, on top')
    p = await t['panel']('omp')
    t['check']('eBay sold' in p and 'TCGplayer' in p and 'Only you, the owner, see which source each figure is' in w, 'and in the working, with a line saying only the owner sees it')

async def tester_pro(t):
    k, v, e = GUIDE
    w = await t['go']('/card/' + k, shot='card')
    hero = await t['panel']('price-hero')
    t['check'](shown(v['p']) in hero, f'the OneMate price leads ({shown(v["p"])})')
    mi = await t['panel']('intel')
    t['check']('Estimated market value' not in w and 'Sales evidence' not in mi and ('Range of its sales' in mi or 'Range of its 3 sales' in mi), 'Market intelligence: the range, no value and no second rating of its own')
    g = await t['panel']('buying-guide')
    note = await t['panel']('guide-around')
    t['check'](f'set around the OneMate price ({aud(v["p"] * CATFX)})' in note, 'the buying guide says it is set around the figure on top')
    t['check'](f'resale {aud(v["p"] * CATFX)}' in g, f'its typical resale price is that figure ({aud(v["p"] * CATFX)}), not Market intelligence’s own ({aud(e["sc"]["typical"] * CATFX)})')
    sold = await t['panel']('sold-line')
    t['check'](sold == '' or sold.startswith('The latest lookup: about'), 'the sold box names its own figure as the latest lookup’s')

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
    await run('tester-sales-wide', tester_sales, tester=True, width=1280)
    for name, steps, have in (('rich', tester_rich, RICH), ('thin', tester_thin, THIN), ('whynot', tester_whynot, WHYNOT)):
        if have: await run('tester-' + name, steps, tester=True)
        else: print('SKIPPED', name, '(no such card in the files)')
    await run('tester-estimate', tester_estimate, tester=True)
    await run('tester-none', tester_none, tester=True, files='without')
    await run('tester-gone', tester_gone, tester=True, files='gone')
    await run('tester-japanese', tester_japanese, tester=True)
    await run('tester-pro', tester_pro, tester=True, member=True)
    await run('owner-card', owner_card, owner=True)
    await run('owner', owner_sources, owner=True)
    await run('owner-wide', owner_sources, owner=True, width=1280)
    await run('owner-gone', owner_gone, owner=True, files='gone')
    print('\nALL OK' if not fails else f'\n{len(fails)} FAILED:\n  ' + '\n  '.join(fails))
    sys.exit(1 if fails else 0)

asyncio.run(main())
