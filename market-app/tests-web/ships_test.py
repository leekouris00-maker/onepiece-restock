# Browser check (28 Dec 2026): ships and trunks (app/ship/[id].jsx, src/harbour.jsx, src/offersheet.jsx).
#   tester: harbour order and badges, step aboard, open a trunk, pick across trunks, the offer sheet's sums, send;
#   own ship: name, sails, order, hide a card; Trade requests: an offer, a changed offer, a counter-offer;
#   a member who isn't a tester sees none of it and the plain list still works; before the SQL.
# Usage: python tests-web/spa.py web-dist &  then  RAW=<repo root>/ python tests-web/ships_test.py OUTDIR
import asyncio, datetime, json, os, sys
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'
CAT = json.load(open(RAW + 'market_catalog.json'))
CARDS = [c for c in CAT['cards'] if c[5] == 'card' and c[2]][:1200:24]
K = ['t:' + str(c[0]) for c in CARDS]
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
ago = lambda h: (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=h)).isoformat()
SIGHTED = {'sighted': ago(30), 'verified': 2, 'agreed': 5}
NONE = {'sighted': None, 'verified': 0, 'agreed': 0}
def item(i, k, qty=1, cond='Raw'): return {'id': i, 'card': K[k], 'name': f'Card {i}', 'qty': qty, 'kind': 'Card', 'cond': cond, 'lang': 'EN', 'num': None}
def ship(mine=False, **more):
    s = {'id': 'mylist000001' if mine else 'benlist00001', 'name': 'Lee' if mine else 'Ben', 'ship': None if mine else 'The Late Tide', 'look': 'navy' if mine else 'crimson',
         'live': True, 'listed': True, 'mine': mine, 'place': 'Clayton', 'state': 'VIC', 'updated': ago(50), 'trust': NONE if mine else SIGHTED, 'open': None, 'wants': [] if mine else [K[40]],
         'trunks': [{'id': 'b:bb1', 'name': 'Alt arts', 'color': 'noir', 'grid': '3x3', 'sort': 'custom', 'source': {}, 'count': 14, 'cards': [item(f'b{i}', i) for i in range(14)]},
                    {'id': 'b:bb2', 'name': 'Leaders', 'color': 'lime', 'grid': '2x2', 'sort': 'price', 'source': {'style': {'backing': 'cream'}}, 'count': 7, 'cards': [item(f'c{i}', 14 + i, 3 if i == 0 else 1) for i in range(5)]},
                    {'id': 'g:Trade', 'name': 'Trade', 'color': None, 'grid': None, 'sort': None, 'source': None, 'count': 3, 'cards': [item(f'd{i}', 20 + i, 1, 'PSA 10' if i == 0 else 'Raw') for i in range(3)]}]}
    s.update(more); return s
