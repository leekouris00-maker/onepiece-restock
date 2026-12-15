# Browser check (15 Dec 2026): Market signals only show a Pro lock where the card has the data behind it.
#   full  = a card with sales, supply, AU + Japan + US landed cost, PSA 10 price and meta use
#   thin  = the same card with only the 52-week range, a US import cost and a driver tag (most cards today)
# Free accounts: locks on "full", none on "thin". Pro members: numbers on both, no locks. Pro page: reason line + perk.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/signals_lock_test.py OUTDIR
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

async def run(case, member, data):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 2600}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        settings = [{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}]
        tracked = []
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': member, 'source': 'stripe' if member else None})
            if '/rpc/track' in u: tracked.append(json.loads(route.request.post_data or '{}').get('what')); return await route.fulfill(json=None)
            if '/rpc/request_signals' in u: return await route.fulfill(json={'ok': True, 'left': 4})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            if path == f'card_signals/{GROUP}.json':
                d = json.load(open(REPO + path)); e = d['items'][KEY]
                us = (e.get('land') or {}).get('us') or 120.0
                for k in ('liq', 'supply', 'grade', 'meta', 'sold'): e.pop(k, None)
                e['land'] = {'us': us}
                if data == 'full':
                    e.update(liq={'n7': 4, 'n30': 16, 'n90': 40, 'grade': 'high', 'score': 71, 'through': 0.64}, grade={'psa10': 190, 'psa9': 95, 'gem': 0.85, 'gem_est': True},
                             supply={'n': 9, 'base7': 14, 'chg7': -35.7, 'drying': True, 'floor': 92.0, 'au_floor': 128.0, 'au_n': 3, 'spread': -12.0},
                             meta={'pct': 22.5, 'avg': 3.4, 'leaders': [['Buggy', 0.167, 0.021]], 'nlead': 1, 'single': True, 'watch': True},
                             land={'us': us, 'au': 128.0, 'jp': 98.0})
                return await route.fulfill(json=d)
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(f'http://localhost:8765/card/{KEY}'); await pg.wait_for_timeout(6000)
        await pg.screenshot(path=f'{OUT}/sig-{case}.png', full_page=True)
        t = await pg.evaluate('document.body.innerText')
        open(f'{OUT}/sig-{case}.txt', 'w').write(t)
        print(case)
        check(not errs, f'no page errors {errs[:1]}')
        check('Market signals' in t, 'Market signals panel shows')
        shown = [l for l in LOCKS if l in t]
        if member:
            check(not shown, 'member: no locks')
            check('From the US' in t, 'member: US landed cost shown')
            if data == 'full':
                check('16 in 30d' in t and 'Bought in Australia' in t and 'Played in 22.5%' in t, 'member full: sales, AU cost and meta shown')
                check('71/100' in t and '64% of copies sold this month' in t, 'member full: liquidity score')
                check('cheapest of 3 listings' in t, 'member full: AU price says how many listings')
                check('Check eBay listings for this card' not in t, 'member full: no request link (listings already counted)')
            else:
                check('No recent PSA 10 sales' in t, 'member thin: grading says there is no PSA 10 data')
                check('Check eBay listings for this card' in t, 'member thin: request link shows')
                await pg.get_by_text('Check eBay listings for this card').dispatch_event('click'); await pg.wait_for_timeout(1500)
                t3 = await pg.evaluate('document.body.innerText')
                await pg.screenshot(path=f'{OUT}/sig-{case}-asked.png', full_page=True)
                check('Asked. The number listed on eBay' in t3, 'member thin: asking confirms')
        elif data == 'full':
            check(shown == LOCKS, f'free full: all four locks ({len(shown)})')
            check('16 in 30d' not in t and 'Played in 22.5%' not in t, 'free full: numbers hidden')
            check('signals_seen' in tracked, 'free full: a seen lock is counted')
            await pg.get_by_text('See the 3-way landed cost').dispatch_event('click'); await pg.wait_for_timeout(2500)   # a first-visit tip can sit over it at this height
            t2 = await pg.evaluate('document.body.innerText')
            await pg.screenshot(path=f'{OUT}/sig-{case}-pro.png', full_page=True)
            check('Market signals on card pages are part of Pro' in t2, 'Pro page: reason line for signals')
            check('on the cards we have that data for' in t2, 'Pro page: Market signals perk listed')
            check('signals_locked' in tracked, 'tap counted')
        else:
            check(not shown, f'free thin: no locks {shown}')
            check('AU local vs import' not in t and 'Worth grading' not in t, 'free thin: empty modules hidden')
            check('52W low' in t, 'free thin: 52-week range still shows')
            check('signals_seen' not in tracked, 'free thin: nothing counted as a seen lock')
            check('Check eBay listings for this card' not in t, 'free thin: no request link')
        await b.close()

async def main():
    for case, member, data in [('free-full', False, 'full'), ('free-thin', False, 'thin'), ('pro-full', True, 'full'), ('pro-thin', True, 'thin')]:
        await run(case, member, data)
    print('FAILED: ' + '; '.join(fails) if fails else 'all passed')
    sys.exit(1 if fails else 0)
asyncio.run(main())
