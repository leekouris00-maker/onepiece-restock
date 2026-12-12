# Browser check of the 13 Dec 2026 set bounties: Bounties tab with set_v 2 (10% step, bigger amounts, Leader / Secret
# Rare bounties, release week open + upcoming, claim buttons) and set_v 1 (old steps, no new panels).
# Supabase and raw GitHub files are stubbed. Usage: python tests-web/spa.py web-dist &  then  python tests-web/set_bounties_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
cat = json.load(open(REPO + 'market_catalog.json'))
LEAD = sorted({c[2] for c in cat['cards'] if c[2].startswith('OP05-') and c[4] == 'L'})

def points(v):
    p = {'pts': 3120, 'bounty': 1240, 'earned_bounty': 990, 'today': '2026-12-13', 'streak': 9, 'freeze_left': True, 'checked_in': True,
         'days': [], 'ms': {}, 'log': [], 'swaps': [], 'week': '2026-12-07', 'quests': [], 'remind': False,
         'rate': {'pct': 25, 'live': True, 'free': 25, 'pro': 150}, 'ppa': 750, 'unlocks': [], 'poster': None, 'month': {'earned': 0, 'missed': 0},
         'rules': False, 'sets': ['set:OP05:25'], 'looks': 2}
    if v == 2:
        p.update(set_v=2, parts=[], events=[
            {'code': 'OP18', 'name': 'The Dominance of God', 'starts': '2026-12-08', 'ends': '2026-12-21', 'open': True, 'have': 10, 'need': 10, 'amt': 50, 'claimed': False},
            {'code': 'EB06', 'name': 'Extra Booster East Blue', 'starts': '2027-01-29', 'ends': '2027-02-11', 'open': False, 'have': 0, 'need': 10, 'amt': 50, 'claimed': False}])
    return p

async def run(case, v):
    owned = [dict(id=f'o{i}', card=None, name='Card', qty=1, kind='Card', cond='Raw', lang='EN', grp='Binder', status='owned', added='2026-11-20',
                  notes='', num=f'OP05-{i:03d}', updated_at='2026-11-20T00:00:00Z') for i in range(1, 61)]
    owned += [dict(id='l' + n, card=None, name='L', qty=1, kind='Card', cond='Raw', lang='EN', grp='Binder', status='owned', added='2026-11-20',
                   notes='', num=n, updated_at='2026-11-20T00:00:00Z') for n in LEAD]
    calls = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 2400}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        async def sb(route):
            u = route.request.url
            if '/rest/v1/owned' in u and route.request.method == 'GET': return await route.fulfill(json=owned)
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': False})
            if '/rpc/my_points' in u: return await route.fulfill(json=points(v))
            if '/rpc/claim_' in u:
                calls.append((u.split('/rpc/')[1], route.request.post_data)); return await route.fulfill(json=points(v))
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
        await pg.screenshot(path=f'{OUT}/{case}-bounties.png', full_page=True)
        t = await pg.evaluate('document.body.innerText'); open(f'{OUT}/{case}-bounties.txt', 'w').write(t)
        if v == 2:
            assert 'Release week' in t and 'Starts' in t, 'release week panel'
            assert '10% ฿25M' in t and 'all ฿750M' in t, 'new steps text'
            await pg.get_by_text('Claim ฿50M bounty').first.click(); await pg.wait_for_timeout(800)
            btn = pg.get_by_text('Claim ฿225M bounty')
            assert await btn.count(), 'set claim = 10% + 50% + every Leader (25+150+50)'
            await btn.first.click(); await pg.wait_for_timeout(1500)
            print(case, 'claims sent:', [c[0] for c in calls])
            assert [c[0] for c in calls] == ['claim_event', 'claim_set', 'claim_set', 'claim_part'], calls
        else:
            assert 'Release week' not in t and '25% ฿25M' in t and '10%' not in t, 'old steps only'
        print(case, '| errors:', errs[:2] if errs else 'none')
        await b.close()

async def main():
    await run('v2', 2); await run('v1', 1)
asyncio.run(main())
