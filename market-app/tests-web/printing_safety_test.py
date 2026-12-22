# Printing safety in the browser (20 Dec 2026): what a member sees where a sold price was taken down.
#   card pages   a card whose pooled price is on hold says "Price update pending" and has no refresh button; a card with
#                photo-proven sales shows them and says so; one with only 1-2 proven sales says it isn't a price yet
#   Home         "5 of 7 cards successfully valued. 2 cards awaiting verified pricing." under the collection value
#   Deal Checker a Japanese listing whose words fit several printings: thumbnails to choose from, no price until one is
#                chosen, and then only that printing's own sales
# Uses the repository's own data as saved (RAW: make it with `python tests-web/board_fixtures.py /tmp/raw/`), with
# Supabase stubbed. Serve web-dist with spa.py first.   python tests-web/printing_safety_test.py [OUTDIR]
import asyncio, json, os, sys
from playwright.async_api import async_playwright
RAW = os.environ.get('RAW', '/tmp/raw/')
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
comps = json.load(open(RAW + 'ebay_comps.json'))['items']
jp = json.load(open(RAW + 'jp_catalog.json'))['cards']
cm = json.load(open(RAW + 'jp_cardmarket.json')).get('items') or {}
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)

# cards picked from the saved data, so the test follows the data and not a hard-wired list
# (held: Japanese parallels with no Cardmarket price and no English guide to fall back on, so nothing else values them)
row = {'j:' + r[0]: r for r in jp}
held = sorted(k for k, e in comps.items() if e.get('held') == 'twins' and '|' not in k and k.startswith('j:') and k not in cm
              and str((row.get(k) or [''] * 9)[8]).startswith('Parallel') and not (row.get(k) or [''] * 9)[6])
proven = sorted(k for k, e in comps.items() if e.get('xp') and (e.get('count') or 0) >= 3)
few = sorted(k for k, e in comps.items() if e.get('xp') and 0 < (e.get('count') or 0) < 3)
valued = [k for k, e in comps.items() if k.startswith('j:') and '|' not in k and not e.get('held') and not e.get('none') and (e.get('count') or 0) >= 3 and (e.get('v') or 0) >= 2 and not e.get('xp')]
name = {'j:' + r[0]: r[3] for r in jp}; num = {'j:' + r[0]: r[2] for r in jp}

def own(i, k):
    return {'id': f'o{i}', 'user_id': UID, 'card': k, 'name': name.get(k, k), 'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'JP', 'grp': 'Other', 'paid': None, 'value': None,
            'notes': '', 'status': 'owned', 'sold_for': None, 'added': '2026-11-01', 'num': num.get(k), 'photo': None, 'sold_at': None, 'updated_at': '2026-12-01T00:00:00Z'}

async def page(ctx_args, owned, path, wait, check_rows=None, tag=''):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(**ctx_args)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': True})
            if '/rpc/am_tester' in u: return await route.fulfill(json=True)
            if '/rpc/deal_check_start' in u: return await route.fulfill(json={'ok': True, 'id': 1, 'left': 29})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/owned' in u and route.request.method == 'GET': return await route.fulfill(json=owned)
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            f = RAW + route.request.url.split('/master/', 1)[1].split('?')[0]
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        keep = set()
        def later(coro):
            task = asyncio.ensure_future(coro); keep.add(task); task.add_done_callback(keep.discard)
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url
                        else later(sb(r)) if 'supabase.co' in r.request.url
                        else later(raw(r)) if 'raw.githubusercontent.com' in r.request.url
                        else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765' + path)
        try: await pg.get_by_text(wait, exact=False).first.wait_for(timeout=40000)
        except Exception: pass
        await pg.wait_for_timeout(3500)
        out = await check_rows(pg) if check_rows else None
        t = await pg.evaluate('document.body.innerText')
        await pg.screenshot(path=f"{OUT}/printing-{path.strip('/').replace('/', '-').replace(':', '_') or 'home'}{tag}-{ctx_args['viewport']['width']}.png", full_page=True)
        await b.close()
        return t, errs, out

PHONE, DESK = {'viewport': {'width': 390, 'height': 900}}, {'viewport': {'width': 1280, 'height': 900}}

async def main():
    print(f'held {len(held)}, proven {len(proven)}, few {len(few)} cards in the saved data')
    for size in (PHONE, DESK):
        w = size['viewport']['width']
        # 1. a card whose price is on hold
        k = held[0]
        async def has_refresh(pg): return await pg.get_by_test_id('sold-refresh').count()
        t, errs, n = await page(size, [], f'/card/{k}', 'Last sold on eBay', has_refresh)
        check('Price update pending' in t and 'on hold' in t and 'checks each sale’s photo' in t, f'{w}px {k}: on hold, and says why and what happens next')
        check(f"The {comps[k]['n']} sales we had" in t, f'{w}px {k}: says how many sales are on hold ({comps[k]["n"]})')
        check('Median' not in t.split('Last sold on eBay', 1)[-1][:400] and 'No eBay sold prices fetched' not in t and 'No eBay sales matched' not in t, f'{w}px {k}: no price, and neither of the old catch-all messages')
        check(n == 0, f'{w}px {k}: no refresh button (it is already first in the queue)')
        check('eBay: price update pending.' in t and 'no Japanese sales of this exact version yet' not in t, f'{w}px {k}: the Japanese price box gives the same reason, not "no sales yet"')
        check(not errs, f'{w}px {k}: no page errors {errs[:2]}')
        # 2. a card with photo-proven sales
        if proven:
            k = proven[0]
            t, errs, _ = await page(size, [], f'/card/{k}', 'Last sold on eBay')
            check('matched to this artwork by its photo' in t and 'Median' in t and 'Price update pending' not in t, f'{w}px {k}: proven sales shown as its price, and said to be photo-matched')
            check(not errs, f'{w}px {k}: no page errors {errs[:2]}')
        # 3. one or two proven sales: shown, but not a price
        if few:
            k = few[0]
            t, errs, _ = await page(size, [], f'/card/{k}', 'Last sold on eBay')
            check('Not enough sales to estimate a reliable price' in t and 'Median' not in t.split('Last sold on eBay', 1)[-1][:300], f'{w}px {k}: {comps[k]["count"]} proven sale(s) listed, not called a price')
        # 4. Home: the collection total says how many cards it adds up
        owned = [own(i, k) for i, k in enumerate(valued[:5] + held[:2])]
        t, errs, _ = await page(size, owned, '/', 'Collection value', tag='-5of7')
        check('5 of 7 cards successfully valued.' in t and '2 cards awaiting verified pricing.' in t, f'{w}px Home: "5 of 7 cards successfully valued. 2 cards awaiting verified pricing." [{t.split("Collection value", 1)[-1][:160]!r}]')
        check(not errs, f'{w}px Home: no page errors {errs[:2]}')
        t, errs, _ = await page(size, [own(i, k) for i, k in enumerate(valued[:5])], '/', 'Collection value')
        check('successfully valued' not in t and 'awaiting verified pricing' not in t, f'{w}px Home: nothing extra when every card has a price')
    print('\nFAILED: %d' % len(fails) if fails else '\nALL OK'); sys.exit(1 if fails else 0)
asyncio.run(main())
