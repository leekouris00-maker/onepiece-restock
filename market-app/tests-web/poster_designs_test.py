# The whole-poster designs (3 Jan 2027): the ladder of your own poster at every rank, Customise (design, card edge, Haki,
# Devil Fruit, and Extras only for people who own something from before), the shop's poster and binder shelves, what's leaving,
# and the shared picture. Signed-in account, database and pictures are stand-ins.
#   python3 tests-web/spa.py web-dist &    python3 tests-web/poster_designs_test.py [OUTDIR]
import asyncio, io, json, os, sys
from playwright.async_api import async_playwright
from PIL import Image
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID, KEY, BASE = '11111111-1111-1111-1111-111111111111', 't:485262', 'http://localhost:' + os.environ.get('PORT', '8765')
b_ = io.BytesIO(); Image.new('RGB', (420, 587), (40, 90, 150)).save(b_, 'PNG'); CARD = b_.getvalue()
fails = []
def ok(c, name): print('ok  ' if c else 'FAIL', name, flush=True); c or fails.append(name)
def points(b, unlocks=(), style=None, frame=None, pts=3120, looks=2):
    return {'pts': pts, 'bounty': b, 'earned_bounty': b, 'today': '2027-01-03', 'streak': 9, 'freeze_left': True, 'checked_in': True, 'days': ['2027-01-03'], 'ms': {}, 'log': [], 'swaps': [], 'week': '2026-12-28', 'quests': [], 'sets': [], 'remind': True,
            'rate': {'pct': 150, 'live': True, 'free': 25, 'pro': 150}, 'ppa': 750, 'looks': looks, 'unlocks': list(unlocks), 'poster': {'item': None, 'frame': frame, 'style': style or {}}, 'month': {'earned': 41, 'missed': 0}, 'rules': True, 'rank_v': 1, 'act': b, 'scanned': 12,
            'ranks': ['supernova'], 'econ_v': 1, 'bind_v': 1, 'spent': 0}
S = {'p': points(1420), 'member': True, 'calls': []}

async def page(br, w, h, **kw):
    cx = await br.new_context(viewport={'width': w, 'height': h}, **kw)
    sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
    await cx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token',{json.dumps(json.dumps(sess))});if(!localStorage.getItem('pref:posterName'))localStorage.setItem('pref:posterName',JSON.stringify('Lee'));navigator.canShare=undefined;")
    owned = [dict(id='o1', card=KEY, name='Roronoa Zoro', num='OP01-001', qty=1, kind='Card', cond='Raw', lang='EN', grp='Binder', status='owned', added='2026-11-20', notes='', updated_at='2026-11-20T00:00:00Z')]
    async def route(r):
        u = r.request.url
        if 'localhost' in u: return await r.continue_()
        if 'supabase.co' in u:
            if '/rest/v1/app_settings' in u: return await r.fulfill(json=[{'key': 'pro_live', 'value': True}, {'key': 'points_per_aud', 'value': 750}])
            if '/rest/v1/owned' in u: return await r.fulfill(json=owned)
            if '/rpc/my_plan' in u: return await r.fulfill(json={'live': True, 'owner': False, 'member': S['member'], 'source': 'stripe' if S['member'] else None})
            if '/rpc/my_points' in u: return await r.fulfill(json=S['p'])
            if '/rpc/set_poster_look' in u:
                q = r.request.post_data_json; S['calls'].append((q['slot'], q['look'])); S['p']['poster']['style'][q['slot']] = q['look']; return await r.fulfill(json=S['p']['poster'])
            if '/rpc/set_poster' in u:
                q = r.request.post_data_json; S['calls'].append(('frame', q['frame'])); S['p']['poster'].update(item=q['item'], frame=q['frame']); return await r.fulfill(json=S['p']['poster'])
            if '/auth/v1/user' in u: return await r.fulfill(json=sess['user'])
            return await r.fulfill(json=None if '/rpc/' in u else [])
        if 'raw.githubusercontent.com' in u:
            f = REPO + u.split('/master/', 1)[1].split('?')[0]
            return await r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else await r.fulfill(status=404, body='')
        if 'img.onemate.au' in u or 'wsrv.nl' in u: return await r.fulfill(body=CARD, content_type='image/png', headers={'access-control-allow-origin': '*'})
        await r.abort()
    await cx.route('**/*', route); pg = await cx.new_page(); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e))); return pg
