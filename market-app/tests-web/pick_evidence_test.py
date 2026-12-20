# Sales behind a Top Pick (20 Dec 2026): the built site in Chrome, phone and computer, tester account.
# Serve web-dist with spa.py first. REPO = the repository root (its real data files are used, read only); the feed's
# pick is swapped for one made here, with a snapshot from the real pick_evidence.market_snapshot.
import asyncio, datetime as dt, json, os, sys, time
from playwright.async_api import async_playwright
REPO = os.environ.get('REPO', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
sys.path.insert(0, REPO)
import pick_evidence as pe   # noqa: E402
UID = '11111111-1111-1111-1111-111111111111'
NOW = int(time.time())
TODAY = dt.datetime.fromtimestamp(NOW, dt.timezone.utc).date()
TITLE = 'One Piece Shanks OP09-004 SP English NM test listing'


def feed(snapshot=True):
    f = json.load(open(os.path.join(REPO, 'ebay_value.json'), encoding='utf-8'))
    sales = [(1, '987654321000', 88.0, ''), (3, '987654321001', 90.0, ''), (9, '987654321002', 92.0, ''),
             (20, '987654321003', 90.0, ''), (41, '987654321004', 100.0, ''), (70, '987654321005', 95.0, '')]
    p = dict(id='v1|123456789123|0', title=TITLE, url='https://www.ebay.com.au/itm/123456789123', image=None, price=85.0, post=5.0,
             gst=0.0, total=90.0, where='Australia', offers=False, lang='en', lang_by='ebay', num='OP09-004', card='t:1', ref=150.0,
             ref_kind='sold', ref_n=5, ref_name='Shanks (SP)', found=NOW - 600, tier=1, label='Top pick', score=30.0, gain=22.0,
             worth=135.0, sold=135.0, sold_n=5, resale=112.0, roi=24.0, under=45.0, pct=33.3, base='sold', worth_from='sold',
             listed=NOW - 900, why=['Shanks (SP): the photo matches our picture, and so do 5 sales in the last 45 days'],
             picked=NOW - 300, checked=NOW - 120, printing_key='t:1', sale_ids=[s[1] for s in sales[:5]], evidence_version=2,
             sellers_named=0, photo='match')
    if snapshot:
        p['market'] = pe.market_snapshot(sales, TODAY, 1.5)
    f.update(pick=p, pending=None, queue=[], updated=NOW)
    return f


async def run(case, data, checks, width=390, tester=True):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 1400})
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': True})
            if '/rpc/am_tester' in u: return await route.fulfill(json=tester)
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            name = route.request.url.split('/master/', 1)[1].split('?')[0]
            if name == 'ebay_value.json': return await route.fulfill(json=data)
            f = os.path.join(REPO, name)
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url
                        else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url
                        else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url
                        else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        res = []
        for name, fn in checks:
            try: res.append((name, await fn(pg)))
            except Exception as e: res.append((name, 'EXC ' + str(e)[:200]))
        res.append(('no page errors', not errs or errs[:2]))
        await b.close()
        for n, ok in res: print('PASS' if ok is True else 'FAIL', case, '·', n, '' if ok is True else ok)
        return all(ok is True for _, ok in res)

async def goto(pg, path, wait=5000):
    await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait); return True
async def text(pg): return await pg.evaluate('document.body.innerText')
def has(*ss):
    async def f(pg):
        t = await text(pg); miss = [s for s in ss if s not in t]
        return True if not miss else 'missing ' + repr(miss) + ' in ' + t[:600].replace('\n', ' | ')
    return f
def lacks(*ss):
    async def f(pg):
        t = await text(pg); bad = [s for s in ss if s in t]; return True if not bad else 'found ' + repr(bad)
    return f
def shot(name):
    async def f(pg):
        el = pg.get_by_test_id('pick-evidence').first
        await el.scroll_into_view_if_needed(); await pg.screenshot(path=f'/tmp/pick-evidence-{name}.png'); return True
    return f
async def tap(pg, t):
    await pg.get_by_text(t, exact=True).first.click(); await pg.wait_for_timeout(1500); return True
async def no_sideways(pg):
    w = await pg.evaluate('[document.documentElement.scrollWidth, window.innerWidth]')
    return True if w[0] <= w[1] + 1 else f'page is {w[0]}px wide in a {w[1]}px window'

async def main():
    ok = []
    closed = ('Sales behind this pick', 'Photo-matched sales', '6 in 90 days', 'Typical selling range', 'A$135–A$141', 'Confidence', '/100', 'Newest sale', '1 day before the check', 'See the sales')
    opened = ('7 days', '30 days', '90 days', 'A$132', 'A$150', 'If you bought it to resell', 'Accepted offers are left out', 'Hide the sales')
    for case, width in (('phone', 390), ('small phone', 360), ('computer', 1280)):
        ok.append(await run(case, feed(), [
            ('pick page', lambda pg: goto(pg, '/pick')), ('the pick', has(TITLE)), ('evidence', has(*closed)), ('closed at first', lacks('If you bought it to resell')),
            ('fits', no_sideways), ('shot', shot(case.replace(' ', '-'))),
            ('open', lambda pg: tap(pg, 'See the sales')), ('sales and guide', has(*opened)), ('fits open', no_sideways), ('shot open', shot(case.replace(' ', '-') + '-open')),
            ('close', lambda pg: tap(pg, 'Hide the sales')), ('closed again', lacks('If you bought it to resell')),
        ], width=width))
    ok.append(await run('older pick, no snapshot', feed(False), [
        ('pick page', lambda pg: goto(pg, '/pick')), ('the pick', has(TITLE, 'Open on eBay')), ('no evidence section', lacks('Sales behind this pick', 'See the sales'))]))
    ok.append(await run('not a tester', feed(), [
        ('pick page', lambda pg: goto(pg, '/pick')), ('nothing new shown', lacks('Sales behind this pick', TITLE))], tester=False))
    sys.exit(0 if all(ok) else 1)

if __name__ == '__main__':
    asyncio.run(main())
