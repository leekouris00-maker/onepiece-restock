# Browser check (28 Dec 2026): the figurehead (ship, harbour, choosing one) and the finish (two ships, cards crossing, share).
# Usage: python tests-web/spa.py web-dist &  then  RAW=<repo root>/ python tests-web/figurehead_test.py OUTDIR
import asyncio, base64, datetime, json, os, sys
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'
CAT = json.load(open(RAW + 'market_catalog.json'))
K = ['t:' + str(c[0]) for c in [c for c in CAT['cards'] if c[5] == 'card' and c[2]][:1200:24]]
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
ago = lambda h: (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=h)).isoformat()
def item(i, k, name, qty=1): return {'id': i, 'card': K[k], 'name': name, 'qty': qty, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'num': None}
TRUST = {'sighted': None, 'verified': 0, 'met': 4, 'agreed': 9}
FIG = {'id': 'b1', 'card': K[7], 'name': 'Proud card', 'num': None, 'cond': 'Raw', 'lang': 'EN', 'trunk': 'g:Trade'}

async def run(case, steps, width=390, height=1500, calm=False, card_cors=True):
    if os.environ.get('ONLY') and os.environ['ONLY'] != case: return
    print(case)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=2 if width < 500 else 1, reduced_motion='reduce' if calm else 'no-preference', accept_downloads=True)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script("localStorage.setItem('pref:toured', '1');" + f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        st = {'fig': None, 'calls': [], 'done': None}
        def ship(mine): return {'id': 'mylist000001' if mine else 'benlist00001', 'name': 'Lee' if mine else 'Ben', 'ship': 'Harbour Master' if mine else 'The Late Tide', 'look': 'navy' if mine else 'crimson', 'live': True, 'listed': True, 'mine': mine, 'place': 'Clayton', 'state': 'VIC', 'updated': ago(5), 'trust': TRUST, 'open': None, 'wants': [], 'proofs': {}, 'need': [],
            'figurehead': st['fig'] if mine else FIG, 'trunks': [{'id': 'g:Trade', 'name': 'Trade', 'color': None, 'grid': None, 'sort': None, 'source': None, 'count': 3, 'cards': [item(f'{"m" if mine else "b"}{i}', 6 + i, f'{"My" if mine else "Ben"} card {i}') for i in range(3)]}]}
        async def handle(r):
            u, q = r.request.url, r.request; H = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
            if 'localhost' in u or u[:5] in ('blob:', 'data:'): return await r.continue_()
            if q.resource_type == 'image':
                h = sum(map(ord, u)) * 47 % 360
                return await r.fulfill(content_type='image/svg+xml', headers=H if card_cors else {}, body=f'<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880" viewBox="0 0 63 88"><rect width="63" height="88" rx="3" fill="hsl({h},35%,24%)"/><rect x="3" y="3" width="57" height="82" rx="2" fill="hsl({h},45%,46%)"/><circle cx="31" cy="36" r="19" fill="hsl({(h + 40) % 360},55%,66%)"/><rect x="7" y="63" width="49" height="16" rx="2" fill="hsl({h},30%,88%)"/></svg>')
            if 'raw.githubusercontent.com' in u:
                f = RAW + u.split('/master/', 1)[1].split('?')[0]
                return await r.fulfill(path=f, content_type='application/json', headers=H) if os.path.isfile(f) else await r.fulfill(status=404, body='')
            if 'supabase.co' not in u: return await r.fulfill(status=404, body='')
            if q.method == 'OPTIONS': return await r.fulfill(status=200, headers=H, body='ok')
            ok = lambda x: r.fulfill(json=x, headers=H)
            fn = u.split('/rpc/')[1].split('?')[0] if '/rpc/' in u else None; body = json.loads(q.post_data or '{}') if fn else {}
            if fn: st['calls'].append((fn, body))
            if fn == 'my_plan': return await ok({'live': True, 'owner': False, 'member': True, 'source': None})
            if fn == 'am_tester': return await ok(True)
            if fn == 'trade_hub': return await ok({'matches': [], 'feed': [], 'people': 2, 'cards': 6, 'me': {'list': 'mylist000001', 'live': True, 'listed': True, 'on_list': 3, 'wants': [], 'waiting': 0, 'proof': None, 'trust': TRUST}})
            if fn == 'harbour': b_ = ship(False); return await ok({'mine': {**ship(True), 'count': 3}, 'ships': [{**b_, 'near': True, 'count': 3, 'trunks': 1, 'has_n': 0, 'has': []}]})
            if fn == 'get_ship': return await ok(ship(body['lid'] == 'mylist000001'))
            if fn == 'set_figurehead': st['fig'] = body['oid'] and {**FIG, 'id': body['oid'], 'name': 'My card 1'}; return await ok(None)
            if fn == 'my_trades': return await ok({'sent': [], 'got': [{'id': 'r1', 'name': 'Ben', 'their_list': 'benlist00001', 'items': [item('m0', 6, 'My card 0'), item('m1', 7, 'My card 1')], 'offer': [item('b0', 11, 'Ben card 0'), item('b1', 12, 'Ben card 1'), item('b2', 13, 'Ben card 2', 2), item('b3', 14, 'Ben card 3')], 'cash': None, 'cash_want': None, 'counters': None, 'countered': False, 'message': None,
                'status': 'accepted', 'reply': None, 'created_at': ago(3), 'updated_at': ago(2), 'proofs': {}, 'need': [], 'can_meet': True, 'ships': {'mine': {'look': 'navy', 'ship': 'Harbour Master'}, 'theirs': {'look': 'crimson', 'ship': 'The Late Tide'}},
                'meet': {'place': None, 'at': None, 'mine': False, 'agreed': False, 'rev': 0, 'done_at': st['done'], 'i_ok': False, 'they_ok': False, 'moved': False}}]})
            if fn == 'meet_code': return await ok({'code': '204816', 'left': 300})
            if fn == 'meet_confirm': st['done'] = ago(0); return await ok({'ok': True, 'done': True})
            if fn: return await ok(None)
            if '/auth/' in u: return await ok(sess['user'])
            if '/rest/v1/trade_lists' in u: return await ok({'user_id': UID, 'id': 'mylist000001', 'name': 'Lee', 'live': True, 'listed': True, 'groups': ['Trade'], 'binders': [], 'hidden': []})
            return await ok([])
        await ctx.route('**/*', handle)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        try: await steps(pg, st)
        except Exception as e: check(False, f'{case}: {str(e)[:400]}'); await pg.screenshot(path=f'{OUT}/fig_{case}_stuck.png')
        check(not errs, f'{case}: no page errors {errs[:2]}'); await b.close()
BASE = 'http://localhost:8765/'
async def shot(pg, n, wait=900): await pg.wait_for_timeout(wait); await pg.screenshot(path=f'{OUT}/fig_{n}.png')

async def ship(pg, st, tag=''):
    await pg.goto(BASE + 'market'); await pg.get_by_role('tab', name='Trades').click(); await pg.get_by_test_id('ship-tile').first.wait_for()
    check('Figurehead: Proud card' in await pg.get_by_test_id('ship-tile').first.get_attribute('aria-label'), 'the harbour shows a ship’s figurehead'); await shot(pg, 'harbour' + tag)
    await pg.get_by_test_id('ship-tile').first.click(); await pg.get_by_test_id('figurehead').wait_for(); await shot(pg, 'ship' + tag)
    await pg.get_by_test_id('figurehead').click(); await pg.get_by_test_id('trunk-open').wait_for(); check('trunk=g' in pg.url, 'tapping it opens its trunk')
    await pg.goto(BASE + 'ship/mylist000001'); await pg.get_by_role('button', name='Choose', exact=True).click(); await pg.wait_for_timeout(700)
    await pg.get_by_role('button', name='My card 1').click(); await pg.get_by_test_id('figurehead').wait_for()
    check(next(b for f, b in st['calls'] if f == 'set_figurehead') == {'oid': 'm1'}, 'I choose one of the cards on my ship'); await shot(pg, 'mine' + tag)
    await pg.get_by_role('button', name='Take the figurehead down').click(); await pg.get_by_role('button', name='Choose', exact=True).wait_for(); check(await pg.get_by_test_id('figurehead').count() == 0, 'and can take it down')
async def finish(pg, st, tag=''):
    await pg.goto(BASE + 'trades'); await pg.get_by_role('button', name='We’re together now').click(); await pg.get_by_role('checkbox').first.wait_for(); await pg.wait_for_timeout(600)
    for i in range(await pg.get_by_role('checkbox').count()): await pg.get_by_role('checkbox').nth(i).click()
    await pg.get_by_role('button', name='Get my code').click(); await pg.get_by_label('Their 6-digit code').fill('735190')
    await pg.get_by_test_id('swap-scene').wait_for(); await shot(pg, 'mid' + tag, 1650); await shot(pg, 'end' + tag, 2200)
    b = pg.get_by_role('button', name='Share a picture'); await b.wait_for()
    async with pg.expect_download() as dl: await b.click()
    f = f'{OUT}/fig_shared{tag}.png'; await (await dl.value).save_as(f)
    from PIL import Image; check(Image.open(f).size == (1080, 1350), 'a picture to share')
    await pg.get_by_role('button', name='Done').click(); await pg.get_by_role('button', name='See the swap again').click(); await pg.get_by_test_id('swap-scene').wait_for(); check(True, 'it can be seen again later')
async def calm(pg, st):
    st['done'] = ago(1); await pg.goto(BASE + 'trades'); await pg.get_by_role('button', name='See the swap again').click(); await pg.get_by_test_id('swap-scene').wait_for(); await shot(pg, 'calm', 300); check(True, 'with reduced motion it’s simply finished')
async def locked(pg, st):
    st['done'] = ago(1); await pg.goto(BASE + 'trades'); await pg.get_by_role('button', name='See the swap again').click(); b = pg.get_by_role('button', name='Share a picture'); await b.wait_for()
    async with pg.expect_download() as dl: await b.click()
    await (await dl.value).save_as(f'{OUT}/fig_locked.png'); check(True, 'card pictures that can’t be copied don’t stop it')
async def main():
    await run('ship', ship); await run('ship_wide', lambda p, s: ship(p, s, '_wide'), width=1280, height=1000); await run('finish', finish); await run('calm', calm, calm=True); await run('locked', locked, card_cors=False)
    print('ALL OK' if not fails else f'{len(fails)} FAILED: {fails}'); sys.exit(1 if fails else 0)
asyncio.run(main())
