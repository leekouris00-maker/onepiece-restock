# Browser check of the 15 Dec 2026 looks and quests update (supabase/2026-12-15d-looks-quests.sql, bind_v 1):
# the shop's featured shelf, binder looks (try on, unlock) and bundles; daily quests, the 7-day ladder, the Day 7 crate,
# binder milestones and the full history on Rewards; and the binder studio (tabs, live preview, trying on locked looks,
# "Unlock 2 items for 900 pts & apply"). bind_v 0 hides all of it. Supabase and raw GitHub files are stubbed.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/looks_quests_test.py OUTDIR
import asyncio, datetime, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
os.makedirs(OUT, exist_ok=True)
UID = '11111111-1111-1111-1111-111111111111'
today = datetime.date.today()
day = lambda n: (today - datetime.timedelta(days=n)).isoformat()

def points(v, got=()):
    p = {'pts': 1000, 'bounty': 1500, 'earned_bounty': 1200, 'today': day(0), 'streak': 7, 'freeze_left': True, 'checked_in': True,
         'days': [day(n) for n in range(7)], 'ms': {}, 'swaps': [], 'week': day(0), 'quests': [], 'remind': False,
         'log': [{'at': today.isoformat() + 'T01:00:00Z', 'delta': 10, 'why': 'Daily check-in'}],
         'rate': {'pct': 100, 'live': True, 'free': 100, 'pro': 150}, 'ppa': 750, 'unlocks': ['bs_gold', *got], 'poster': None, 'month': {'earned': 0, 'missed': 0},
         'rules': False, 'sets': [], 'looks': 2, 'set_v': 2, 'parts': [], 'events': [], 'rank_v': 1, 'act': 1200, 'scanned': 0, 'ranks': ['supernova', 'worstgen'],
         'econ_v': 1, 'spent': 200, 'alerts_extra': 0, 'repairs': 0, 'comeback': None, 'voyage': {'month': today.strftime('%Y-%m'), 'knots': 2, 'got': [], 'done': 0}}
    if v:
        p.update(bind_v=1, crate={'waiting': 1, 'opened': 0},
                 daily={'day': day(0), 'all': False, 'list': [
                     {'id': 'd_checkin', 'label': 'Open today’s Morning Log', 'need': 1, 'have': 1, 'claimed': True},
                     {'id': 'd_add', 'label': 'Add 2 cards to your collection', 'need': 2, 'have': 1, 'claimed': False},
                     {'id': 'd_search', 'label': 'Look up 3 cards', 'need': 3, 'have': 3, 'claimed': False}]},
                 bms=[{'id': 'bm_first', 'done': True, 'claimed': True}, {'id': 'bm_page', 'done': False, 'claimed': False}, {'id': 'bm_style', 'done': True, 'claimed': False}])
    return p

def owned_rows():
    base = dict(qty=1, kind='Card', notes='', status='owned', added='2026-11-20', grp='Binder', paid=None, value=None, sold_for=None, num=None, photo=None, updated_at='2026-11-20T00:00:00Z', lang='EN', cond='Raw')
    return [dict(base, id='o1', card='t:527035', name='Nami (SP)'), dict(base, id='o2', card='t:527036', name='Yamato (SP)'),
            dict(base, id='o3', card='t:527041', name='Kaido (044) (SP)'), dict(base, id='o4', card='t:415183', name='Eustass Kid', cond='PSA 10')]
def binders():
    return [dict(color='oxblood', grid='3x3', sort='number', show_prices=True, created_at='2026-12-01', id='b1', name='Chase cards', position=0,
                 slots=['o:o1', 'o:o2', 'o:o3', 'o:o4'], source={'kind': 'pick', 'pages': {'0': 'Leaders'}})]
HISTORY = [{'at': today.isoformat() + 'T02:00:00Z', 'delta': -300, 'why': 'Swapped for Cover: Navy Canvas', 'unit': 'pts'},
           {'at': today.isoformat() + 'T01:30:00Z', 'delta': 3, 'why': 'Daily quest: Look up 3 cards', 'unit': 'bounty'},
           {'at': today.isoformat() + 'T01:00:00Z', 'delta': 10, 'why': 'Daily check-in', 'unit': 'pts'}]

