# eBay shop (8 Dec 2026): eBay rows in Market › Prices (above Sets), countdowns, ended auctions gone, From Australia only, See all,
# taps open eBay with the Partner Network link, search, empty table. Serve web-dist with spa.py first.
# RAW: a folder with the raw GitHub files (market_catalog.json ...), e.g. the repo root.
import asyncio, datetime, json, os
from playwright.async_api import async_playwright
RAW = os.environ.get('RAW', '/home/claude/onepiece-restock/')

def iso(minutes):
    return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=minutes)).strftime('%Y-%m-%dT%H:%M:%S.000Z')
def it(i, t, p, loc='US', auction=False, mins=60, bids=0, post=5.0, grade=None, v=None):
    x = {'id': f'v1|{i}|0', 't': t, 'img': None, 'url': f'https://www.ebay.com.au/itm/{i}', 'p': p, 'post': post, 'loc': loc,
         'kind': 'auction' if auction else 'bin'}
    if auction: x.update(end=iso(mins), bids=bids)
    if grade: x['grade'] = grade
    if v: x['v'] = v
    return x
NOW = iso(0)
ROWS = [
    {'id': 'ending_graded', 'title': 'Auctions ending soon · Graded', 'sort': 0, 'kind': 'auction', 'updated_at': NOW, 'items': [
        it(1, '2026 One Piece College Basketball Us Voyage 055 Monkey D Luffy PSA 10', 277.19, auction=True, mins=8, bids=45, grade='PSA 10',
           v={'r': 350.0, 'by': 'ask', 'n': 6, 's': 'good', 'pct': -19}),
        it(2, 'Bandai One Piece Ccg 2025 Qzchopper 001 Jp Foil PSA 9', 75.87, auction=True, mins=23, grade='PSA 9',
           v={'r': 60.0, 'by': 'ask', 'n': 4, 's': 'high', 'pct': 35}),
        it(3, 'ENDED ALREADY One Piece PSA 10 Zoro', 50, auction=True, mins=-5),
        it(4, 'One Piece Dracule Mihawk Promo PSA 10 Australian seller', 120, loc='AU', auction=True, mins=200, bids=3)]},
    {'id': 'ending_sealed', 'title': 'Auctions ending soon · Sealed', 'sort': 1, 'kind': 'auction', 'updated_at': NOW, 'items': [
        it(5, 'New One Piece TCG The Dominance Of God Op-18 Double Pack Set 13', 30.36, auction=True, mins=180)]},
    {'id': 'bin_graded', 'title': 'Buy It Now · Graded', 'sort': 2, 'kind': 'bin', 'updated_at': NOW, 'items':
        [it(10 + i, f'PSA 10 2024 One Piece Ccg Jpn Kaido Prb01 Alternate Art 0{40 + i}', 106.7 + i, loc='AU', post=0,
             v={'r': 105.0, 'by': 'ask', 'n': 5, 's': 'fair', 'pct': 2 + i} if i == 0 else None) for i in range(8)]},
    {'id': 'latest_set', 'title': 'New from OP-18 · The Dominance of God', 'sort': 4, 'kind': 'bin', 'updated_at': NOW, 'items': []},
]

async def run(case, rows, checks, width=390, campid='1234567890', table_error=False):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 900})
        await ctx.add_init_script("localStorage.setItem('pref:toured', '1');")
        settings = [{'key': 'ebay_campid', 'value': campid}] if campid else []
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rest/v1/ebay_shop' in u:
                if table_error: return await route.fulfill(status=404, json={'code': 'PGRST205', 'message': 'Could not find the table'})
                return await route.fulfill(json=rows)
            if '/rpc/' in u: return await route.fulfill(json=None)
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
def shot(name, full=False):
    async def f(pg): await pg.screenshot(path=f'/tmp/ebayshop-{name}.png', full_page=full); return True
    return f
def tap(t, wait=2000):
    async def f(pg): await pg.get_by_text(t, exact=False).first.click(); await pg.wait_for_timeout(wait); return True
    return f
def opened(*need):
    async def f(pg):
        await pg.wait_for_timeout(800)
        u = next((x for x in reversed(pg.opened) if 'ebay.com' in x), None)
        return True if u and all(n in u for n in need) else (u, pg.opened[-3:])
    return f
