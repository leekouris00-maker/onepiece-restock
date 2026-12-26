# Browser check of the bounty ranks' medals and the poster around them (27 Dec 2026): the poster at every rank and with
# every kind of look, the ladder, a rank's sheet, Customise, the rank-up moment (once, never on first sight) and Rewards.
# Supabase and pictures are stubbed. Usage: python tests-web/spa.py web-dist &  then  python tests-web/ranks_test.py OUTDIR [CARD.png]
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
CARD = sys.argv[2] if len(sys.argv) > 2 else None
UID, KEY = '11111111-1111-1111-1111-111111111111', 't:485262'
ALL = ['frame_sail', 'frame_navy', 'holo', 'pin_wax', 'pin_dagger', 'stamp_doa', 'stamp_most', 'stamp_seal', 'paper_salt', 'paper_scorch', 'paper_black', 'bonus_east', 'bonus_grand', 'bonus_new',
       'frame_map', 'frame_storm', 'border_gold', 'border_prism', 'frame_seaking', 'fx_embers', 'fx_flame', 'fx_ice', 'fx_thunder', 'fx_dark', 'haki_observe', 'haki_armament', 'haki_conqueror', 'bonus_haki', 'bonus_fruit']
fails = []
def ok(name, cond):
    print('ok  ' if cond else 'FAIL', name)
    if not cond: fails.append(name)
