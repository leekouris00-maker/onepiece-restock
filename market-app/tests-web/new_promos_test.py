# Browser check of the hand-added numbered promos (1 Jan 2027): P-163 Dracule Mihawk (English + Japanese), found by
# number in Search, on its own card page with one "Add to my collection", in the "New promos" set; and what happens
# once the official lists have a card (its hand-added copy leaves Search and its page opens the official card).
# Supabase and raw GitHub files are stubbed (raw files come from this repo). Usage:
#   python tests-web/spa.py web-dist &   then   python tests-web/new_promos_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
fails = []

def check(case, cond, what):
    print(('ok   ' if cond else 'FAIL ') + case + ': ' + what)
    if not cond: fails.append(case + ': ' + what)

def retired_catalogue():
    """market_catalog.json with the English hand-added P-163 retired in favour of a real TCGplayer card (P-162's row is
    not there yet either, so a real promo is borrowed and given the number)."""
    text = open(REPO + 'market_catalog.json', encoding='utf-8').read()
    c = json.loads(text)
    real = next(r for r in c['cards'] if r[2] == 'P-081' and 'Release Event)' in r[3])
    real[2], real[3] = 'P-163', 'Dracule Mihawk (Pirates Party 2027 Vol. 1) [official]'
    for r in c['cards']:
        if r[0] == 'x-p163-en': r[10] = 't:' + real[0]
    return json.dumps(c), 't:' + real[0]

async def main(width, retire=False):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 2400}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        patched, real_key = retired_catalogue() if retire else (None, None)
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
            if patched and path == 'market_catalog.json': return await route.fulfill(body=patched, content_type='application/json')
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        def go(r):
            u = r.request.url
            if 'localhost' in u: return r.continue_()
            asyncio.ensure_future(sb(r) if 'supabase.co' in u else raw(r) if '/master/' in u else r.fulfill(status=404, body=''))
        await ctx.route('**/*', go)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        case = f'{width}px' + (' retired' if retire else '')

        await pg.goto('http://localhost:8765/search'); await pg.wait_for_timeout(8000)
        t = await pg.evaluate('document.body.innerText')
        if 'Skip' in t: await pg.get_by_text('Skip', exact=True).first.click(); await pg.wait_for_timeout(800)
        await pg.locator('input').first.fill('P-163'); await pg.wait_for_timeout(2500)
        t = await pg.evaluate('document.body.innerText')
        await pg.screenshot(path=f'{OUT}/{case}-search-p163.png', full_page=False)
        if not retire:
            check(case, 'Dracule Mihawk' in t and 'Pirates Party 2027 Vol. 1' in t, 'Search "P-163" finds the English Mihawk')
            check(case, 'Japan event promo' in t, 'and the Japanese one')
            await pg.locator('input').first.fill('promotion pack vol. 10'); await pg.wait_for_timeout(2500)
            t = await pg.evaluate('document.body.innerText')
            check(case, all(n in t for n in ('Minotaur', 'Professor Clover', 'Basil Hawkins', 'Otama', 'Scaled Neptunian')), 'Search finds the five Promotion Pack Vol. 10 cards')
            await pg.locator('input').first.fill('nike luffy'); await pg.wait_for_timeout(2500)
            t = await pg.evaluate('document.body.innerText')
            check(case, 'Monkey.D.Luffy' in t and 'Nike x One Piece' in t and 'P-099' in t, 'Search finds the Nike Luffy with its number')

            await pg.goto('http://localhost:8765/card/t%3Ax-p163-ja'); await pg.wait_for_timeout(8000)
            t = await pg.evaluate('document.body.innerText')
            await pg.screenshot(path=f'{OUT}/{case}-card-p163-ja.png', full_page=True)
            check(case, 'Dracule Mihawk' in t and 'P-163' in t, 'card page shows the name and number')
            check(case, 'Dracule Mihawk (Japan event promo)' not in t and 'Japan event promo · Japanese' in t, 'name on one line, version under it')
            check(case, 'Add to my collection' in t and 'Add English copy' not in t and 'Add Japanese copy' not in t, 'one Add button: each language is its own card')
            check(case, 'Recent eBay sales' in t, 'priced from eBay sales')

            await pg.goto('http://localhost:8765/set/x-new'); await pg.wait_for_timeout(8000)
            t = await pg.evaluate('document.body.innerText')
            await pg.screenshot(path=f'{OUT}/{case}-set-new.png', full_page=True)
            check(case, 'New promos' in t and 'Dracule Mihawk' in t and 'Minotaur' in t, 'the New promos set lists them')
        else:
            check(case, 'official' in t, 'Search "P-163" finds the official card')
            check(case, t.count('Pirates Party 2027 Vol. 1') == 1, 'and the hand-added English copy is gone from it')
            check(case, 'Japan event promo' in t, 'the Japanese hand-added one stays (Bandai\'s list doesn\'t have it yet)')
            await pg.goto('http://localhost:8765/card/t%3Ax-p163-en'); await pg.wait_for_timeout(9000)
            t = await pg.evaluate('document.body.innerText')
            await pg.screenshot(path=f'{OUT}/{case}-card-redirect.png', full_page=True)
            check(case, real_key.replace(':', '%3A') in pg.url or real_key in pg.url, 'the retired card\'s page opens the official card (' + pg.url.rsplit('/', 1)[-1] + ')')
            check(case, 'Dracule Mihawk' in t and 'from TCGplayer' in t and 'Japan event promo' in t, 'and shows it, with the Japanese hand-added card as its other version')
        check(case, not errs, 'no page errors ' + ' | '.join(errs[:2]))
        await b.close()

for w in (390, 1300):
    asyncio.run(main(w))
asyncio.run(main(390, retire=True))
print('ALL OK' if not fails else '\n'.join(['FAILED:'] + fails))
sys.exit(1 if fails else 0)
