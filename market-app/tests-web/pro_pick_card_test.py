# 15 Dec 2026: three-figure strip (Delivered / Median sold / Est. margin or Below comps), the landed line, the
# "Verified 6m ago" stamp on the locked card and the scanner panel on the empty card.
# Pro top pick card (13 Dec 2026): dollar figures, card + postage split, offers pill, no stale line, a fresh copy
# (minute-level ?h=) for Pro, the hourly copy for free accounts, and "last check" on the empty card.
# Serve web-dist with spa.py first. RAW: folder with ebay_value.json (a pick) and ebay_value_empty.json (no pick).
import asyncio, json, os, re, sys, time
from playwright.async_api import async_playwright
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'

async def run(case, member, empty=False, width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 1000})
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        hits = []
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': member})
            if '/rpc/am_tester' in u: return await route.fulfill(json=True)   # 17 Dec 2026: these tools are testers-only now (src/beta.jsx); the account here is a tester
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            name = route.request.url.split('/master/', 1)[1].split('?')[0]
            if name == 'ebay_value.json':
                hits.append(route.request.url.split('?h=')[-1])
                if empty: name = 'ebay_value_empty.json'
            f = RAW + name
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url
                        else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url
                        else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url
                        else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/pick'); await pg.wait_for_timeout(7000)
        t = await pg.evaluate('document.body.innerText')
        await pg.screenshot(path=f'/tmp/procard-{case}.png', full_page=True)
        res = []
        if empty:
            res.append(('empty card says when it last checked', bool('Nothing good enough right now' in t and 'Scanner running' in t and re.search(r'LAST CHECK\s+\d+ (min|h) ago', t) and 'NEXT CHECK' in t) or t[:900].replace('\n', ' | ')))
        elif member:
            for want in ['DELIVERED', 'MEDIAN SOLD', 'A$175', '14 recent sales', 'EST. MARGIN', 'A$38', '32% below', 'LANDED',
                         'Card A$100.45 + A$19.00 postage/GST', 'Takes offers · try A$90 + post', 'Still listed · checked', 'Open on eBay · A$119.45']:
                res.append((f'shows "{want}"', want in t or t[:500].replace('\n', ' | ')))
            res.append(('no stale line', 'Nothing new has passed' not in t))
        else:
            res.append(('free account sees the locked teaser', ('See today’s pick with Pro' in t and 'Shanks' not in t and re.search(r'Verified \d+[mhd] ago', t) is not None) or t[:300]))
        mins = int(time.time() // 60)
        fresh = [h for h in hits if h.isdigit() and abs(int(h) - mins) <= 1]
        res.append(('Pro fetches a minute-fresh copy' if member else 'free uses the hourly copy', bool(fresh) == bool(member) or hits))
        res.append(('no page errors', not errs or errs[:2]))
        await b.close()
        for n, ok in res: print('PASS' if ok is True else 'FAIL', case, '·', n, '' if ok is True else ok)
        return all(ok is True for _, ok in res)

async def main():
    ok = [await run('pro-phone', True), await run('pro-computer', True, width=1280), await run('free', False),
          await run('pro-empty', True, empty=True)]
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
