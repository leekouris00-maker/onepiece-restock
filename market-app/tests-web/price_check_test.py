# Browser check (1 Jan 2027): the checker's "Pick the item" step (app/check.jsx), cards and sealed products.
# Lee: "you can just fill out what the item is, then the price you found it at and our database tells you whether it's
# a reasonable price ... It should also include boxes. Any sealed products".
#   box:     search "pillars booster box" -> the box is offered as SEALED -> pick -> price -> Good price against the
#            box's own checked sales, saved as a check, shown under "Checked by you", which opens the pick again
#   nosales: a sealed product with no checked sales -> Can't tell, US market price for information only
#   old:     a price list from before sealed products -> Can't tell, "after the next price update"
#   card:    a Japanese parallel picked by number -> judged as that printing (no language chips, no title)
#   page:    a sealed product's own page -> "Found one? Check the price" opens the checker with it picked
#   paste:   the second tab is the old box; not a tester -> the page isn't open
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/price_check_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
RULES = json.load(open(REPO + 'deal_check.json'))['rules']
CAT = json.load(open(REPO + 'market_catalog.json'))
BOX = next(c for c in CAT['cards'] if c[3] == 'Pillars of Strength - Booster Box')
PACK = next(c for c in CAT['cards'] if c[3] == 'Pillars of Strength - Booster Pack')
BK, PK = 't:' + str(BOX[0]), 't:' + str(PACK[0])
SEALED = {BK: [BK, BOX[3], 720, [650, 12, 600, 700], 'box', 'OP03: Pillars of Strength'],
          PK: [PK, PACK[3], 40, None, 'pack', 'OP03: Pillars of Strength']}
CARDS = {'ja|OP05-119|aa': ['j:OP05-119_p1', 'Monkey.D.Luffy', 105, [100, 9, 90, 110], [[98, 'shopa', '111111111111'], [104, 'shopb', '222222222222']]]}
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)

