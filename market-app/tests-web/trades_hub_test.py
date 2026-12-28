# Browser check (18 Dec 2026): Market › Trades (src/tradesview.jsx, supabase/2026-12-18c-trades-hub.sql).
#   the Trades tab in Market (six tabs: the row scrolls on a phone); matches for you (watchlist sent as keys, a match
#   opens their list with the cards picked); wanted cards (add from search, remove); the feed (lists, wanted, a finished
#   verified trade, a new store card); signed out; before the SQL; trust lines in Find traders and on a list;
#   the Binder sighted panel in My trade QR; Owner stats › Binder photos.
# Usage: python tests-web/spa.py web-dist &  then  RAW=<repo root>/ python tests-web/trades_hub_test.py OUTDIR
import asyncio, datetime, json, os, sys
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'
CAT = json.load(open(RAW + 'market_catalog.json'))
CARDS = [c for c in CAT['cards'] if c[5] == 'card' and c[2]][:400:40]          # ten real cards
K = ['t:' + str(c[0]) for c in CARDS]
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
ago = lambda h: (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=h)).isoformat()
SIGHTED = {'sighted': ago(30), 'verified': 2, 'met': 0, 'agreed': 5}
PLAIN = {'sighted': None, 'verified': 0, 'met': 3, 'agreed': 9}
NONE = {'sighted': None, 'verified': 0, 'agreed': 0}

def hub(me=True):
    return {
        'matches': [
            {'id': 'benlist00001', 'name': 'Ben', 'place': 'Clayton', 'state': 'VIC', 'updated': ago(2), 'trust': SIGHTED,
             'has': [{'id': 'b1', 'card': K[0], 'qty': 1, 'cond': 'Raw', 'lang': 'EN'}, {'id': 'b2', 'card': K[1], 'qty': 1, 'cond': 'Raw', 'lang': 'EN'}], 'has_n': 2, 'wants': [K[2]], 'wants_n': 1},
            {'id': 'calist000001', 'name': 'Cal', 'place': None, 'state': 'NSW', 'updated': ago(50), 'trust': NONE,
             'has': [{'id': 'c1', 'card': K[3], 'qty': 1, 'cond': 'Raw', 'lang': 'EN'}], 'has_n': 1, 'wants': [], 'wants_n': 0}] if me else [],
        'feed': [
            {'t': 'want', 'at': ago(1), 'id': 'benlist00001', 'name': 'Ben', 'place': 'Clayton', 'state': 'VIC', 'trust': SIGHTED, 'cards': [K[2], K[4]], 'yours': 1 if me else 0},
            {'t': 'list', 'at': ago(3), 'id': 'calist000001', 'name': 'Cal', 'place': None, 'state': 'NSW', 'trust': PLAIN, 'count': 14, 'cards': K[3:7]},
            {'t': 'done', 'at': ago(30), 'id': 'vt1', 'n': 3}],
        'people': 2, 'cards': 31,
        'me': {'list': 'mylist000001', 'live': True, 'listed': True, 'on_list': 4, 'wants': [K[5]], 'waiting': 2, 'proof': None, 'trust': NONE} if me else None}

