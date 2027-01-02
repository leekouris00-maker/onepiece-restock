# Browser check of Haki and Devil Fruits (12 Dec 2026, supabase/2026-12-12e-haki-devil-fruits.sql): the two new collections
# in the points shop, Try it on, the Pro lock on Devil Fruits, the poster's Haki slot, and a poster wearing both.
# Supabase and raw GitHub files are stubbed. Usage: python tests-web/spa.py web-dist &  then  python tests-web/points_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
KEY, GROUP = 't:485262', '17675'
LOOKS = int(os.environ.get('LOOKS', '2'))

def points(member):
    rate = {'pct': 150 if member else 25, 'live': True, 'free': 25, 'pro': 150}
    return {'pts': 3120, 'bounty': 1240, 'earned_bounty': 990, 'today': '2026-12-12', 'streak': 9, 'freeze_left': True, 'checked_in': False,
            'days': ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'],
            'ms': {'card1': '2026-12-01'}, 'log': [{'at': '2026-12-12T00:00:00Z', 'delta': 2275, 'why': 'Points rate change: your balance ×7.5 (750 points = A$1 now)'}],
            'swaps': [], 'week': '2026-12-07', 'quests': [{'id': 'movers', 'label': 'Check the top movers', 'done': True, 'claimed': False},
            {'id': 'scan', 'label': 'Scan a card', 'done': False, 'claimed': False}, {'id': 'meta', 'label': 'Read the ban list', 'done': False, 'claimed': False}],
            'sets': [], 'remind': True, 'rate': rate, 'ppa': 750, 'looks': LOOKS,
            'unlocks': (['frame_sail','frame_navy','holo','pin_wax','stamp_doa','paper_salt','bonus_east','frame_map','border_gold','frame_seaking','paper_black','fx_magma','fx_flame','haki_conqueror','haki_observe'] if member else ['frame_sail','pin_wax','haki_observe']),
            'poster': ({'item': None, 'frame': 'map', 'style': {'pin': 'wax', 'border': 'gold', 'fx': 'magma', 'haki': 'conqueror'}} if member else {'item': None, 'frame': None, 'style': {'haki': 'observe'}}),
            'month': {'earned': 41, 'missed': 0 if member else 205}, 'rules': False, 'rules_from': '2027-01-11'}

async def run(case, member, steps):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 2600}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        settings = [{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'},
                    {'key': 'points_per_aud', 'value': 750}]
        owned = [dict(id='o1', card=KEY, name='Card', qty=1, kind='Card', cond='Raw', lang='EN', grp='Binder', status='owned', added='2026-11-20', notes='', updated_at='2026-11-20T00:00:00Z')]
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rest/v1/owned' in u and route.request.method == 'GET': return await route.fulfill(json=owned)
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': member, 'source': 'stripe' if member else None})
            if '/rpc/my_points' in u: return await route.fulfill(json=points(member))
            if '/rpc/card_interest' in u: return await route.fulfill(json={'watched': [{'card': 't:485262', 'n': 7}], 'wanted': [{'card': 't:530122', 'n': 4, 'at': 180}]})
            if '/rpc/set_poster_look' in u: return await route.fulfill(json={'item': None, 'frame': 'seaking', 'style': {'paper': 'salt'}})
            if '/rpc/my_referral' in u: return await route.fulfill(json={'code': 'OM9823', 'joined': 0, 'rewarded': 0})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            if path == f'card_signals/{GROUP}.json':
                d = json.load(open(REPO + path)); e = d['items'][KEY]
                e.update(grade={'psa10': 190, 'psa9': 95, 'gem': 0.85, 'gem_est': True},
                         supply={'n': 9, 'base7': 14, 'chg7': -35.7, 'drying': True, 'floor': 92.0, 'au_floor': 128.0, 'spread': -12.0},
                         meta={'pct': 22.5, 'avg': 3.4, 'leaders': [['Buggy', 0.167, 0.021], ['Rocks.D.Xebec', 0.146, 0.0]], 'nlead': 2, 'single': True, 'watch': True},
                         land=dict(e.get('land', {}), au=128.0, jp=98.0))
                return await route.fulfill(json=d)
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        for name, path, wait, fn in steps:
            await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)
            if fn: await fn(pg)
            await pg.screenshot(path=f'{OUT}/{case}-{name}.png', full_page=True)
            t = await pg.evaluate('document.body.innerText')
            print(case, name, '| errors:', errs[:2] if errs else 'none')
            open(f'{OUT}/{case}-{name}.txt', 'w').write(t)
        await b.close()

async def main():
    async def open_flame(pg): await pg.get_by_label('Flame Fruit', exact=False).first.click(); await pg.wait_for_timeout(3000)
    async def open_armament(pg): await pg.get_by_label('Armament Haki', exact=False).first.click(); await pg.wait_for_timeout(3000)
    async def slot_haki(pg): await pg.get_by_text('Customise', exact=True).first.click(); await pg.wait_for_timeout(600); await pg.get_by_text('Haki', exact=True).first.click(); await pg.wait_for_timeout(1500)
    async def to_haki(pg): await pg.get_by_text('Willpower round your card', exact=False).first.scroll_into_view_if_needed(); await pg.wait_for_timeout(1500)
    async def to_fruits(pg): await pg.get_by_text('One power round the edge', exact=False).first.scroll_into_view_if_needed(); await pg.wait_for_timeout(1500)
    async def slot_fx(pg): await pg.get_by_text('Customise', exact=True).first.click(); await pg.wait_for_timeout(600); await pg.get_by_text('Devil Fruit', exact=True).first.click(); await pg.wait_for_timeout(1500)
    if LOOKS < 2:
        await run('old', True, [('shop', '/shop', 5000, None), ('poster', '/poster', 5000, None)])
        return
    await run('free', False, [('shop', '/shop?shelf=poster', 5000, to_haki), ('shop-fruits', '/shop?shelf=poster', 5000, to_fruits), ('prolock', '/shop?shelf=poster', 4000, open_flame), ('tryon', '/shop?shelf=poster', 4000, open_armament), ('poster-haki', '/poster', 5000, slot_haki)])
    await run('pro', True, [('tryon', '/shop?item=fx_thunder', 5000, None), ('poster', '/poster', 6000, None), ('poster-fx', '/poster', 5000, slot_fx)])
asyncio.run(main())