async def run(case, tester=True, sealed=True, wide=False):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1280 if wide else 390, 'height': 1700}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        settings = [{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}]
        starts, saved, rows = [], [], []
        async def sb(route):
            u = route.request.url
            body = json.loads(route.request.post_data or '{}') if route.request.method == 'POST' and route.request.post_data else {}
            if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': True, 'source': 'stripe'})
            if '/rpc/deal_check_start' in u:
                starts.append(body)
                return await route.fulfill(json={'ok': True, 'id': 100 + len(starts), 'left': 30 - len(starts)} if tester else {'ok': False, 'why': 'beta'})
            if '/rpc/deal_check_save' in u:
                saved.append(body)
                rows.insert(0, {'id': body['p_id'], 'at': '2027-01-01T00:00:00Z', 'src': 'text', 'listing': starts[-1]['p_listing'], 'card': body['p_card'],
                                'verdict': body['p_verdict'], 'total': body['p_total'], 'value': body['p_value']})
                return await route.fulfill(json=None)
            if '/rest/v1/deal_checks' in u: return await route.fulfill(json=rows)
            if '/rpc/am_tester' in u: return await route.fulfill(json=tester)
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            if path == 'deal_check.json': return await route.fulfill(json=dict({'updated': 1, 'printingSchema': 2, 'rules': RULES, 'cards': CARDS}, **({'sealed': SEALED} if sealed else {})))
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        async def route(r):
            u = r.request.url
            if 'localhost' in u: return await r.continue_()
            if 'supabase.co' in u: return await sb(r)
            if 'raw.githubusercontent.com' in u: return await raw(r)
            return await r.abort()
        await ctx.route('**/*', route)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        txt = lambda: pg.evaluate('document.body.innerText')
        tid = pg.get_by_test_id
        async def find(words, want):
            await tid('pick-input').fill(words); await pg.wait_for_timeout(1500)
            # (a row's picture is an icon glyph until its image loads: drop those lines)
            names = ['\n'.join(l for l in n.splitlines() if l.strip() and not any(0xE000 <= ord(ch) <= 0xF8FF for ch in l)) for n in await tid('pick-row').all_inner_texts()]
            hit = next((i for i, n in enumerate(names) if want(n)), None)
            return names, hit
        async def price(v, post=None):
            await tid('check-price').fill(v)
            if post is not None: await tid('check-post').fill(post)
            await pg.get_by_text('Check this price', exact=True).first.click(); await pg.wait_for_timeout(2500)
            return await tid('verdict').inner_text() if await tid('verdict').count() else ''
        print(case)
        await pg.goto('http://localhost:8765/check'); await pg.wait_for_timeout(6000)
        t = await txt()
        if not tester:
            check('The Deal Checker isn’t open yet' in t and await tid('pick-input').count() == 0, 'not a tester: the page isn’t open, no picker')
            await pg.screenshot(path=f'{OUT}/pricecheck-{case}.png', full_page=True); await b.close(); return
        check(await tid('pick-input').count() == 1 and await tid('check-input').count() == 0 and 'Pick the item' in t and 'Paste a link or title' in t, 'the page opens on "Pick the item", with the paste tab beside it')
        check(await tid('check-price').count() == 0, 'no price box until something is picked')
        if case in ('box', 'box-wide', 'old'):
            names, hit = await find('pillars booster box', lambda n: n.startswith('Pillars of Strength - Booster Box\n') and 'SEALED' in n)
            check(hit is not None, f'searching "pillars booster box" offers the sealed box ({[n.splitlines()[0] for n in names][:4]})')
            if hit is None: await pg.screenshot(path=f'{OUT}/pricecheck-{case}.png', full_page=True); await b.close(); return
            await tid('pick-row').nth(hit).click(); await pg.wait_for_timeout(800)
            chosen = await tid('pick-chosen').inner_text()
            check('Pillars of Strength - Booster Box' in chosen and 'Sealed' in chosen and await tid('pick-input').count() == 0, f'picked: the box shows as chosen ({chosen!r})')
            await pg.get_by_text('Check this price', exact=True).first.click(); await pg.wait_for_timeout(800)
            check('Add the price you found it at' in await txt() and not starts, 'no price typed: asked for it, no check counted')
            v = await price('520', '20'); t = await txt()
            if case == 'old':
                check('Can’t tell' in v and 'No checked sales of this product yet' in v and 'next price update' in t, f'a price list without sealed products: no verdict, says why ({v!r})')
                check('TCGplayer market' in t and saved and saved[-1]['p_verdict'] == 'cant' and saved[-1]['p_value'] is None, 'the US market price shows for information; saved as can’t tell')
            else:
                check('Good price' in v and 'A$110 under what it sells for' in v, f'A$540 delivered against A$650: Good price ({v!r})')
                check('Sells for' in t and '12 recent eBay sales of this exact product, sealed, one at a time' in t and 'A$540.00' in t, 'the sold price, its sales and the delivered total show')
                check('Booster box · English' in t and 'Picked by you from our catalogue' in t and 'OP03: Pillars of Strength' in t, 'the result says what was judged: the box, English, picked by you')
                check('Which language is the card?' not in t and 'Language assumed' not in t, 'no language question for a picked item')
                check('still sealed' in t and 'factory sealed' in t, 'it says what we couldn’t check: that it’s this product and still sealed')
                check(len(starts) == 1 and starts[0] == {'p_src': 'text', 'p_listing': f'pick:{BK}|Pillars of Strength - Booster Box'}, f'one check counted, saved as a pick ({starts})')
                check(saved and saved[-1]['p_verdict'] == 'good' and saved[-1]['p_total'] == 540 and saved[-1]['p_value'] == 650 and saved[-1]['p_card'] == 'sealed|Pillars of Strength - Booster Box|', f'the verdict is saved ({saved[-1:]})')
                check('29 checks left today' in t, 'checks left today shows')
                await pg.wait_for_timeout(800); t = await txt()
                check('Checked by you' in t and 'Pillars of Strength - Booster Box' in t.split('Checked by you', 1)[1], '"Checked by you" lists the box by name')
                v = await price('700', '30')
                check('Overpriced' in v, f'A$730 delivered: Overpriced ({v!r})')
                await pg.get_by_text('Posted from overseas (+10% GST)', exact=True).first.click()
                v = await price('520', '20'); t = await txt()
                check('Fair' in v and 'A$594.00' in t and 'GST A$54.00' in t, f'from overseas: 10% GST added, A$594 delivered, Fair ({v!r})')
                await tid('pick-change').click(); await pg.wait_for_timeout(500)
                check(await tid('pick-input').count() == 1 and await tid('verdict').count() == 0, 'Change: back to the search, the old verdict is cleared')
                await pg.get_by_label('Check again').first.click(); await pg.wait_for_timeout(800)
                check(await tid('pick-chosen').count() == 1 and 'Booster Box' in await tid('pick-chosen').inner_text(), 'tapping a row under "Checked by you" picks the box again')
        if case == 'nosales':
            names, hit = await find('pillars strength booster pack', lambda n: n.startswith('Pillars of Strength - Booster Pack\n'))
            check(hit is not None, f'the booster pack is offered apart from the box ({names})')
            if hit is None: await b.close(); return
            await tid('pick-row').nth(hit).click(); await pg.wait_for_timeout(800)
            v = await price('30'); t = await txt()
            check('Can’t tell' in v and 'Not enough sales to judge it' in v, f'no checked sales: no verdict ({v!r})')
            check('TCGplayer market' in t and 'A$40' in t and 'Not used for the verdict' in t and 'exact product' in t, 'the US market price is shown for information only')
            check(saved and saved[-1]['p_verdict'] == 'cant' and saved[-1]['p_value'] is None, 'saved as can’t tell, no value')
        if case == 'card':
            names, hit = await find('op05-119 japanese', lambda n: 'OP05-119' in n and 'JP' in n and 'Parallel 1' in n)
            check(hit is not None, f'a Japanese parallel is found by number ({[n.replace(chr(10), " | ") for n in names][:5]})')
            if hit is not None:
                await tid('pick-row').nth(hit).click(); await pg.wait_for_timeout(800)
                v = await price('80'); t = await txt()
                picked = starts[-1]['p_listing'] if starts else ''
                if picked.startswith('pick:j:OP05-119_p1|'):
                    check('Good price' in v and 'A$20 under what it sells for' in v and 'Established sellers ask from' in t, f'the parallel at A$80: Good price against A$100 sold, asking prices beside it ({v!r})')
                    check(saved[-1]['p_card'] == 'ja|OP05-119|aa' and 'Picked by you from our catalogue' in t and 'Which language is the card?' not in t, 'judged as that printing, no language question')
                else:
                    check('Can’t tell' in v, f'another parallel of the number has no row: no verdict ({picked!r}, {v!r})')
            await pg.get_by_text('Paste a link or title', exact=True).first.click(); await pg.wait_for_timeout(600)
            check(await tid('check-input').count() == 1 and await tid('pick-input').count() == 0 and await tid('pick-chosen').count() == 0, 'the paste tab is the old box')
        if case == 'page':
            await pg.goto(f'http://localhost:8765/card/{BK}'); await pg.wait_for_timeout(6500)
            link = pg.get_by_text('Found one? Check the price', exact=True)
            check(await link.count() > 0, 'a sealed product’s page has "Found one? Check the price"')
            if await link.count():
                await link.first.click(); await pg.wait_for_timeout(2500)
                c = await tid('pick-chosen').inner_text() if await tid('pick-chosen').count() else ''
                check('/check' in pg.url and 'Pillars of Strength - Booster Box' in c and await tid('check-price').count() == 1, f'it opens the checker with the box picked ({c!r})')
        check(not errs, f'no page errors {errs[:1]}')
        await pg.screenshot(path=f'{OUT}/pricecheck-{case}.png', full_page=True)
        await b.close()

async def main():
    only = os.environ.get('ONLY')
    for case, kw in (('box', {}), ('box-wide', {'wide': True}), ('nosales', {}), ('old', {'sealed': False}), ('card', {}), ('page', {}), ('not-tester', {'tester': False})):
        if not only or only == case: await run(case, **kw)
    print('\nFAILED: ' + '; '.join(fails) if fails else '\nALL OK')
    sys.exit(1 if fails else 0)
asyncio.run(main())
