# Browser check (17 Dec 2026): tools being tested show only to testers (src/beta.jsx, supabase/2026-12-17-testers.sql).
#   pro     = a Pro member who isn't a tester: no Deal Checker, no signal numbers, no picks, and no locks or Pro tags for them
#   free    = a free account who isn't a tester: the same (and no "join Pro" in front of them)
#   tester  = a FREE account the owner made a tester: all of them, marked Beta, with "Report a wrong result"
#   owner   = always a tester, also before the SQL is run (am_tester missing); Owner stats › Testers adds and removes
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/testers_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
KEY, GROUP = 't:485262', '17675'
LOCKS = ['How fast it sells and how many are listed', 'See the 3-way landed cost', 'See the verdict and expected value', 'Top-cut use, leaders and ban risk']
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)

async def run(case, member=False, tester=False, owner=False, sql=True):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 2600}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        settings = [{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}]
        testers, sets, starts = [], [], []
        missing = {'code': 'PGRST202', 'message': 'Could not find the function public.x in the schema cache'}
        async def sb(route):
            u = route.request.url
            body = json.loads(route.request.post_data or '{}') if route.request.method == 'POST' and route.request.post_data else {}
            if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': member or owner, 'source': 'stripe' if member else None})
            if '/rpc/am_tester' in u: return await route.fulfill(json=tester or owner) if sql else await route.fulfill(status=404, json=missing)
            if '/rpc/am_owner' in u: return await route.fulfill(json={'owner': owner, 'claimable': False})
            if '/rpc/owner_stats' in u:
                return await route.fulfill(json={'users': 12, 'new7': 3, 'active_today': 2, 'active7': 6, 'active30': 9, 'today': '2026-12-17', 'points': {'outstanding': 1500, 'holders': 4, 'issued': 3000, 'spent': 1500},
                                                 'retention': {k: [1, 2] for k in ('d1', 'd7', 'd30', 'd7_rewards', 'd7_no_rewards')}, 'checkins14': [{'day': f'2026-12-{d:02d}', 'n': d % 3} for d in range(4, 18)],
                                                 'milestones': {}, 'swaps': [], 'features': []})
            if '/rpc/owner_testers' in u: return await route.fulfill(json=testers) if sql else await route.fulfill(status=404, json=missing)
            if '/rpc/owner_set_tester' in u:
                sets.append(body); e = body['p_email'].strip().lower()
                if e == 'nobody@x': return await route.fulfill(json={'ok': False, 'why': 'noaccount'})
                testers[:] = [t for t in testers if t['email'] != e]
                if body['p_on']: testers.insert(0, {'email': e, 'added': '2026-12-17T00:00:00Z', 'member': e == 'owen@x'})
                return await route.fulfill(json={'ok': True, 'email': e, 'on': body['p_on']})
            if '/rpc/deal_check_start' in u: starts.append(body); return await route.fulfill(json={'ok': False, 'why': 'beta'})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            if path == f'card_signals/{GROUP}.json':
                d = json.load(open(REPO + path)); e = d['items'][KEY]
                us = (e.get('land') or {}).get('us') or 120.0
                e.update(liq={'n7': 4, 'n30': 16, 'n90': 40, 'grade': 'high', 'score': 71, 'through': 0.64}, grade={'psa10': 190, 'psa9': 95, 'gem': 0.85, 'gem_est': True},
                         supply={'n': 9, 'base7': 14, 'chg7': -35.7, 'drying': True, 'floor': 92.0, 'au_floor': 128.0, 'au_n': 3, 'spread': -12.0},
                         meta={'pct': 22.5, 'avg': 3.4, 'leaders': [['Buggy', 0.167, 0.021]], 'nlead': 1, 'single': True, 'watch': True},
                         land={'us': us, 'au': 128.0, 'jp': 98.0})
                return await route.fulfill(json=d)
            if path == 'ebay_value.json':
                d = json.load(open(REPO + path))
                # one row that is certainly on the deals board, whatever today's file holds
                row = {'id': 'v1|424242|0', 'kind': 'solid', 'tier': 3, 'num': 'OP05-119', 'card': KEY, 'title': 'TESTROW Luffy OP05-119', 'lang': 'en', 'price': 80, 'post': 5, 'total': 85, 'worth': 110, 'pct': 22.7,
                       'under': 25, 'url': 'https://www.ebay.com.au/itm/424242', 'image': None, 'seller': ['99.9', 900], 'checked': 1766000000, 'found': 1766000000, 'base': 'sold', 'trust': 80}
                if d.get('board'): row = dict(d['board'][0], title='TESTROW Luffy OP05-119', kind='solid')
                d['board'] = [row]; d['pick'] = None; d['solid'] = [row]; d['suggest'] = None; d['queue'] = []; d['suggest_queue'] = []
                return await route.fulfill(json=d)
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        txt = lambda: pg.evaluate('document.body.innerText')
        async def go(path, wait=5000, shot=None):
            await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)
            if shot: await pg.screenshot(path=f'{OUT}/testers-{case}-{shot}.png', full_page=True)
            return await txt()
        on = tester or owner
        print(case)

        # ---- card page: market signals
        t = await go(f'/card/{KEY}', 6500, 'card')
        shown = [l for l in LOCKS if l in t]
        check('Market signals' in t and '52W low' in t, 'signals: the panel and the 52-week bar show')
        check(not shown, f'signals: no Pro locks for anyone {shown}')
        if on:
            check('16 in 30d' in t and 'Bought in Australia' in t and 'Played in 22.5%' in t and '71/100' in t, 'signals: tester sees the numbers')
            check('Market signals is being tested' in t and 'Report a wrong result' in t and 'BETA' in t, 'signals: marked Beta with the report link')
        else:
            check('16 in 30d' not in t and 'Bought in Australia' not in t and 'Played in 22.5%' not in t and 'Worth grading' not in t, 'signals: numbers and modules hidden')
            check('being tested' not in t and 'BETA' not in t, 'signals: no Beta wording for non-testers')

        # ---- Deal Checker page
        t = await go('/check?mode=paste', 4500, 'check')      # 1 Jan 2027: the page opens on "Pick the item"; this is the paste tab
        if on:
            check('Paste an eBay link' in t and 'The Deal Checker is being tested' in t, 'check: tester gets the page, marked as being tested')
            check('part of Pro' not in t and 'with Pro' not in t, 'check: no Pro lock for a free tester')
            await pg.get_by_test_id('check-input').fill('Luffy OP05-119 parallel japanese $70'); await pg.wait_for_timeout(400)
            await pg.get_by_text('Check this deal', exact=True).first.click(); await pg.wait_for_timeout(1500)
            check(len(starts) == 1 and 'isn’t open on your account yet' in await txt(), 'check: if the server says beta, it says so in plain words')
        else:
            check('The Deal Checker isn’t open yet' in t and 'Paste an eBay link' not in t, 'check: not open, no form')
            check(await pg.get_by_test_id('check-input').count() == 0 and 'part of Pro' not in t, 'check: no input and no Pro pitch')

        # ---- picks page
        t = await go('/pick', 5000, 'pick')
        if on:
            check('The deals board is being tested' in t and 'WORTH A LOOK' in t.upper(), 'pick: tester sees the board with its row')
            check('with Pro' not in t, 'pick: no Pro lock on the board for a free tester')
        else:
            check('How deals are checked' in t and 'WORTH A LOOK' not in t.upper(), 'pick: the open listings, no board')

        # ---- Home and the eBay deals list
        t = await go('/', 5500, 'home')
        check(('DEAL CHECKER' in t.upper()) == on, f'home: Deal Checker tile {"shows" if on else "hidden"}')
        check(('TESTROW' in t) == on, f'home: pick tile {"shows" if on else "hidden"}')
        t = await go('/market?tab=restocks&part=deals', 5500, 'deals')
        check(('Found a listing? Check the price' in t) == on, f'deals: Check a deal row {"shows" if on else "hidden"}')
        check(('WORTH A LOOK' in t.upper()) == on, f'deals: board {"shows" if on else "hidden"}')

        # ---- Pro page: only what every member gets
        t = await go('/pro', 4000, 'pro')
        check('Deal Checker' not in t and 'Market signals' not in t and 'deals board' not in t.lower(), 'pro: tested tools are not on the perks list')
        check('eBay deal alerts' in t and 'Unlimited scanning' in t and 'Binders' in t, 'pro: deal alerts and the proven perks still listed')

        # ---- owner: the Testers section
        if owner:
            t = await go('/stats', 4500, 'stats')
            if not sql:
                check('Testers' in t and '2026-12-17-testers.sql' in t, 'stats: before the SQL it says which file to run')
            else:
                check('Testers (0)' in t and 'No testers yet' in t, 'stats: empty list')
                box = pg.get_by_test_id('tester-email')
                await box.fill('nobody@x'); await pg.get_by_text('Add tester', exact=True).click(); await pg.wait_for_timeout(1200)
                check('No account with the email nobody@x' in await txt(), 'stats: unknown email explained')
                await box.fill(' Owen@X '); await pg.get_by_text('Add tester', exact=True).click(); await pg.wait_for_timeout(1500)
                t = await txt(); await pg.screenshot(path=f'{OUT}/testers-{case}-stats-added.png', full_page=True)
                check('Testers (1)' in t and 'owen@x' in t and 'Pro · added 17 Dec' in t, 'stats: tester added and listed')
                check(sets[-1] == {'p_email': 'Owen@X', 'p_on': True}, f'stats: sends the email trimmed {sets[-1]}')
                await pg.get_by_text('Remove', exact=True).click(); await pg.wait_for_timeout(1500)
                check('Testers (0)' in await txt() and sets[-1] == {'p_email': 'owen@x', 'p_on': False}, 'stats: tester removed')
        check(not errs, f'no page errors {errs[:1]}')
        await b.close()

async def main():
    await run('pro', member=True)
    await run('free')
    await run('tester', tester=True)
    await run('owner', owner=True)
    await run('owner-nosql', owner=True, sql=False)
    print('FAILED: ' + '; '.join(fails) if fails else 'all passed')
    sys.exit(1 if fails else 0)
asyncio.run(main())