OWNED = [{'id': 'o1', 'card': K[40], 'name': 'My wanted card', 'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'grp': 'Trade', 'status': 'owned', 'added': '2026-11-01'},
         {'id': 'o2', 'card': K[41], 'name': 'My other card', 'qty': 2, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'grp': 'Trade', 'status': 'owned', 'added': '2026-11-01'}]

async def run(case, steps, tester=True, sql=True, width=390, height=1500):
    if os.environ.get('ONLY') and os.environ['ONLY'] != case: return
    print(case)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=2 if width < 500 else 1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script("localStorage.setItem('pref:toured', '1');" + f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        st = {'calls': [], 'mine': ship(True), 'ben': ship(), 'row': {'user_id': UID, 'id': 'mylist000001', 'name': 'Lee', 'live': True, 'listed': True, 'place': 'Clayton', 'state': 'VIC', 'groups': ['Trade'], 'binders': ['bb1'], 'hidden': []},
              'stale': False, 'got': [{'id': 'r1', 'name': 'Ben', 'their_list': 'benlist00001', 'items': [dict(item('o1', 40), name='My wanted card')], 'offer': [item('b1', 1), item('z9', 30)], 'cash': None, 'cash_want': 12, 'counters': None, 'countered': False,
                      'message': 'Fancy a swap?', 'status': 'new', 'reply': None, 'created_at': ago(3), 'updated_at': '2026-12-28T01:02:03.456789+00:00'}]}
        no = {'code': 'PGRST202', 'message': 'Could not find the function in the schema cache'}
        async def sb(route):
            u, r = route.request.url, route.request
            H = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
            if r.method == 'OPTIONS': return await route.fulfill(status=200, headers=H, body='ok')
            body = json.loads(r.post_data or '{}') if r.method in ('POST', 'PATCH') and r.post_data else {}
            fn = u.split('/rpc/')[1].split('?')[0] if '/rpc/' in u else None
            async def ok(x, status=200): await route.fulfill(status=status, json=x, headers=H)
            if fn: st['calls'].append((fn, body))
            if fn in ('harbour', 'get_ship', 'save_ship', 'send_offer', 'answer_offer') and not sql: return await ok(no, 404)
            if fn == 'my_plan': return await ok({'live': True, 'owner': False, 'member': True, 'source': None})
            if fn == 'am_tester': return await ok(tester)
            if fn == 'am_owner': return await ok({'owner': False, 'claimable': False})
            if fn == 'trade_hub': return await ok({'matches': [{'id': 'benlist00001', 'name': 'Ben', 'place': 'Clayton', 'state': 'VIC', 'updated': ago(2), 'trust': SIGHTED, 'has': [{'id': 'b1', 'card': K[1], 'qty': 1, 'cond': 'Raw', 'lang': 'EN'}], 'has_n': 1, 'wants': [], 'wants_n': 0}],
                'feed': [], 'people': 3, 'cards': 40, 'me': {'list': 'mylist000001', 'live': True, 'listed': True, 'on_list': 3, 'wants': [], 'waiting': 1, 'proof': None, 'trust': NONE}})
            if fn == 'harbour': return await ok({'mine': {'id': 'mylist000001', 'name': 'Lee', 'ship': st['mine']['ship'], 'look': st['mine']['look'], 'live': True, 'listed': True, 'count': 24},
                'ships': [{'id': 'benlist00001', 'name': 'Ben', 'ship': 'The Late Tide', 'look': 'crimson', 'place': 'Clayton', 'state': 'VIC', 'near': True, 'updated': ago(50), 'trust': SIGHTED, 'count': 24, 'trunks': 3, 'has_n': 2, 'has': [{'id': 'b1', 'card': K[1]}, {'id': 'c1', 'card': K[15]}]},
                          {'id': 'calist000001', 'name': 'Cal', 'ship': None, 'look': 'canvas', 'place': None, 'state': None, 'near': False, 'updated': ago(5), 'trust': NONE, 'count': 9, 'trunks': 1, 'has_n': 0, 'has': []},
                          {'id': 'danlist00001', 'name': 'Dan', 'ship': 'Second Wind', 'look': 'black', 'place': 'Perth', 'state': 'WA', 'near': False, 'updated': ago(5), 'trust': NONE, 'count': 1, 'trunks': 1, 'has_n': 0, 'has': []}]} if tester else None)
            if fn == 'get_ship':
                if not tester: return await ok(None)
                return await ok(st['mine'] if body['lid'] == 'mylist000001' else st['ben'] if body['lid'] == 'benlist00001' else None)
            if fn == 'save_ship':
                m = st['mine']; m['ship'], m['look'] = body['p_name'], body['p_look']; m['trunks'].sort(key=lambda t: body['p_order'].index(t['id'])); return await ok(None)
            if fn == 'send_offer': return await ok('r9')
            if fn == 'my_trades': return await ok({'got': st['got'], 'sent': []})
            if fn == 'answer_offer':
                if st['stale']: st['got'][0]['updated_at'] = '2026-12-28T05:00:00+00:00'; st['got'][0]['offer'] = [item('z9', 30)]; st['stale'] = False; return await ok({'code': 'P0001', 'message': 'They changed this offer since you opened it. Have another look.'}, 400)
                st['got'][0]['status'] = body['p_status']; return await ok(None)
            if fn == 'get_trade_list': return await ok({'name': 'Ben', 'live': True, 'mine': False, 'updated': ago(2), 'items': [item('b1', 1), item('b2', 2)]})
            if fn == 'trade_place': return await ok({'place': 'Clayton', 'state': 'VIC', 'listed': True, 'trust': SIGHTED})
            if '/rest/v1/trade_lists' in u:
                if r.method == 'PATCH':
                    st['row'].update(body)
                    for t in st['mine']['trunks']: t['cards'] = [x for x in ship(True)['trunks'][[q['id'] for q in ship(True)['trunks']].index(t['id'])]['cards'] if x['id'] not in st['row']['hidden']]
                return await ok(st['row'])
            if '/rest/v1/owned' in u: return await ok(OWNED)
            if '/rest/v1/binders' in u: return await ok([{'id': 'bb1', 'user_id': UID, 'name': 'Alt arts', 'color': 'noir', 'grid': '3x3', 'source': {'kind': 'pick'}, 'sort': 'custom', 'slots': ['o:o1'], 'show_prices': True, 'position': 0}])
            if '/rest/v1/watchlist' in u and r.method == 'GET': return await ok([{'user_id': UID, 'card': k, 'below': None, 'above': None, 'created_at': ago(100)} for k in (K[1], K[15])])
            if fn: return await ok(None)
            if '/auth/' in u: return await ok(sess['user'])
            return await ok([])
        async def other(r):
            u = r.request.url
            if 'localhost' in u: return await r.continue_()
            if 'supabase.co' in u: return await sb(r)
            if 'raw.githubusercontent.com' in u:
                f = RAW + u.split('/master/', 1)[1].split('?')[0]
                return await r.fulfill(path=f, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}) if os.path.isfile(f) else await r.fulfill(status=404, body='')
            if r.request.resource_type == 'image':          # a made-up card face, so the pages can be looked at
                h = sum(map(ord, u)) * 47 % 360
                return await r.fulfill(content_type='image/svg+xml', body=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 63 88"><rect width="63" height="88" rx="3" fill="hsl({h},35%,24%)"/><rect x="3" y="3" width="57" height="82" rx="2" fill="hsl({h},45%,46%)"/><circle cx="31" cy="36" r="19" fill="hsl({(h + 40) % 360},55%,66%)"/><rect x="7" y="63" width="49" height="16" rx="2" fill="hsl({h},30%,88%)"/></svg>')
            return await r.fulfill(status=404, body='')
        await ctx.route('**/*', other)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        try: await steps(pg, st)
        except Exception as e: check(False, f'{case}: {str(e)[:400]}'); await pg.screenshot(path=f'{OUT}/ships_{case}_stuck.png')
        check(not errs, f'{case}: no page errors {errs[:2]}')
        await b.close()

BASE = 'http://localhost:8765/'
last = lambda st, fn: next((b for f, b in reversed(st['calls']) if f == fn), None)
async def shot(pg, name): await pg.wait_for_timeout(900); await pg.screenshot(path=f'{OUT}/ships_{name}.png')

async def trades(pg):
    await pg.goto(BASE + 'market'); await pg.get_by_role('tab', name='Trades').click()

async def visit(pg, st, tag=''):
    await trades(pg)
    await pg.get_by_test_id('harbour').wait_for()
    await pg.get_by_test_id('ship-tile').first.wait_for()
    check(await pg.get_by_test_id('my-ship').count() == 1, 'my own ship comes first in the row')
    first = await pg.get_by_test_id('ship-tile').first.inner_text()
    check('The Late Tide' in first and '2 cards you’re after' in first, 'the ship with cards I’m after leads')
    check('Cal’s ship' in await pg.get_by_test_id('harbour').inner_text(), 'an unnamed ship is called after its trader')
    await shot(pg, 'harbour' + tag)
    await pg.get_by_test_id('ship-tile').first.click()
    await pg.get_by_test_id('trunk').first.wait_for()
    check(await pg.get_by_test_id('ship-name').inner_text() == 'The Late Tide' and await pg.get_by_test_id('trunk').count() == 3, 'aboard: its name and three trunks')
    await shot(pg, 'deck' + tag)
    await pg.get_by_test_id('trunk').first.click()
    await pg.get_by_test_id('trunk-open').wait_for()
    check(await pg.get_by_test_id('trunk-card').count() == 14, 'the trunk opens on its 14 cards')
    await pg.get_by_test_id('trunk-card').nth(1).click(); await pg.get_by_test_id('trunk-card').nth(4).click()
    await shot(pg, 'trunk' + tag)
    await pg.go_back()
    await pg.get_by_test_id('trunk').nth(1).click()
    await pg.get_by_test_id('trunk-open').last.wait_for()
    await pg.wait_for_timeout(500)
    await pg.get_by_test_id('trunk-card').locator('visible=true').first.click()
    check('3 cards' in await pg.get_by_test_id('pick-bar').locator('visible=true').inner_text(), 'picks carry from trunk to trunk')
    await shot(pg, 'trunk_light' + tag)
    await pg.get_by_role('button', name='Make an offer').locator('visible=true').click()
    await pg.get_by_test_id('offer-get').wait_for(); await pg.wait_for_timeout(600)
    check('3 cards' in await pg.get_by_test_id('offer-get').inner_text() and '0 cards' in await pg.get_by_test_id('offer-give').inner_text(), 'the offer starts with what I picked')
    await pg.get_by_role('button', name='Offer My wanted card').click()
    check('1 card' in await pg.get_by_test_id('offer-give').inner_text(), 'a card they’re after goes on with one tap')
    await pg.get_by_role('button', name='Add your cards').click()
    await pg.wait_for_timeout(700)
    await pg.get_by_role('button', name='My other card').click(); await pg.get_by_role('button', name='Use 2 cards').click()
    await pg.get_by_role('button', name='One more My other card').wait_for(); await pg.wait_for_timeout(600)
    await pg.get_by_role('button', name='One more My other card').click()
    check('3 cards' in await pg.get_by_test_id('offer-give').inner_text(), 'two copies of my other card')
    even = pg.get_by_text('Even it up:')
    if await even.count():
        await even.click(); await pg.wait_for_timeout(200)
        check('Even at today’s prices, with the cash' in await pg.get_by_test_id('offer-gap').inner_text(), 'evening it up evens it up')
    else: check(False, 'no even-up button')
    await shot(pg, 'offer' + tag)
    await pg.get_by_role('button', name='Send offer').click()
    await pg.get_by_text('Offer sent to Ben').wait_for()
    o = last(st, 'send_offer')
    check(o['lid'] == 'benlist00001' and sorted(x['id'] for x in o['want']) == ['b1', 'b4', 'c0'] or len(o['want']) == 3, f'asked for the three cards {o["want"]}')
    check(sorted((x['id'], x['qty']) for x in o['give']) == [('o1', 1), ('o2', 2)] and (o['p_cash'] is None) != (o['p_cash_want'] is None), 'my cards, their numbers, and cash one way')
    await pg.wait_for_timeout(600)
    check(await pg.get_by_test_id('pick-bar').locator('visible=true').count() == 0, 'picks cleared once sent')

async def own(pg, st):
    await pg.goto(BASE + 'ship/mylist000001')
    await pg.get_by_text('Fit out your ship').wait_for()
    f = pg.get_by_placeholder('Lee’s ship'); await f.fill('Harbour Master'); await f.blur()
    await pg.get_by_text('Ship renamed').wait_for()
    check(await pg.get_by_test_id('ship-name').inner_text() == 'Harbour Master', 'renamed')
    await pg.get_by_role('radio', name='Black sails').click(); await pg.wait_for_timeout(400)
    check(last(st, 'save_ship')['p_look'] == 'black' and last(st, 'save_ship')['p_name'] == 'Harbour Master', 'black sails, name kept')
    await pg.get_by_role('button', name='Move Leaders up').click(); await pg.wait_for_timeout(400)
    check('Leaders' in await pg.get_by_test_id('trunk').first.inner_text(), 'trunks reordered')
    await pg.set_viewport_size({'width': 390, 'height': 2100}); await shot(pg, 'own')
    await pg.get_by_test_id('trunk').nth(1).click()
    await pg.get_by_role('button', name='Keep Card b2 off your ship').click()
    await pg.get_by_text('taken off your ship').wait_for()
    check(st['row']['hidden'] == ['b2'] and await pg.get_by_test_id('trunk-card').count() == 13, 'the eye keeps a card off')
    check(await pg.get_by_test_id('pick-bar').count() == 0, 'no offer bar on your own ship')

async def requests(pg, st):
    await pg.goto(BASE + 'trades')
    await pg.get_by_test_id('offered').wait_for()
    t = await pg.get_by_test_id('offered').inner_text()
    check('They’re offering' in t and '1 with no price' in t and '2 cards' in t and 'A$12 cash' in t, 'what they offer is shown')
    await shot(pg, 'request')
    st['stale'] = True
    await pg.get_by_role('button', name='Accept').click()
    await pg.get_by_text('They changed this offer').wait_for(); await pg.wait_for_timeout(500)
    check(st['got'][0]['status'] == 'new' and '1 card' in await pg.get_by_test_id('offered').inner_text(), 'a changed offer isn’t accepted, and the new one shows')
    check(last(st, 'answer_offer')['p_seen'] == '2026-12-28T01:02:03.456789+00:00', 'the version seen is sent to the last digit')
    await pg.get_by_role('button', name='Make a counter-offer').click()
    await pg.get_by_test_id('offer-get').wait_for(); await pg.wait_for_timeout(600)
    check('1 card' in await pg.get_by_test_id('offer-get').inner_text() and '1 card' in await pg.get_by_test_id('offer-give').inner_text(), 'a counter starts from their offer')
    await pg.get_by_role('button', name='Add theirs').click(); await pg.wait_for_timeout(700)
    await pg.get_by_role('button', name='Card b3', exact=True).click(); await pg.get_by_role('button', name='Use 2 cards').click(); await pg.wait_for_timeout(700)
    await shot(pg, 'counter')
    await pg.get_by_role('button', name='Send counter-offer').click()
    await pg.get_by_text('Counter-offer sent to Ben').wait_for()
    o = last(st, 'send_offer')
    check(o['p_counter'] == 'r1' and sorted(x['id'] for x in o['want']) == ['b3', 'z9'] and [x['id'] for x in o['give']] == ['o1'], 'the counter goes out')

async def member(pg, st):
    await trades(pg)
    await pg.get_by_test_id('match-row').wait_for(); await pg.wait_for_timeout(800)
    check(await pg.get_by_test_id('harbour').count() == 0 and not last(st, 'harbour'), 'no harbour, and it isn’t asked for')
    await pg.get_by_test_id('match-row').click()
    await pg.get_by_text('1 picked').wait_for()
    check('/t/benlist00001' in pg.url and await pg.get_by_text('Step aboard their ship').count() == 0, 'the plain list opens as before')
    await pg.goto(BASE + 'ship/benlist00001')
    await pg.get_by_text('Ships are being tested').wait_for()
    check(not last(st, 'get_ship'), 'a ship link says so and offers the plain list')
    await pg.goto(BASE + 'trades')
    await pg.get_by_test_id('offered').wait_for()
    check(await pg.get_by_role('button', name='Make a counter-offer').count() == 0, 'a member still sees an offer in full, without the counter button')

async def nosql(pg, st):
    await trades(pg)
    await pg.get_by_test_id('match-row').wait_for(); await pg.wait_for_timeout(900)
    check(await pg.get_by_test_id('harbour').count() == 0, 'before the SQL: the tab as it was')
    await pg.goto(BASE + 'ship/benlist00001'); await pg.get_by_text('Needs one database step first').wait_for()
    check(True, 'and a ship page says which file to run')
    await pg.goto(BASE + 'trades'); await pg.get_by_role('button', name='Decline').click(); await pg.get_by_text('Declined').first.wait_for()
    check(last(st, 'answer_trade') is not None, 'answering falls back to the old way')

async def binders(pg, st):
    await pg.goto(BASE + 'tradeqr'); await pg.get_by_text('What’s on it').wait_for(); await pg.wait_for_timeout(500)
    check(await pg.get_by_role('switch', name='Alt arts').count() == 1, 'My trade QR lists your binders')

async def main():
    await run('visit', visit)
    await run('wide', lambda pg, st: visit(pg, st, '_wide'), width=1280, height=1100)
    await run('own', own)
    await run('requests', requests)
    await run('member', member, tester=False)
    await run('nosql', nosql, sql=False)
    await run('binders', binders, tester=False)
    print('ALL OK' if not fails else f'{len(fails)} FAILED: {fails}'); sys.exit(1 if fails else 0)
asyncio.run(main())
