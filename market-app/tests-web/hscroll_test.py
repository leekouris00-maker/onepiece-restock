# Mouse/keyboard check of sideways rows (13 Dec 2026), built on looks_test.py's stubs. Was: browser check of the 12 Dec 2026 poster looks: the tiered points shop (thumbnails, tier bonus, Pro lock, Try it on)
# and the poster's Customise panel (every slot, locked looks, looks applied to the canvas).
# Supabase and raw GitHub files are stubbed. Usage: python tests-web/spa.py web-dist &  then  python tests-web/points_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
KEY, GROUP = 't:485262', '17675'

def points(member):
    rate = {'pct': 150 if member else 25, 'live': True, 'free': 25, 'pro': 150}
    return {'pts': 3120, 'bounty': 1240, 'earned_bounty': 990, 'today': '2026-12-12', 'streak': 9, 'freeze_left': True, 'checked_in': False,
            'days': ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'],
            'ms': {'card1': '2026-12-01'}, 'log': [{'at': '2026-12-12T00:00:00Z', 'delta': 2275, 'why': 'Points rate change: your balance ×7.5 (750 points = A$1 now)'}],
            'swaps': [], 'week': '2026-12-07', 'quests': [{'id': 'movers', 'label': 'Check the top movers', 'done': True, 'claimed': False},
            {'id': 'scan', 'label': 'Scan a card', 'done': False, 'claimed': False}, {'id': 'meta', 'label': 'Read the ban list', 'done': False, 'claimed': False}],
            'sets': [], 'remind': True, 'rate': rate, 'ppa': 750, 'looks': 2,
            'unlocks': (['frame_sail','frame_navy','holo','pin_wax','stamp_doa','paper_salt','bonus_east','frame_map','border_gold','frame_seaking','paper_black'] if member else ['frame_sail','pin_wax']),
            'poster': ({'item': None, 'frame': 'seaking', 'style': {'paper': 'black', 'pin': 'compass', 'border': 'gold', 'stamp': 'doa'}} if member else None),
            'month': {'earned': 41, 'missed': 0 if member else 205}, 'rules': False, 'rules_from': '2027-01-11'}

async def run(case, member, steps, W=782):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': W, 'height': 1100}, device_scale_factor=1)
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
            # 1 Jan 2027: the looks now sit behind the poster's Customise button (this check had crashed since then)
            # the welcome tour opens when the collection hasn't arrived 1.5 s in (a slow machine): out of the way first
            skip = pg.get_by_role('dialog').get_by_text('Skip', exact=True)
            if await skip.count(): await skip.first.click(); await pg.wait_for_timeout(600)
            if not await pg.evaluate("[...document.querySelectorAll('[role=button]')].some(e => e.innerText.trim() === 'Paper')"):
                await pg.get_by_role('button', name='Customise').first.click(); await pg.wait_for_timeout(1200)
            if fn: await fn(pg)
            await pg.screenshot(path=f'{OUT}/{case}-{name}.png')
            t = await pg.evaluate('document.body.innerText')
            print(case, name, '| errors:', errs[:2] if errs else 'none'); check(f'{case} {name}: no page errors', not errs)
            open(f'{OUT}/{case}-{name}.txt', 'w').write(t)
        await b.close()


ROW = "(() => { const ch=[...document.querySelectorAll('[role=button]')].find(e=>e.innerText.trim()==='Paper'); let n=ch; while(n && !(n.scrollWidth>n.clientWidth+1 && getComputedStyle(n).overflowX!=='visible')) n=n.parentElement; return n; })()"
def vis(label):
    return f"(() => {{ const ch=[...document.querySelectorAll('[role=button]')].find(e=>e.innerText.trim()==={label!r}); const r=ch.getBoundingClientRect(); const row={ROW}; const rr=row?row.getBoundingClientRect():{{left:0,right:innerWidth}}; return r.left>=rr.left-1 && r.right<=rr.right+1; }})()"
# 1 Jan 2027: this used to only print what it saw. It now says PASS or FAIL for each thing and ends with exit 1 on a FAIL.
res = []
def check(name, cond):
    res.append(bool(cond)); print('PASS' if cond else 'FAIL', name)
