# Browser check of the 15 Dec 2026 update (supabase/2026-12-15-points-retention.sql): the shop's "Use them now" swaps
# (redeem is sent; blocked ones say why), the monthly voyage (claim sends claim_voyage), the welcome-back card
# (claim sends claim_comeback), the streak repair prompt, the treasure chest on Rewards, the shop and a trade list.
# econ_v 0 hides all of it. Supabase and raw GitHub files are stubbed.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/points_retention_test.py OUTDIR
import asyncio, datetime, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
cat = json.load(open(REPO + 'market_catalog.json'))
CARD = next('t:' + str(c[0]) for c in cat['cards'] if c[2] == 'OP05-119')
today = datetime.date.today()
day = lambda n: (today - datetime.timedelta(days=n)).isoformat()

def points(v):
    # checked in today and 2-9 days ago except 5 days ago: yesterday is missed, and a repair would join the runs
    p = {'pts': 900, 'bounty': 1500, 'earned_bounty': 1200, 'today': day(0), 'streak': 1, 'freeze_left': False, 'checked_in': True,
         'days': [day(n) for n in (9, 8, 7, 6, 4, 3, 2, 0)], 'ms': {}, 'log': [], 'swaps': [], 'week': day(0), 'quests': [], 'remind': False,
         'rate': {'pct': 100, 'live': True, 'free': 100, 'pro': 150}, 'ppa': 750, 'unlocks': [], 'poster': None, 'month': {'earned': 0, 'missed': 0},
         'rules': False, 'sets': [], 'looks': 2, 'set_v': 2, 'parts': [], 'events': [], 'rank_v': 1, 'act': 1200, 'scanned': 0, 'ranks': ['supernova', 'worstgen']}
    if v:
        p.update(econ_v=1, spent=650, alerts_extra=5, repairs=0,
                 comeback={'from': day(2), 'days': 3, 'need': 3, 'until': (today + datetime.timedelta(days=4)).isoformat(), 'claimed': False},
                 voyage={'month': today.strftime('%Y-%m'), 'knots': 8, 'got': [1], 'done': 2})
    return p

TRADE = {'name': 'Grand Line Traders', 'live': True, 'mine': False, 'updated': '2026-12-14T00:00:00Z',
         'items': [{'id': 'a1', 'card': CARD, 'name': 'Card', 'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'num': 'OP05-119'}],
         'poster': {'bounty': 5300, 'frame': None, 'style': {}, 'card': None, 'unlocks': [], 'spent': 2400}}

async def run(case, v):
    calls = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 2600}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-10-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        async def sb(route):
            u = route.request.url
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': False})
            if '/rpc/my_points' in u: return await route.fulfill(json=points(v))
            if '/rpc/my_scans' in u: return await route.fulfill(json={'unlimited': False, 'limit': 40, 'extra': 10, 'used': 33, 'left': 7, 'resets': '2027-01-01'})
            if '/rpc/get_trade_list' in u: return await route.fulfill(json=TRADE)
            if '/rpc/claim_' in u or '/rpc/redeem' in u:
                calls.append(u.split('/rpc/')[1] + ' ' + (route.request.post_data or ''))
                return await route.fulfill(json={**points(v), 'claimed': True, 'pro_days': 3, 'redemption': 'r1'})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            f = REPO + route.request.url.split('/master/', 1)[1].split('?')[0]
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        text = lambda: pg.evaluate('document.body.innerText')

        await pg.goto('http://localhost:8765/rewards'); await pg.wait_for_timeout(7000)
        if await pg.get_by_text('Skip', exact=True).count(): await pg.get_by_text('Skip', exact=True).first.click(); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/{case}-today.png', full_page=True)
        t = await text(); open(f'{OUT}/{case}-today.txt', 'w').write(t)
        if v:
            assert 'Welcome back' in t and 'Claim your welcome back' in t and '3 days of Pro, free' in t, 'welcome-back card'
            assert 'A streak repair (200 points) brings back your 9-day streak' in t, 'repair prompt'
            assert 'voyage' in t and 'Bounty to claim' in t, 'voyage strip on Today'
            await pg.get_by_text('Claim your welcome back').first.click(); await pg.wait_for_timeout(1200)
            assert calls and calls[-1].startswith('claim_comeback'), calls
        else:
            assert 'Welcome back' not in t and 'streak repair' not in t and 'voyage' not in t, 'hidden before the database update'

        await pg.goto('http://localhost:8765/rewards?tab=bounties'); await pg.wait_for_timeout(5000)
        await pg.screenshot(path=f'{OUT}/{case}-bounties.png', full_page=True)
        t = await text(); open(f'{OUT}/{case}-bounties.txt', 'w').write(t)
        if v:
            assert 'Open water' in t and '+฿50M' in t and 'Voyages completed: 2' in t and '4 more knots to Halfway' in t, 'voyage panel'
            await pg.get_by_text('+฿50M').first.click(); await pg.wait_for_timeout(1200)
            assert calls[-1].startswith('claim_voyage') and '"stop":2' in calls[-1].replace(' ', ''), calls
        else:
            assert 'Open water' not in t, 'no voyage'

        await pg.goto('http://localhost:8765/rewards?tab=points'); await pg.wait_for_timeout(4000)
        t = await text()
        assert ('Copper Chest' in t and '650 spent' in t and 'Spend 1,350 more for the Silver Chest' in t) == bool(v), 'chest on Rewards'

        await pg.goto('http://localhost:8765/shop'); await pg.wait_for_timeout(5000)
        await pg.screenshot(path=f'{OUT}/{case}-shop.png', full_page=True)
        t = await text(); open(f'{OUT}/{case}-shop.txt', 'w').write(t)
        if v:
            assert 'Use them now' in t and '+10 scans this month' in t and '7 of 40 scans left this month' in t, 'repeat buys'
            assert 'All 5 bought' in t and 'Brings back your 9-day streak' in t and 'Copper Chest' in t, 'alert cap, repair note, chest'
            await pg.get_by_text('+10 scans this month').first.click(); await pg.wait_for_timeout(1000)
            t2 = await text(); assert 'Swap 150 points' in t2 and 'on top of your free ones' in t2, 'scan sheet'
            await pg.screenshot(path=f'{OUT}/{case}-scans-sheet.png')
            await pg.get_by_text('Swap 150 points').first.click(); await pg.wait_for_timeout(1200)
            assert calls[-1].startswith('redeem') and 'scans10' in calls[-1], calls
            n = len(calls)
            await pg.goto('http://localhost:8765/shop?item=alert1'); await pg.wait_for_timeout(5000)
            t3 = await text(); assert 'Swap 150 points' not in t3, 'capped alert cannot be swapped'
            assert len(calls) == n
        else:
            assert 'Use them now' not in t and '+10 scans' not in t and 'Chest' not in t, 'hidden'

        await pg.goto('http://localhost:8765/t/abcdefabcdef'); await pg.wait_for_timeout(7000)
        await pg.screenshot(path=f'{OUT}/{case}-tradelist.png')
        t = await text()
        assert 'Grand Line Traders' in t and 'Silver Chest' in t, 'chest on the trade list'
        print(case, '| errors:', errs[:2] if errs else 'none', '| calls:', [c.split(' ')[0] for c in calls])
        assert not errs, errs
        await b.close()

async def main():
    await run('v1', 1); await run('v0', 0)
asyncio.run(main())