def points(b, act=None, style=None, ranks=('supernova',)):
    return {'pts': 3120, 'bounty': b, 'earned_bounty': act if act is not None else b, 'today': '2026-12-27', 'streak': 9, 'freeze_left': True, 'checked_in': True, 'days': ['2026-12-27'], 'ms': {}, 'log': [],
            'swaps': [], 'week': '2026-12-21', 'quests': [], 'sets': [], 'remind': True, 'rate': {'pct': 150, 'live': True, 'free': 25, 'pro': 150}, 'ppa': 750, 'looks': 2, 'unlocks': ALL,
            'poster': {'item': None, 'frame': None, 'style': style or {}}, 'month': {'earned': 41, 'missed': 0}, 'rules': True, 'rank_v': 1, 'act': act if act is not None else b, 'scanned': 12, 'ranks': list(ranks), 'econ_v': 1, 'spent': 0}

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        state = {'p': points(2350)}
        errs = []
        async def page(w=390, h=1000, **kw):
            ctx = await b.new_context(viewport={'width': w, 'height': h}, **kw)
            sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
            await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});" + ("if(!localStorage.getItem('pref:posterName'))localStorage.setItem('pref:posterName', JSON.stringify('Lee'));" ))
            owned = [dict(id='o1', card=KEY, name='Card', qty=1, kind='Card', cond='Raw', lang='EN', grp='Binder', status='owned', added='2026-11-20', notes='', updated_at='2026-11-20T00:00:00Z')]
            async def h_(route):
                u = route.request.url
                if 'localhost' in u: return await route.continue_()
                if 'supabase.co' in u:
                    if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}, {'key': 'points_per_aud', 'value': 750}])
                    if '/rest/v1/owned' in u: return await route.fulfill(json=owned)
                    if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': True, 'source': 'stripe'})
                    if '/rpc/my_points' in u: return await route.fulfill(json=state['p'])
                    if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
                    return await route.fulfill(json=None if '/rpc/' in u else [])
                if 'raw.githubusercontent.com' in u:
                    f = REPO + u.split('/master/', 1)[1].split('?')[0]
                    return await route.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else await route.fulfill(status=404, body='')
                if CARD and ('img.onemate.au' in u or 'wsrv.nl' in u): return await route.fulfill(path=CARD, content_type='image/png', headers={'access-control-allow-origin': '*'})
                await route.abort()
            await ctx.route('**/*', h_)
            pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
            return ctx, pg
        async def go(pg, path, wait=4500): await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)
        async def canvas(pg, name):
            await pg.locator('canvas').first.screenshot(path=f'{OUT}/{name}.png')
        # the poster at each rank
        ctx, pg = await page(reduced_motion='reduce')
        for name, v in [('rookie', 185), ('supernova', 640), ('worstgen', 1420), ('warlord', 2350), ('emperor', 6120), ('king', 12480)]:
            state['p'] = points(v); await pg.evaluate("Object.keys(localStorage).filter(k=>k.includes('rankSeen')).forEach(k=>localStorage.removeItem(k))") if pg.url != 'about:blank' else None
            await go(pg, '/poster'); await canvas(pg, f'rank-{name}')
            ok(f'{name}: no congratulations on first sight', await pg.get_by_text('New rank', exact=True).count() == 0)
            ok(f'{name}: you’re here', await pg.get_by_text('You’re here', exact=True).count() == 1)
        # looks on top of it
        for name, v, style, nm in [('black-gilt-wax', 2350, dict(paper='black', ink='gilt', pin='wax', stamp='doa'), 'Bartholomew Longbeard'), ('scorch-most-conq', 6120, dict(paper='scorch', stamp='most', haki='conqueror', border='gold'), 'Lee'),
                                   ('salt-seal-flame', 12480, dict(paper='salt', stamp='seal', fx='flame', pin='dagger'), 'Lee'), ('dark-all', 1420, dict(paper='black', fx='dark', haki='all', pin='compass'), 'Mary Read'), ('ice-arm', 640, dict(fx='ice', haki='armament', border='holo', pin='fruit'), 'Lee')]:
            state['p'] = points(v, style=style); await pg.evaluate(f"localStorage.setItem('pref:posterName', JSON.stringify({json.dumps(nm)}))")
            await go(pg, '/poster'); await canvas(pg, f'look-{name}')
        await ctx.close()
        # the page, the sheet, Customise
        ctx, pg = await page(device_scale_factor=2); state['p'] = points(2350, 1610)
        await go(pg, '/poster'); await pg.screenshot(path=f'{OUT}/page.png')
        await pg.get_by_text('You’re here', exact=True).scroll_into_view_if_needed(); await pg.wait_for_timeout(500); await pg.screenshot(path=f'{OUT}/ladder.png')
        await pg.get_by_label('Emperor, ', exact=False).first.click(); await pg.wait_for_timeout(1200); await pg.screenshot(path=f'{OUT}/sheet.png')
        ok('sheet: how far to Emperor', await pg.get_by_text('฿2.65B to go', exact=True).count() == 1)
        await pg.get_by_role('button', name='Worst Generation', exact=True).last.click(); await pg.wait_for_timeout(700)
        ok('sheet: points ready for Worst Generation', await pg.get_by_text('Claim 250 points', exact=True).count() == 1)
        await pg.screenshot(path=f'{OUT}/sheet-claim.png')
        await pg.get_by_text('Claim 250 points', exact=True).click(); await pg.wait_for_timeout(2500)
        ok('claim leads to Rewards › Bounties', 'rewards' in pg.url and 'bounties' in pg.url)
        await pg.screenshot(path=f'{OUT}/rewards.png')
        await pg.get_by_text('Rank-up rewards', exact=True).scroll_into_view_if_needed(); await pg.wait_for_timeout(500); await pg.screenshot(path=f'{OUT}/rewards-ranks.png')
        await go(pg, '/poster'); ok('looks are folded away', await pg.get_by_text('Points shop ›').count() == 0)
        await pg.get_by_text('Customise', exact=True).first.click(); await pg.wait_for_timeout(1500); ok('Customise opens them', await pg.get_by_text('Points shop ›').count() == 1)
        await pg.screenshot(path=f'{OUT}/customise.png')
        # rank up: seen as Warlord above, now Emperor
        state['p'] = points(5010, 1610); await go(pg, '/rewards'); await pg.screenshot(path=f'{OUT}/rankup.png')
        ok('rank up shows', await pg.get_by_text('New rank', exact=True).count() == 1)
        await pg.get_by_text('See my poster', exact=True).click(); await pg.wait_for_timeout(3000); ok('goes to the poster', '/poster' in pg.url)
        ok('and only once', await pg.get_by_text('New rank', exact=True).count() == 0)
        await go(pg, '/rewards'); ok('not again after a reload', await pg.get_by_text('New rank', exact=True).count() == 0)
        await ctx.close()
        for w, h in ((360, 740), (1280, 900)):
            ctx, pg = await page(w, h); state['p'] = points(2350, 1610); await go(pg, '/poster')
            await pg.screenshot(path=f'{OUT}/page-{w}.png'); ok(f'{w}px: nothing wider than the screen', await pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            await ctx.close()
        ok('no page errors', not errs); print(errs[:3])
        await b.close()
    print('ALL OK' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)
asyncio.run(main())