def search(q):
    async def f(pg):
        box = pg.get_by_placeholder('Search eBay for One Piece…'); await box.fill(q); await box.press('Enter'); return True
    return f
async def no_campid(pg):
    u = next((x for x in reversed(pg.opened) if 'ebay' in x), None)
    return True if u and 'campid' not in u else u
def above(a, b):
    async def f(pg):
        t = await text(pg); return True if a in t and b in t and t.index(a) < t.index(b) else 'order wrong'
    return f
async def dot_label(pg):
    n = await pg.locator('[aria-label*="Good price so far: 19% under 6 other PSA 10 listings (A$350.00)"]').count()
    return True if n else 'no accessible price label'
async def url_has_row(pg): return True if '/ebay/bin_graded' in pg.url else pg.url

async def main():
    ok = []
    ok.append(await run('phone', ROWS, [
        ('open', lambda pg: goto(pg, '/market?tab=prices')),
        ('section', has('Live on eBay', 'Posts to Australia', 'Sets')), ('above sets', above('Live on eBay', 'Boosters')),
        ('rows', has('Auctions ending soon · Graded', 'Auctions ending soon · Sealed', 'Buy It Now · Graded', 'New from OP-18')),
        ('auction tile', has('Monkey D Luffy', 'A$277.19', '45 bids', 'Auction · US', 'PSA 10')),
        ('countdown', has('Ends 8 min')), ('3 hours', has('3 hrs')),
        ('ended gone', lacks('ENDED ALREADY')),
        ('price dots', has('Good · 19% under', 'High · 35% over', 'Fair · 2% over', 'Price dots compare')),
        ('dot label', dot_label),
        ('empty row', has('Nothing right now')),
        ('bin tile', has('Free post', 'Buy now · AU')),
        ('shot', shot('phone')), ('shot full', shot('phone-full', True)),
        ('tap tile', tap('Monkey D Luffy')), ('opens eBay with EPN', opened('ebay.com.au/itm/1', 'campid=1234567890', 'customid=shop-ending_graded')),
        ('AU only', tap('From Australia only')), ('only AU left', lacks('Monkey D Luffy', 'Qzchopper')), ('AU kept', has('Dracule Mihawk', 'Kaido')),
        ('shot au', shot('au-only')),
        ('back to all', tap('Posts to Australia')),
        ('see all', lambda pg: goto(pg, '/ebay/bin_graded', 4000)),
        ('on row page', url_has_row), ('all 8', has('Kaido Prb01 Alternate Art 040', 'Kaido Prb01 Alternate Art 047')),
        ('shot row', shot('row')),
        ('restocks tab', lambda pg: goto(pg, '/market?tab=restocks')), ('good value', has('Deals', 'eBay listings under what the card sells for', 'English', 'Japanese')), ('no rows', lacks('Auctions ending soon', 'Live on eBay')),
        ('restocks part', lambda pg: goto(pg, '/market?tab=restocks&part=live')), ('restock board', lacks('Auctions ending soon')),
    ]))
    ok.append(await run('no campaign', ROWS, [
        ('open', lambda pg: goto(pg, '/market?tab=prices')), ('no commission note', lacks('may earn a commission')),
        ('tap', tap('Qzchopper')), ('plain link', opened('ebay.com.au/itm/2')),
        ('no campid', no_campid),
    ], campid=None))
    ok.append(await run('commission note', ROWS, [('open', lambda pg: goto(pg, '/market?tab=prices')), ('note', has('may earn a commission'))]))
    ok.append(await run('empty table', [], [('open', lambda pg: goto(pg, '/market?tab=prices')), ('hidden', lacks('Live on eBay', 'eBay listings are on their way')), ('sets', has('Sets'))]))
    ok.append(await run('no table yet', ROWS, [('open', lambda pg: goto(pg, '/market?tab=prices')), ('hidden', lacks('Live on eBay', 'eBay listings are on their way')), ('sets', has('Sets'))], table_error=True))
    ok.append(await run('computer', ROWS, [('open', lambda pg: goto(pg, '/market?tab=prices')), ('rows', has('Buy It Now · Graded', 'A$277.19')), ('shot', shot('wide'))], width=1400))
    print('ALL PASS' if all(ok) else 'SOME FAILED')

asyncio.run(main())