async def go(pg, path, wait=3800): await pg.goto(BASE + path); await pg.wait_for_timeout(wait)
# the colour at a spot on the big poster (shares of its width and height)
async def at(pg, x, y): return await pg.evaluate("([x,y])=>{const c=document.querySelector('canvas'),g=c.getContext('2d');return [...g.getImageData(c.width*x|0,c.height*y|0,1,1).data].slice(0,3)}", [x, y])
async def wide(pg): return await pg.evaluate('document.documentElement.scrollWidth - innerWidth')

async def phone(br):
    pg = await page(br, 390, 844)
    await go(pg, '/poster')
    c = await at(pg, .5, .9); ok(max(c) - min(c) < 45 and sum(c) > 180, f'Worst Generation is brushed steel {c}')
    ladder = pg.get_by_test_id('rank-ladder'); ok(await ladder.get_by_role('button').count() == 6, 'the ladder has your poster at all six ranks')
    ok(await ladder.get_by_text('฿580M to go', exact=True).count() == 1, 'and says how far the next one is')
    await ladder.get_by_role('button', name='Your poster as Warlord').click(); await pg.wait_for_timeout(1600)
    sheet = pg.get_by_test_id('sheet'); ok(await sheet.get_by_label('Your poster as Warlord').count() == 1 and await sheet.locator('canvas').count() >= 1, 'a rank opens your own poster as it will be')
    await pg.screenshot(path=f'{OUT}/designs-rank.png'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(600)
    await pg.get_by_role('button', name='Customise').click(); await pg.wait_for_timeout(600)
    tabs = [t for t in ('Design', 'Card edge', 'Haki', 'Devil Fruit', 'Extras') if await pg.get_by_role('button', name=t, exact=True).count()]
    ok(tabs == ['Design', 'Card edge', 'Haki', 'Devil Fruit'], f'four things to change, no Extras for someone with none {tabs}')
    await pg.get_by_role('button', name='Bolted Iron. Tap to use').click(); await pg.wait_for_timeout(1800)
    ok(S['calls'] == [('frame', 'stone')], f"a reached design goes on {S['calls']}")
    await pg.get_by_role('button', name='Crown & Jewels. Pirate King', exact=True).first.click(); await pg.wait_for_timeout(1500); ok(await pg.get_by_test_id('sheet').get_by_text('Pirate King').count() >= 1, 'a rank not reached opens that rank, not the shop')
    ok(await wide(pg) <= 0, 'nothing runs off a phone'); ok(not pg.errs, f'no errors {pg.errs[:2]}')

async def owner_of_old(br):
    S.update(p=points(2350, ['paper_black', 'frame_sail', 'pin_wax', 'stamp_doa', 'bonus_grand'], {'paper': 'black', 'pin': 'wax'}), calls=[])
    pg = await page(br, 390, 844); await go(pg, '/poster')
    c = await at(pg, .5, .93); ok(max(c) < 60, f'Black Notice wins over the rank’s own design {c}')
    await pg.get_by_role('button', name='Customise').click(); await pg.wait_for_timeout(600)
    ok(await pg.get_by_role('button', name='Black Notice. On your poster').count() == 1, 'it shows as the one you wear')
    await pg.get_by_role('button', name='Sailcloth. Tap to use').click(); await pg.wait_for_timeout(2000)
    ok(S['calls'] == [('paper', 'parchment'), ('frame', 'sail')], f"another design clears it first {S['calls']}")
    await pg.get_by_role('button', name='Extras', exact=True).click(); await pg.wait_for_timeout(500)
    ok(await pg.get_by_role('button', name='Wax Seal. On your poster').count() == 1 and await pg.get_by_role('button', name='Dead or Alive').count() == 1 and await pg.get_by_role('button', name='Dagger').count() == 0, 'Extras: what they own, nothing else')
    S['calls'] = []; await pg.get_by_role('button', name='Wax Seal').click(); await pg.wait_for_timeout(900); ok(S['calls'] == [('pin', 'tack')], 'tapping it again takes it off')
    async with pg.expect_download() as dl: await pg.get_by_role('button', name='Share poster').click()
    f = f'{OUT}/designs-share.png'; await (await dl.value).save_as(f); im = Image.open(f); ok(im.size == (1080, 1560), 'the shared picture is the full poster'); ok(not pg.errs, f'no errors {pg.errs[:2]}')

async def shop(br):
    S.update(p=points(1420, ['frame_sail', 'frame_navy'], pts=700), member=False)
    pg = await page(br, 390, 844); await go(pg, '/shop?shelf=poster')
    ok(await pg.get_by_test_id('balance-line').count() == 1, 'the balance is one line, so the posters come first')
    ok(await pg.get_by_text('2 of 3', exact=True).count() == 1 and await pg.get_by_text('Free with all 3 · 2 so far').count() == 1, 'East Blue counts three, not the ones leaving')
    names = [n for n in ('Sailcloth', 'Navy Bond', 'Driftwood', 'Treasure Map', 'Scorched', 'Sea King', 'Storm Front', 'Black Notice') if await pg.get_by_role('button', name=n).count()]; ok(len(names) == 8, f'eight designs {names}')
    last = pg.get_by_test_id('last-chance'); gone = await pg.evaluate("new Date() >= new Date('2027-02-03T00:00:00')"); ok(await last.count() == 0 if gone else await last.get_by_role('button').count() == 7, 'seven small looks are leaving, with the date')
    await pg.get_by_role('button', name='Driftwood').click(); await pg.wait_for_timeout(1800); ok(await pg.get_by_role('button', name='Unlock for 600 points').count() == 1, 'a design can be tried on and unlocked'); await pg.screenshot(path=f'{OUT}/designs-try.png')
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500); await pg.get_by_role('button', name='Black Notice').click(); await pg.wait_for_timeout(1500); ok(await pg.get_by_role('button', name='See Pro').count() == 1, 'a Pro one says so')
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500); await pg.get_by_role('button', name='Binder', exact=True).click(); await pg.wait_for_timeout(1500)
    ok(await pg.get_by_role('button', name='Navy Canvas').count() == 1 and await pg.get_by_role('button', name='Crest: Skull').count() == 1, 'the binder shelf has covers and parts'); ok(await wide(pg) <= 0, 'nothing runs off a phone'); ok(not pg.errs, f'no errors {pg.errs[:2]}')
    for w in (360, 1280):
        pg = await page(br, w, 900); await go(pg, '/shop?shelf=poster'); ok(await wide(pg) <= 0, f'shop fits {w}'); await pg.screenshot(path=f'{OUT}/designs-shop-{w}.png'); await go(pg, '/poster'); ok(await wide(pg) <= 0, f'poster fits {w}')

async def before_sql(br):      # a database without the looks: the shop still opens
    S.update(p=points(185, looks=0), member=True); pg = await page(br, 390, 844, reduced_motion='reduce'); await go(pg, '/poster'); c = await at(pg, .5, .93); ok(c[0] > c[2] + 20, f'Rookie is paper {c}'); await go(pg, '/shop?shelf=poster'); ok(not pg.errs, f'no errors without the looks update {pg.errs[:2]}')

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for f in (phone, owner_of_old, shop, before_sql):
            try: await f(br)
            except Exception as e: ok(False, f'{f.__name__}: {str(e)[:300]}')
        await br.close()
    print('ALL OK' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)
asyncio.run(main())