async def run(case, signed=True, owner=False, sql=True, width=390, steps=None):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 2400}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        init = "localStorage.setItem('pref:toured', '1');"
        if signed: init += f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});"
        await ctx.add_init_script(init)
        calls = []
        wants = [K[5]]
        proofs = [{'user_id': 'u-ben', 'name': 'Ben', 'place': 'Clayton', 'state': 'VIC', 'list': 'benlist00001', 'email': 'ben@x', 'path': 'u-ben/p.jpg', 'status': 'new', 'note': None, 'sent_at': ago(2), 'seen_at': None, 'sighted_at': None},
                  {'user_id': 'u-cal', 'name': 'Cal', 'place': None, 'state': 'NSW', 'list': 'calist000001', 'email': 'cal@x', 'path': 'u-cal/p.jpg', 'status': 'ok', 'note': None, 'sent_at': ago(80), 'seen_at': ago(70), 'sighted_at': ago(70)}]
        missing = {'code': 'PGRST202', 'message': 'Could not find the function public.trade_hub in the schema cache'}
        async def sb(route):
            u = route.request.url
            body = json.loads(route.request.post_data or '{}') if route.request.method == 'POST' and route.request.post_data else {}
            if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': True, 'source': None})
            if '/rpc/am_tester' in u: return await route.fulfill(json=owner)
            if '/rpc/am_owner' in u: return await route.fulfill(json={'owner': owner, 'claimable': False})
            if '/rpc/trade_hub' in u:
                calls.append(('hub', body))
                if not sql: return await route.fulfill(status=404, json=missing)
                h = hub(signed)
                if signed: h['me']['wants'] = list(wants)
                return await route.fulfill(json=h)
            if '/rpc/set_want' in u:
                calls.append(('want', body))
                if body.get('p_on'): wants.insert(0, body['p_card'])
                elif body['p_card'] in wants: wants.remove(body['p_card'])
                return await route.fulfill(json=list(wants))
            if '/rpc/find_traders' in u:
                return await route.fulfill(json=[{'id': 'benlist00001', 'name': 'Ben', 'place': 'Clayton', 'state': 'VIC', 'updated': ago(2), 'count': 9, 'cards': K[:4], 'trust': SIGHTED, 'mine': False},
                                                 {'id': 'calist000001', 'name': 'Cal', 'place': None, 'state': 'NSW', 'updated': ago(1), 'count': 14, 'cards': K[3:6], 'trust': PLAIN, 'mine': False}])
            if '/rpc/get_trade_list' in u:
                return await route.fulfill(json={'name': 'Ben', 'live': True, 'mine': False, 'updated': ago(2), 'items': [
                    {'id': 'b1', 'card': K[0], 'name': 'Card one', 'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'num': None},
                    {'id': 'b2', 'card': K[1], 'name': 'Card two', 'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'num': None},
                    {'id': 'b3', 'card': K[6], 'name': 'Card three', 'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'num': None}]})
            if '/rpc/trade_place' in u: return await route.fulfill(json={'place': 'Clayton', 'state': 'VIC', 'listed': True, 'trust': SIGHTED})
            if '/rpc/my_proof' in u: return await route.fulfill(json=None)
            if '/rpc/owner_stats' in u:
                return await route.fulfill(json={'users': 12, 'new7': 3, 'active_today': 2, 'active7': 6, 'active30': 9, 'today': '2026-12-18', 'points': {'outstanding': 1500, 'holders': 4, 'issued': 3000, 'spent': 1500},
                                                 'retention': {k: [1, 2] for k in ('d1', 'd7', 'd30', 'd7_rewards', 'd7_no_rewards')}, 'checkins14': [{'day': f'2026-12-{d:02d}', 'n': d % 3} for d in range(5, 19)],
                                                 'milestones': {}, 'swaps': [], 'features': []})
            if '/rpc/owner_testers' in u or '/rpc/owner_reports' in u: return await route.fulfill(json=[])
            if '/rpc/owner_proofs' in u: return await route.fulfill(json=proofs)
            if '/rpc/owner_proof_set' in u:
                calls.append(('proof', body)); x = next(x for x in proofs if x['user_id'] == body['p_user'])
                x['status'] = 'ok' if body['p_ok'] else 'no'; x['sighted_at'] = ago(0) if body['p_ok'] else None; x['note'] = body.get('p_note')
                return await route.fulfill(json=None)
            if '/storage/v1/object/sign/' in u: return await route.fulfill(json={'signedURL': '/object/sign/proofs/x.jpg?token=t'})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/watchlist' in u and route.request.method == 'GET': return await route.fulfill(json=[{'user_id': UID, 'card': K[0], 'below': None, 'above': None, 'created_at': ago(100)}])
            if '/rest/v1/store_listings' in u: return await route.fulfill(json=[{'id': 'l1', 'k': K[7], 'title': 'Shop card for the feed', 'kind': 'single', 'price': 42, 'qty': 1, 'photos': [], 'status': 'live', 'created_at': ago(5)},
                                                                                {'id': 'l2', 'k': K[8], 'title': 'An old listing', 'kind': 'single', 'price': 9, 'qty': 1, 'photos': [], 'status': 'live', 'created_at': ago(24 * 40)}])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def other(r):
            u = r.request.url
            if 'localhost' in u: return await r.continue_()
            if 'supabase.co' in u: return await sb(r)
            if 'raw.githubusercontent.com' in u:
                f = RAW + u.split('/master/', 1)[1].split('?')[0]
                return await r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else await r.fulfill(status=404, body='')
            return await r.fulfill(status=404, body='')
        await ctx.route('**/*', other)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.calls = calls
        print(case)
        await steps(pg)
        check(not errs, f'no page errors {errs[:2] if errs else ""}')
        await b.close()

txt = lambda pg: pg.evaluate('document.body.innerText')
async def goto(pg, path, wait=6000):
    await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)

async def member(pg):
    await goto(pg, '/market')
    t = await txt(pg)
    check(all(x in t for x in ('Prices', 'Trades', 'Restocks', 'Promos', 'Decks', 'Meta')), 'six tabs in Market')
    await pg.get_by_role('tab', name='Meta').click(); await pg.wait_for_timeout(1500)
    check('/market?tab=meta' in pg.url, 'the last tab can be reached on a phone')
    await pg.get_by_role('tab', name='Trades').click(); await pg.wait_for_timeout(3000)
    t = await txt(pg); await pg.screenshot(path=f'{OUT}/hub-member.png', full_page=True)
    check('tab=trades' in pg.url and 'Trade cards with other collectors' in t, 'Trades tab opens')
    check('2 collectors sharing 31 cards for trade' in t, 'how many people and cards')
    check(all(x in t for x in ('Find traders', 'Requests', 'My trade list')) and 'Verified trades' not in t, 'the ways in (verified trades only for testers)')
    check(await pg.get_by_label('Requests: 2 waiting').count() == 1, 'requests waiting are counted')
    hubs = [b for k, b in pg.calls if k == 'hub']
    check(any(K[0] in (b.get('keys') or []) for b in hubs), 'your watchlist is what gets matched')
    check('Matches for you' in t and t.index('Ben') < t.index('Cal'), 'matches, two-way match first')
    check('Has 2 cards you’re after' in t and 'Is after 1 card on your trade list' in t and 'You each have something the other wants' in t, 'both directions on one row')
    check('Binder sighted · ' in t and '2 verified trades' in t, 'trust line on a match')
    check('Wanted by you' in t and await pg.get_by_test_id('my-wants').count() == 1, 'your wanted cards')
    check('Ben is after 2 cards' in t and 'You have one of them on your trade list' in t, 'feed: a wanted post, and that you have one')
    check('Cal has 14 cards up for trade' in t and 'Met 3 traders' in t and 'agreed' not in t, 'feed: a list put up, with who they’ve met')
    check('A verified trade was completed' in t and '3 cards checked by OneMate' in t, 'feed: a finished verified trade')
    check('Shop card for the feed' in t and 'New in the OneMate store · A$42' in t and 'An old listing' not in t, 'feed: a new store card (not a 40-day-old one)')
    check('It isn’t a check of any card’s authenticity or condition' in t and 'Get “Binder sighted” for your list' in t, 'what sighted means, and the way to get it')
    # add a wanted card from search
    await pg.get_by_label('Add a wanted card').click(); await pg.wait_for_timeout(1200)
    t = await txt(pg)
    check('Add a wanted card' in t and 'From your watchlist' in t, 'the picker opens on your watchlist')
    num = CARDS[9][2]
    await pg.get_by_placeholder('Card name or number').fill(num); await pg.wait_for_timeout(1500)
    await pg.screenshot(path=f'{OUT}/hub-want-sheet.png')
    await pg.locator('[aria-label]').filter(has_text=num).first.click(); await pg.wait_for_timeout(1500)
    w = [b for k, b in pg.calls if k == 'want']
    check(len(w) == 1 and w[0]['p_on'] is True and w[0]['p_card'].startswith('t:'), 'posting a wanted card')
    check(await pg.get_by_test_id('my-wants').locator('[aria-label^="Take "]').count() == 2, 'it joins your wanted cards')
    await pg.get_by_test_id('my-wants').locator('[aria-label^="Take "]').first.click(); await pg.wait_for_timeout(1200)
    w = [b for k, b in pg.calls if k == 'want']
    check(len(w) == 2 and w[1]['p_on'] is False, 'removing a wanted card')
    # a match opens their list with the matching cards picked
    await pg.get_by_test_id('match-row').first.click(); await pg.wait_for_timeout(3500)
    t = await txt(pg); await pg.screenshot(path=f'{OUT}/hub-list.png', full_page=True)
    check('/t/benlist00001' in pg.url and 'pick=b1' in pg.url, 'a match opens their trade list')
    check(await pg.locator('[aria-selected="true"], [aria-label$=", picked"]').count() >= 2, 'with the cards you’re after already picked')
    check('Binder sighted · ' in t and '2 verified trades' in t, 'trust line on their list')
    await goto(pg, '/traders', 4000)
    t = await txt(pg); await pg.screenshot(path=f'{OUT}/hub-traders.png', full_page=True)
    check('Binder sighted · ' in t and 'Met 3 traders' in t, 'trust lines in Find traders')
    await goto(pg, '/tradeqr', 4000)
    t = await txt(pg); await pg.screenshot(path=f'{OUT}/hub-qr.png', full_page=True)
    check('Binder sighted' in t and 'handwritten note' in t and 'Send a photo' in t and 'Only you and OneMate can open the photo' in t, 'My trade QR: how to get Binder sighted')
    await goto(pg, '/tools', 4000)
    t = await txt(pg)
    check('Trades' in t and 'Trade requests' not in t and 'Find traders' not in t, 'Tools: one Trades tile, not two')
    await goto(pg, '/stats', 3000)
    check('Binder photos' not in await txt(pg), 'a member never sees the binder photos')

async def signed_out(pg):
    await goto(pg, '/market?tab=trades')
    t = await txt(pg); await pg.screenshot(path=f'{OUT}/hub-out.png', full_page=True)
    check('See who has the cards you’re after' in t and 'Sign in' in t, 'signed out: asked to sign in for matches')
    check('Matches for you' not in t and 'Wanted by you' not in t, 'signed out: no matches or wanted section')
    check('Cal has 14 cards up for trade' in t and 'Ben is after 2 cards' in t, 'signed out: the feed still shows')

async def before_sql(pg):
    await goto(pg, '/market?tab=trades')
    t = await txt(pg)
    check('Find traders' in t and 'My trade list' in t, 'before the SQL: the ways in still work')
    check('Matches for you' not in t and 'database step' not in t and 'Couldn’t load' not in t, 'before the SQL: a member sees no error')

async def owner_before_sql(pg):
    await goto(pg, '/market?tab=trades')
    t = await txt(pg)
    check('2026-12-18c-trades-hub.sql' in t, 'before the SQL: the owner is told which file to run')
    check('Verified trades' in t, 'testers get the Verified trades button')

async def owner(pg):
    await goto(pg, '/stats', 6000)
    t = await txt(pg); await pg.screenshot(path=f'{OUT}/hub-owner.png', full_page=True)
    check('Binder photos (1 to look at)' in t and 'ben@x' in t and 'Ben · Clayton, VIC' in t, 'owner: one photo waiting, with who sent it')
    await pg.get_by_role('button', name='Sighted', exact=True).click(); await pg.wait_for_timeout(1500)
    pr = [b for k, b in pg.calls if k == 'proof']
    check(len(pr) == 1 and pr[0]['p_user'] == 'u-ben' and pr[0]['p_ok'] is True, 'owner: Sighted')
    t = await txt(pg)
    check('No photos waiting' in t and 'Show answered (2)' in t, 'owner: the queue empties')

async def wide(pg):
    await goto(pg, '/market?tab=trades')
    t = await txt(pg); await pg.screenshot(path=f'{OUT}/hub-wide.png', full_page=False)
    check('Matches for you' in t and 'Latest' in t and all(x in t for x in ('Prices', 'Trades', 'Meta')), 'computer width: tabs and the Trades tab')

async def main():
    await run('member', steps=member)
    await run('signed out', signed=False, steps=signed_out)
    await run('member, before the SQL', sql=False, steps=before_sql)
    await run('owner, before the SQL', owner=True, sql=False, steps=owner_before_sql)
    await run('owner', owner=True, steps=owner)
    await run('computer', width=1440, steps=wide)
    print('ALL OK' if not fails else f'{len(fails)} FAILED: {fails}')
    sys.exit(1 if fails else 0)
asyncio.run(main())
