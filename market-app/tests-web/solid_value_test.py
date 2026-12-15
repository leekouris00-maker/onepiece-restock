# Solid value (15 Dec 2026): the list under Our top pick. With no top pick, Pro sees the list (rows open to the checks
# and an eBay button), a free account sees a locked teaser and can't find those listings in Market > eBay deals, the
# owner gets Remove / Remove and ban seller, and with a top pick the list sits under it.
# Serve web-dist with spa.py first. RAW: folder with ebay_value.json (no pick, 2 solid), ebay_value_pick.json (a pick +
# 1 solid) and ebay_value_empty.json (neither).
import asyncio, json, os, sys
from playwright.async_api import async_playwright
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'

async def run(case, member, feed='ebay_value.json', owner=False, width=390, path='/pick'):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 1000})
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        rpcs = []
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': member})
            if '/rpc/review_pick' in u:
                rpcs.append(json.loads(route.request.post_data or '{}'))
                return await route.fulfill(json=None)
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            name = route.request.url.split('/master/', 1)[1].split('?')[0]
            f = RAW + (feed if name == 'ebay_value.json' else name)
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url
                        else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url
                        else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url
                        else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(7000)
        t = await pg.evaluate('document.body.innerText')
        res = []
        def has(label, want, text=None): res.append((label, (want in (text or t)) or (text or t)[:600].replace('\n', ' | ')))
        if case.startswith('deals'):
            res.append(('free: Pro listings are not in the deals list', 'Shanks OP09-004' not in t and 'Roronoa Zoro OP06-118' not in t or t[:800].replace('\n', ' | ')) if not member
                       else ('Pro: the listings are in the deals list', 'Shanks OP09-004' in t or t[:800].replace('\n', ' | ')))
            has('the plain listing still shows', 'Plain Listing OP01-001')
        elif feed == 'ebay_value_empty.json':
            has('nothing to show says so', 'Nothing good enough right now')
            res.append(('no solid value card', 'SOLID VALUE' not in t))
        elif not member and not owner:
            has('locked teaser', 'See the listings with Pro')
            has('says how many and how good', 'SOLID VALUE · 2 LISTINGS'); has('best saving', 'Up to 22% under')
            res.append(('no card names for free', 'Shanks' not in t and 'Zoro' not in t or t[:600].replace('\n', ' | ')))
        else:
            n = 1 if feed == 'ebay_value_pick.json' else 2
            has('heading', f'SOLID VALUE · {n} LISTING' + ('' if n == 1 else 'S'))
            has('first row', 'One Piece Shanks OP09-004 SP English NM'); has('price', 'A$120.00'); has('under', '20% under'); has('sells for', 'sells for A$150')
            has('old listing says so', 'Listed 11 days ago')
            if feed == 'ebay_value_pick.json':
                has('top pick above it', 'OUR TOP PICK · BEST RIGHT NOW'); has('pick button', 'Open on eBay · A$325.92')
                has('the row is open with its own eBay button', 'Open on eBay · A$120.00')
                await pg.get_by_text('One Piece Shanks OP09-004 SP English NM').first.click(); await pg.wait_for_timeout(400)
                t2 = await pg.evaluate('document.body.innerText')
                res.append(('a tap closes the row', 'Open on eBay · A$120.00' not in t2))
            else:
                has('first row is open: checks', '20% under recent eBay sales of this exact card'); has('eBay button', 'Open on eBay · A$120.00')
                res.append(('second row is closed', 'Open on eBay · A$325.92' not in t))
                has('rules explain it', 'Older listings count')
            if owner:
                await pg.get_by_text('Remove and ban seller').first.click(); await pg.wait_for_timeout(800)
                t3 = await pg.evaluate('document.body.innerText')
                res.append(('owner remove calls review_pick with the seller', bool(rpcs) and rpcs[0].get('p_decision') == 'rejected' and rpcs[0].get('p_seller') == 'shop111' and rpcs[0].get('p_id') == '111' or rpcs))
                has('row says removed', 'Removed, and that seller is out.', t3)
            else:
                res.append(('members get no remove link', 'Remove' not in t))
        res.append(('no page errors', not errs or errs[:2]))
        await pg.screenshot(path=f'/tmp/solid-{case}.png', full_page=False)
        await b.close()
        for n_, ok in res: print('PASS' if ok is True else 'FAIL', case, '·', n_, '' if ok is True else ok)
        return all(ok is True for _, ok in res)

async def main():
    ok = [await run('pro-phone', True), await run('pro-computer', True, width=1280), await run('free', False),
          await run('owner', True, owner=True), await run('pro-with-pick', True, feed='ebay_value_pick.json'),
          await run('pro-empty', True, feed='ebay_value_empty.json'),
          await run('deals-free', False, path='/market?tab=restocks&part=deals'), await run('deals-pro', True, path='/market?tab=restocks&part=deals')]
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
