# Owner approval tile on Home (13 Dec 2026): a listing waiting for approval shows first in the Today row for the
# owner only, and opens /pick with Post / Skip (14 Dec 2026; this file only has the old single "pending"). Serve web-dist with spa.py first. RAW: folder with
# ebay_value.json ("approval": true and a "pending" listing).
import asyncio, json, os, sys
from playwright.async_api import async_playwright
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'

async def run(case, owner, expect, width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 900})
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        rpcs = []
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': True})
            if '/rpc/review_pick' in u:
                rpcs.append(json.loads(route.request.post_data or '{}')); return await route.fulfill(json=None)
            if '/rpc/am_tester' in u: return await route.fulfill(json=True)   # 17 Dec 2026: these tools are testers-only now (src/beta.jsx); the account here is a tester
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            f = RAW + route.request.url.split('/master/', 1)[1].split('?')[0]
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url
                        else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url
                        else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url
                        else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        res = []
        await pg.goto('http://localhost:8765/'); await pg.wait_for_timeout(6000)
        t = await pg.evaluate('document.body.innerText')
        shown = 'top pick to review' in t.lower()
        res.append(('approval tile on Home ' + ('shown' if expect else 'hidden'), shown == expect or t[:300].replace('\n', ' | ')))
        await pg.screenshot(path=f'/tmp/approve-{case}.png')
        if expect:
            await pg.get_by_text('Tap to post or skip', exact=False).first.click(); await pg.wait_for_timeout(4000)
            t = await pg.evaluate('document.body.innerText')
            res.append(('opens the pick page with Post', ('Post' in t and 'Skip and ban this seller' in t) or t[:300].replace('\n', ' | ')))
            await pg.screenshot(path=f'/tmp/approve-{case}-pick.png')
            await pg.get_by_text('Post', exact=True).first.click(); await pg.wait_for_timeout(2500)
            res.append(('Post calls review_pick', (len(rpcs) == 1 and rpcs[0].get('p_decision') == 'approved') or rpcs))
        res.append(('no page errors', not errs or errs[:2]))
        await b.close()
        for n, ok in res: print('PASS' if ok is True else 'FAIL', case, '·', n, '' if ok is True else ok)
        return all(ok is True for _, ok in res)

async def main():
    ok = [await run('owner', True, True), await run('member', False, False), await run('owner-computer', True, True, 1280)]
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