async def report(pg, what):
    sl = await pg.evaluate(f"(() => {{ const r={ROW}; return r ? [r.scrollLeft, r.scrollWidth, r.clientWidth] : null }})()")
    seen = [await pg.evaluate(vis('Lettering')), await pg.evaluate(vis('Effect'))]
    print(what, 'row scroll', sl, '| Lettering visible', seen[0], '| Effect visible', seen[1])
    return (sl or [0, 0, 0])[0], seen[0] and seen[1]
async def main():
    async def arrows(pg):
        at, seen = await report(pg, 'start'); check('the row starts at its left end with its last looks out of sight', at == 0 and not seen)
        await pg.get_by_label('Scroll right').first.click(); await pg.wait_for_timeout(900); at, seen = await report(pg, 'after › button'); check('the › button brings the last looks into view', at > 0 and seen)
        await pg.get_by_label('Scroll left').first.click(); await pg.wait_for_timeout(900); at, seen = await report(pg, 'after ‹ button'); check('the ‹ button goes back to the start', at == 0)
    async def wheel(pg):
        box = await pg.get_by_text('Frame', exact=True).first.bounding_box()
        await pg.mouse.move(box['x'] + 10, box['y'] + 10); await pg.mouse.wheel(0, 400); await pg.wait_for_timeout(500)
        at, seen = await report(pg, 'after wheel down'); y = await pg.evaluate('scrollY'); print('page scrollY', y)
        check('the mouse wheel over the row moves the row, not the page', at > 0 and seen and y == 0)
    async def drag(pg):
        box = await pg.get_by_text('Stamp', exact=True).first.bounding_box()
        await pg.mouse.move(box['x'] + 10, box['y'] + 10); await pg.mouse.down(); await pg.mouse.move(box['x'] - 150, box['y'] + 10, steps=8); await pg.mouse.up()
        await pg.wait_for_timeout(400); at, seen = await report(pg, 'after drag')
        still = 'Each rank has its own frame' in await pg.evaluate('document.body.innerText')
        print('still on Frame after drag (drag is not a tap):', still); check('dragging the row moves it and is not taken as a tap', at > 0 and still)
    async def keys(pg):
        await pg.evaluate("[...document.querySelectorAll('[role=button]')].find(e=>e.innerText.trim()==='Frame').focus()")
        for _ in range(6): await pg.keyboard.press('ArrowRight'); await pg.wait_for_timeout(250)
        await pg.wait_for_timeout(600)
        print('focused:', await pg.evaluate('document.activeElement.innerText')); at, seen = await report(pg, 'after → x6')
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(800)
        opened = 'Each rank has its own frame' not in await pg.evaluate('document.body.innerText')
        print('Enter opened that slot (not Frame any more):', opened); check('arrow keys walk along the row and Enter opens the look', at > 0 and opened)
    async def click_last(pg):
        await pg.get_by_label('Scroll right').first.click(); await pg.wait_for_timeout(900)
        await pg.get_by_text('Lettering', exact=True).first.click(); await pg.wait_for_timeout(1000)
        gilded = 'Gilded Lettering' in await pg.evaluate('document.body.innerText')
        print('after clicking Lettering, panel shows Gilded:', gilded); check('a look at the far end can be clicked once scrolled to', gilded)
    async def wide(pg):
        allv = [await pg.evaluate(vis(x)) for x in ['Frame','Lettering','Effect','Haki']]
        print('wide: all visible', allv); check('wide window: every look fits without scrolling', all(allv))
    await run('mid', True, [('arrows', '/poster', 6000, arrows), ('wheel', '/poster', 5000, wheel), ('drag', '/poster', 5000, drag), ('keys', '/poster', 5000, keys), ('click', '/poster', 5000, click_last)])
    await run('wide', True, [('poster', '/poster', 6000, wide)], W=1300)
asyncio.run(main())
print(f'{sum(res)}/{len(res)} passed'); sys.exit(0 if res and all(res) else 1)
