# Our top pick (6 Dec 2026): Home tile, pick page and Market › eBay deals, for Pro members, free accounts (locked)
# and Pro switched off. Serve web-dist with spa.py first. RAW: folder with ebay_value.json (with "pick") etc.
import asyncio, json, os, sys
from playwright.async_api import async_playwright
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'

async def run(case, pro_live, member, checks, width=390, owner=False):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 900})
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        settings = [{'key': 'pro_live', 'value': pro_live}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}]
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': pro_live, 'owner': owner, 'member': member})
            if '/rpc/am_tester' in u: return await route.fulfill(json=True)   # 17 Dec 2026: these tools are testers-only now (src/beta.jsx); the account here is a tester
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            f = RAW + route.request.url.split('/master/', 1)[1].split('?')[0]
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        opened = []
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url
                        else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url
                        else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url
                        else (opened.append(r.request.url) or r.abort()))
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.opened = opened
        res = []
        for name, fn in checks:
            try: res.append((name, await fn(pg)))
            except Exception as e: res.append((name, 'EXC ' + str(e)[:160]))
        res.append(('no page errors', not errs or errs[:2]))
        await b.close()
        for n, ok in res: print('PASS' if ok is True else 'FAIL', case, '·', n, '' if ok is True else ok)
        return all(ok is True for _, ok in res)

async def goto(pg, path, wait=4000):
    await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait); return True
async def text(pg): return await pg.evaluate('document.body.innerText')
def has(*ss):
    async def f(pg):
        t = await text(pg); miss = [s for s in ss if s not in t]
        return True if not miss else 'missing ' + repr(miss) + ' in ' + t[:400].replace('\n', ' | ')
    return f
def lacks(*ss):
    async def f(pg):
        t = await text(pg); bad = [s for s in ss if s in t]; return True if not bad else 'found ' + repr(bad)
    return f
def shot(name):
    async def f(pg): await pg.screenshot(path=f'/tmp/pick-{name}.png', full_page=False); return True
    return f
async def tap_text(pg, t):
    await pg.get_by_text(t, exact=False).first.click(); await pg.wait_for_timeout(2000); return True
async def went_ebay(pg):
    await pg.wait_for_timeout(1000)
    return True if any('ebay.com.au/itm' in u for u in pg.opened) else pg.opened[-3:]
async def url_has(pg, s): return True if s in pg.url else pg.url

async def main():
    pick = json.load(open(RAW + 'ebay_value.json'))['pick']
    t = pick['title']
    ok = []
    ok.append(await run('member', True, True, [
        ('home', lambda pg: goto(pg, '/')), ('tile', has('OUR TOP PICK', t[:20])), ('shot', shot('home-member')),
        ('open tile', lambda pg: tap_text(pg, t[:20])), ('on pick page', lambda pg: url_has(pg, '/pick')),
        ('card + checks', has('OUR TOP PICK · BEST RIGHT NOW', t, '28% under', 'TCGplayer market', 'Language confirmed on the listing', 'Open on eBay', 'How we pick', 'Not too good to be true')),
        ('shot', shot('page-member')),
        ('buy', lambda pg: tap_text(pg, 'Open on eBay')), ('went to eBay', went_ebay),
        ('market deals', lambda pg: goto(pg, '/market?tab=restocks')), ('pick on top', has('OUR TOP PICK · BEST RIGHT NOW', t[:20], 'English 1')),
    ]))
    ok.append(await run('free', True, False, [
        ('home', lambda pg: goto(pg, '/')), ('locked tile', has('OUR TOP PICK', '28% under · English card', 'join Pro to see it')), ('hidden', lacks(t[:20])),
        ('pick page', lambda pg: goto(pg, '/pick')), ('teaser', has('28% under', 'See today’s pick with Pro')), ('still hidden', lacks(t[:20], 'Open on eBay')),
        ('shot', shot('page-free')),
        ('join', lambda pg: tap_text(pg, 'See today’s pick with Pro')), ('to Pro', lambda pg: url_has(pg, 'why=pick')), ('why', has('Our top pick is part of Pro', 'Our top pick')),
    ]))
    ok.append(await run('pro-off', False, False, [('pick page', lambda pg: goto(pg, '/pick')), ('everyone sees it', has(t, 'Open on eBay'))]))
    ok.append(await run('computer', True, True, [('home', lambda pg: goto(pg, '/')), ('tile', has('OUR TOP PICK', t[:20])), ('shot', shot('home-wide')),
                                                ('pick page', lambda pg: goto(pg, '/pick')), ('shot', shot('page-wide'))], width=1440))
    sys.exit(0 if all(ok) else 1)

if __name__ == '__main__':
    asyncio.run(main())
