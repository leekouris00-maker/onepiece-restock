# Browser check of the 14 Dec 2026 update (supabase/2026-12-14-rank-rewards.sql): Rewards › Bounties shows rank-up
# rewards (claim sends claim_rank) and the scan milestones with progress; the shop shows 30 days of Pro; someone's
# trade list shows their wanted poster with their looks. rank_v 0 hides the new parts.
# Supabase and raw GitHub files are stubbed. Usage: python tests-web/spa.py web-dist &  then  python tests-web/rank_rewards_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
cat = json.load(open(REPO + 'market_catalog.json'))
CARD = next('t:' + str(c[0]) for c in cat['cards'] if c[2] == 'OP05-119')

def points(v):
    p = {'pts': 4000, 'bounty': 6200, 'earned_bounty': 1200, 'today': '2026-12-14', 'streak': 9, 'freeze_left': True, 'checked_in': True,
         'days': [], 'ms': {'scan': '2026-12-01'}, 'log': [], 'swaps': [], 'week': '2026-12-14', 'quests': [], 'remind': False,
         'rate': {'pct': 25, 'live': True, 'free': 25, 'pro': 150}, 'ppa': 750, 'unlocks': [], 'poster': None, 'month': {'earned': 0, 'missed': 0},
         'rules': False, 'sets': [], 'looks': 2, 'set_v': 2, 'parts': [], 'events': []}
    if v:
        p.update(rank_v=1, act=1200, scanned=160, ranks=['supernova'])
    return p

TRADE = {'name': 'Grand Line Traders', 'live': True, 'mine': False, 'updated': '2026-12-14T00:00:00Z',
         'items': [{'id': 'a1', 'card': CARD, 'name': 'Card', 'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'num': 'OP05-119'}],
         'poster': {'bounty': 5300, 'frame': 'drift', 'style': {'haki': 'observe', 'fx': 'flame'}, 'card': None,
                    'unlocks': ['frame_drift', 'haki_observe', 'fx_flame']}}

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
            if '/rpc/get_trade_list' in u: return await route.fulfill(json=TRADE)
            if '/rpc/claim_' in u:
                calls.append(u.split('/rpc/')[1]); return await route.fulfill(json={**points(v), 'claimed': True})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            f = REPO + route.request.url.split('/master/', 1)[1].split('?')[0]
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))

        await pg.goto('http://localhost:8765/rewards?tab=bounties'); await pg.wait_for_timeout(7000)
        if await pg.get_by_text('Skip', exact=True).count(): await pg.get_by_text('Skip', exact=True).first.click(); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/{case}-bounties.png', full_page=True)
        t = await pg.evaluate('document.body.innerText'); open(f'{OUT}/{case}-bounties.txt', 'w').write(t)
        if v:
            assert 'Rank-up rewards' in t and 'Claim +250' in t and 'At ฿2B from activity' in t, 'rank-up panel'
            assert 'Scan 250 cards' in t and '160 of 250 scanned' in t, 'scan milestone progress'
            await pg.get_by_text('Claim +250').first.click(); await pg.wait_for_timeout(1200)
            assert calls == ['claim_rank'], calls
        else:
            assert 'Rank-up rewards' not in t and 'Scan 250 cards' not in t, 'hidden before the database update'

        await pg.goto('http://localhost:8765/shop'); await pg.wait_for_timeout(5000)
        t = await pg.evaluate('document.body.innerText'); open(f'{OUT}/{case}-shop.txt', 'w').write(t)
        if v:
            assert '30 days of Pro' in t, 'pass in shop'
            await pg.get_by_text('30 days of Pro').first.click(); await pg.wait_for_timeout(1000)
            t2 = await pg.evaluate('document.body.innerText')
            assert 'never charges you' in t2 and 'Unlock for 3,750 points' in t2, 'pass sheet'
            await pg.screenshot(path=f'{OUT}/{case}-pass.png')
        else:
            assert '30 days of Pro' not in t, 'pass hidden'

        if v:
            await pg.goto('http://localhost:8765/t/abcdefabcdef'); await pg.wait_for_timeout(7000)
            await pg.screenshot(path=f'{OUT}/{case}-tradelist.png')
            n = await pg.evaluate('document.querySelectorAll("canvas").length')
            assert n >= 1, 'poster canvas on the trade list'
            t = await pg.evaluate('document.body.innerText')
            assert 'Grand Line Traders' in t, 'list name'
        print(case, '| errors:', errs[:2] if errs else 'none')
        assert not errs, errs
        await b.close()

async def main():
    await run('v1', 1); await run('v0', 0)
asyncio.run(main())