async def run(case, v, vw):
    calls, saved, res, got = [], [], [], []
    ok = lambda name, cond, extra='': res.append((name, True if cond else (extra or 'failed')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': vw, 'height': 900 if vw > 800 else 2400}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-10-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        async def sb(route):
            u = route.request.url; m = route.request.method
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': True})
            if '/rpc/my_points' in u: return await route.fulfill(json=points(v, got))
            if '/rpc/points_history' in u: return await route.fulfill(json=HISTORY)
            if '/rpc/claim_' in u or '/rpc/redeem' in u:
                calls.append(u.split('/rpc/')[1] + ' ' + (route.request.post_data or ''))
                if '/rpc/redeem_many' in u: got.extend(json.loads(route.request.post_data or '{}').get('ids', []))    # the looks are owned from now on
                return await route.fulfill(json={**points(v, got), 'claimed': True, 'redemption': 'r1', 'price': 680, 'unlocked': 2, 'crate_item': 'bh_bronze', 'crate_label': 'Hardware: Antique Bronze'})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}])
            if '/rest/v1/owned' in u and m == 'GET': return await route.fulfill(json=owned_rows())
            if '/rest/v1/binders' in u:
                if m == 'GET': return await route.fulfill(json=binders())
                saved.append(route.request.post_data or ''); return await route.fulfill(status=201, json=[])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            f = REPO + route.request.url.split('/master/', 1)[1].split('?')[0]
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        text = lambda: pg.evaluate('document.body.innerText')
        async def go(path, wait=5000):
            await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)
            if await pg.get_by_text('Skip', exact=True).count(): await pg.get_by_text('Skip', exact=True).first.click(); await pg.wait_for_timeout(600)
            return await text()
        async def tap(s, wait=1200, exact=False):
            await pg.get_by_text(s, exact=exact).first.click(); await pg.wait_for_timeout(wait)
        last = lambda: calls[-1] if calls else ''

        # ---- the shop ----
        t = await go('/shop', 7000); await pg.screenshot(path=f'{OUT}/{case}-shop.png', full_page=True)
        if v:
            ok('shop: featured looks open first', 'Featured this week' in t and 'Use them now' in t and 'Poster looks' not in t, t[:300])
            t = await go('/shop?shelf=binder', 6000)
            ok('shop: binder looks, bundles', all(s in t for s in ['Binder looks', 'Cover: Navy Canvas', 'Sleeves: Holo Edge', 'Bundles', 'Grand Line Navy set', '680', '850', 'COMMON', 'SUPER RARE']), t[:300])
            ok('shop: an owned look says Yours', 'Stitching: Contrast Gold' in t and 'Yours' in t)
            ok('shop: gilded set charges only what is left', '1,200' in t and '3 of 4 left' in t, t[t.find('Gilded'):t.find('Gilded') + 200])
            await tap('Cover: Navy Canvas'); t2 = await text(); await pg.screenshot(path=f'{OUT}/{case}-tryon.png')
            ok('shop: try it on a binder', 'Try it on: “Chase cards” with Navy Canvas' in t2 and 'Unlock for 300 points' in t2, t2[-400:])
            await tap('Unlock for 300 points')
            ok('shop: unlock sends redeem', last().startswith('redeem ') and 'bm_canvas' in last(), last())
            t = await go('/shop?shelf=binder', 6000); await tap('Grand Line Navy set'); t2 = await text()
            ok('shop: bundle sheet', 'Unlock the set for 680 points' in t2 and 'you save 170' in t2, t2[-400:])
            await tap('Unlock the set for 680 points')
            ok('shop: bundle sends redeem_bundle', last().startswith('redeem_bundle') and 'bundle_navy' in last(), last())
        else:
            ok('shop: hidden before the database update', all(s not in t for s in ['Featured this week', 'Binder looks', 'Bundles', 'COMMON']), t[:300])
            ok('shop: the rest is still there', 'Use them now' in t); t = await go('/shop?shelf=poster', 5000); ok('shop: poster shelf', 'Poster looks' in t)

        # ---- Rewards ----
        t = await go('/rewards', 7000); await pg.screenshot(path=f'{OUT}/{case}-today.png', full_page=True)
        ok('rewards: 7-day ladder', 'Day 7' in t and 'Day 1' in t, t[:400])
        if v:
            ok('rewards: daily quests with progress', all(s in t for s in ['Daily quests', '1 of 3 done', 'Add 2 cards to your collection', '1 / 2', 'Claim ฿3M', 'New quests at midnight']), t[:800])
            ok('rewards: crate waiting with its contents', 'A crate is waiting' in t and 'Inside: Hardware: Antique Bronze. Fixed, not random.' in t, t[:800])
            await tap('Claim ฿3M'); ok('rewards: claim sends claim_daily', last().startswith('claim_daily') and 'd_search' in last(), last())
            await tap('Open', exact=True); ok('rewards: open sends claim_crate', last().startswith('claim_crate'), last())
            t = await go('/rewards?tab=bounties', 5000)
            ok('rewards: binder milestones', all(s in t for s in ['Binder milestones', '1 of 3 done', 'Give a binder its own look', 'Claim ฿25M']), t[-900:])
            await tap('Claim ฿25M'); ok('rewards: claim sends claim_binder_ms', last().startswith('claim_binder_ms') and 'bm_style' in last(), last())
            t = await go('/rewards?tab=points', 4000); ok('rewards: full history button', 'Full history' in t)
            t = await go('/history', 5000); await pg.screenshot(path=f'{OUT}/{case}-history.png')
            ok('history: every movement with its reason', all(s in t for s in ['Points history', 'Swapped for Cover: Navy Canvas', '−300 pts', 'Daily quest: Look up 3 cards', '+฿3M', '+10 pts']), t[:600])
        else:
            ok('rewards: hidden before the database update', all(s not in t for s in ['Daily quests', 'crate']), t[:600])

        # ---- the binder studio ----
        t = await go('/binder/b1?edit=1', 7000); await pg.screenshot(path=f'{OUT}/{case}-studio-basics.png')
        ok('studio: opens on Basics with a preview', all(s in t for s in ['Customise binder', 'Basics', 'Cover', 'Pages & sleeves', 'Closed cover', 'Open page', 'Line under the name', 'Pockets per page']), t[-900:])
        await tap('Cover', exact=True); t = await text()
        ok('studio: cover tab', all(s in t for s in ['Cover material', 'Oxblood', 'Metal and foil', 'Stitching', 'Cover window', 'First card', 'No window']), t[-900:])
        if v:
            ok('studio: shop looks with prices', all(s in t for s in ['Wanted Parchment', '600', 'Brushed Gold', 'Contrast Gold', 'Cover crest']), t[-900:])
            n = len(saved)
            await tap('Contrast Gold'); await tap('Wanted Parchment'); await tap('Brushed Gold'); t = await text()
            await pg.screenshot(path=f'{OUT}/{case}-studio-tryon.png')
            ok('studio: unlock bar for the two locked looks', 'Unlock 2 items for 900 pts & apply' in t and 'Back to free' in t and 'Trying on: Wanted Parchment, Brushed Gold' in t, t[-500:])
            body = ' '.join(saved[n:])
            ok('studio: only owned looks are saved while trying on', '"stitch":"gold"' in body.replace(' ', '') and 'parchment' not in body, body[-300:])
            await tap('Unlock 2 items for 900 pts & apply')
            ok('studio: unlock sends redeem_many', last().startswith('redeem_many') and 'bm_parchment' in last() and 'bh_gold' in last(), last())
            ok('studio: then the full look is saved', 'parchment' in ' '.join(saved[n:]), (saved[-1:] or [''])[0][-300:])
            await tap('Pages & sleeves'); t = await text(); await pg.screenshot(path=f'{OUT}/{case}-studio-pages.png')
            ok('studio: pages tab', all(s in t for s in ['Page backing', 'Matte Black', 'Archival Cream', 'Sleeves', 'Holo Edge', 'Page names', 'Page 1']), t[-900:])
            await tap('Archival Cream'); t = await text()
            ok('studio: one locked look, then back to free', 'Unlock 1 item for 400 pts & apply' in t, t[-400:])
            await tap('Back to free'); t = await text(); ok('studio: bar gone', 'Unlock 1 item' not in t)
        else:
            ok('studio: only free looks before the database update', 'Wanted Parchment' not in t and 'Brushed Gold' not in t and 'Carbon' in t, t[-600:])
            await tap('Saddle'); ok('studio: a free cover saves straight away', any('"color":"saddle"' in s.replace(' ', '') for s in saved), (saved[-1:] or [''])[0][-200:])
        ok('no page errors', not errs, errs[:2])
        await b.close()
    bad = 0
    for n, r in res:
        print('PASS' if r is True else 'FAIL', case, '·', n, '' if r is True else str(r)[:400]); bad += r is not True
    return bad

async def main():
    bad = await run('phone', 1, 390) + await run('computer', 1, 1440) + await run('before', 0, 390)
    print('ALL OK' if not bad else f'{bad} FAILED'); sys.exit(1 if bad else 0)
asyncio.run(main())
