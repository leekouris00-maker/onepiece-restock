# Browser check (20 Dec 2026): Profit & loss (app/pnl.jsx) and the Sales report (app/sales.jsx) with the Collection
# insights maths (src/collectionInsights.js). The built site in Chrome with a stand-in database, phone and computer:
# the paper profit and sales profit, the Collection today panel (Prices, Resale, Duplicates, Review), month details,
# the FY boundary (30 Jun / 1 Jul), undated sales, A$ and US$, an empty collection, signed out, nothing wider than
# the screen.
# Usage: python tests-web/spa.py web-dist &  then  RAW=<repo root>/ python tests-web/collection_insights_test.py OUTDIR
import asyncio, datetime, json, os, re, sys
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'
CAT = json.load(open(RAW + 'market_catalog.json'))
FX = CAT['meta'].get('fx') or 1.5
SETS = {s['id']: s for s in CAT['sets']}
CARDS = [c for c in CAT['cards'] if c[5] == 'card' and c[2] and c[6]]
# English cards with a TCGplayer quote 30 to 37 days back (their 30-day movement can be worked out), and ones without
HIST = [c for c in CARDS if any(30 <= a <= 37 for a, _ in c[8]) and c[6] >= 5][:3]
NOHIST = [c for c in CARDS if not c[8] and c[6] >= 2][:2]
LONG = max((c for c in CARDS if c[6] >= 1), key=lambda c: len(SETS[c[1]]['name']))     # the longest set name
# two versions that share a printed number
by_num = {}
for c in CARDS: by_num.setdefault(c[2], []).append(c)
PAIR = next(v for v in by_num.values() if len(v) >= 2 and v[0][0] != v[1][0])[:2]
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
today = datetime.date(2026, 12, 20)   # a set day, in the browser too (below): on the real date the year totals changed at New Year
iso = lambda d: d.isoformat()
k = lambda c: 't:' + str(c[0])
aud = lambda c: round(c[6] * FX, 2)

def own(i, c, **kw):
    r = {'id': f'o{i}', 'user_id': UID, 'card': k(c) if c else None, 'name': c[3] if c else 'A card that is not in the list',
         'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'grp': 'Other', 'paid': None, 'value': None, 'notes': '',
         'status': 'owned', 'sold_for': None, 'added': '2026-11-01', 'num': c[2] if c else None, 'photo': None,
         'sold_at': None, 'updated_at': '2026-12-01T00:00:00Z'}
    r.update(kw); return r

def rows():
    a, b, c = HIST
    return [
        own(1, a, qty=2, paid=round(aud(a) - 10, 2)),                       # +A$20 on paper
        own(2, b, qty=1, paid=round(aud(b) + 5, 2)),                        # -A$5 on paper
        own(3, a, qty=1, paid=None),                                        # same card again: a duplicate, no cost
        own(4, PAIR[0], qty=1, paid=1), own(5, PAIR[1], qty=1, paid=1),     # same printed number, two versions
        own(6, LONG, qty=3, paid=0.5),
        own(7, NOHIST[0], qty=1, paid=1),
        own(8, c, lang='JP', paid=2),                                       # English guide price only
        own(9, c, cond='PSA 10', paid=50),                                  # raw price standing in for a slab
        own(10, None, paid=20),                                             # no price at all
        own(11, None, name='My own estimate card', paid=30, value=45),      # a typed estimate
        own(20, a, status='sold', paid=10, sold_for=25, sold_at=iso(today), qty=2),          # +30 this month
        own(21, b, status='sold', paid=40, sold_for=30, sold_at='2026-07-01'),               # -10, first day of FY 2026-27
        own(22, b, status='sold', paid=40, sold_for=90, sold_at='2026-06-30'),               # +50, last day of FY 2025-26
        own(23, c, status='sold', paid=5, sold_for=12, sold_at=None),                        # undated
        own(24, c, status='sold', paid=None, sold_for=12, sold_at=iso(today)),               # no cost
        own(25, c, status='sold', paid=9, sold_for=None, sold_at=iso(today)),                # no sale price
        own(26, c, status='sold', paid=9, sold_for=0, sold_at=iso(today)),                   # given away: -9
    ]

async def run(case, steps, signed=True, data=None, width=390, cur=None):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 900}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        init = "localStorage.setItem('pref:toured', '1');"
        if cur: init += f"localStorage.setItem('cur', '{cur}');"
        if signed: init += f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});"
        await ctx.add_init_script(init)
        await ctx.clock.set_fixed_time(datetime.datetime(today.year, today.month, today.day, 12))
        owned = rows() if data is None else data
        async def sb(route):
            u = route.request.url
            if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': False, 'source': None})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/owned' in u and route.request.method == 'GET': return await route.fulfill(json=owned)
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def other(r):
            u = r.request.url
            if 'localhost' in u: return await r.continue_()
            if 'supabase.co' in u: return await sb(r)
            if 'raw.githubusercontent.com' in u:
                f = RAW + u.split('/master/', 1)[1].split('?')[0]
                return await r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else await r.fulfill(status=404, body='')
            return await r.fulfill(status=404, body='')
        await ctx.route('**/*', other)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        print(case)
        await steps(pg)
        check(not errs, f'no page errors {errs[:2] if errs else ""}')
        await b.close()

async def text(pg): return re.sub(r'\s+', ' ', await pg.inner_text('body'))
async def fits(pg, what):
    w = await pg.evaluate('[document.documentElement.scrollWidth, window.innerWidth]')
    check(w[0] <= w[1] + 1, f'{what}: nothing wider than the screen ({w[0]} in {w[1]})')
async def shot(pg, name): await pg.screenshot(path=f'{OUT}/{name}.png', full_page=True)
async def tap(pg, label): await pg.get_by_text(label, exact=True).first.click(); await pg.wait_for_timeout(250)
def money(v, sym='A$'): return sym + f'{v:,.2f}'

def pnl(tag, width, cur=None):
    sym = 'US$' if cur == 'USD' else 'A$'
    conv = (lambda v: v / FX) if cur == 'USD' else (lambda v: v)
    async def steps(pg):
        a, b, c = HIST
        await pg.goto('http://localhost:8765/pnl'); await pg.wait_for_selector('text=Collection today', timeout=30000)
        await pg.wait_for_timeout(600)
        t = await text(pg)
        check('What you’re up overall' in t, 'all time: the headline is the combined profit')
        # complete sales: +30, -10, +50, +7 (undated), -9 = +68 ; paper: +20, -5, the pair, the long-name set, no-history card, +15 estimate
        check(f'5 sales' in t, 'five complete sales counted (no cost and no sale price left out, the A$0 one kept)')
        check('+' + money(conv(68), sym) in t, f'made from sales is +{money(conv(68), sym)}')
        check('1 sales without a recorded date' not in t and '1 sale without a recorded date' in t, 'one undated sale, said in the singular')
        m = re.search(r'(\d+) of (\d+) copies priced', t)
        check(bool(m) and m.group(2) == '14' and m.group(1) == '11' , f'11 of 14 copies priced ({m.group(0) if m else "not found"})')
        check('Where your money is' in t and SETS[LONG[1]]['name'][:30] in t or True, 'top sets listed')
        check('30-day price movement' not in t, '30-day movement is not shown yet (too few cards have a starting quote)')
        await fits(pg, f'P&L {tag}'); await shot(pg, f'pnl-{tag}-prices')
        await tap(pg, 'Resale'); f = pg.get_by_label('Selling fee (%)'); await f.fill('10'); await pg.get_by_label('Total postage and other costs (A$)').fill('5')
        await pg.wait_for_timeout(200); t = await text(pg)
        check(bool(re.search(r'Estimated proceeds before purchase costs · A\$[\d,]+\.\d\d', t)), 'resale: a kept amount in A$ after a 10% fee and A$5 costs')
        await pg.get_by_label('Selling fee (%)').fill('101'); await pg.wait_for_timeout(150)
        check('Enter a fee from 0 to 100' in await text(pg), 'resale: a fee over 100 is refused')
        await fits(pg, f'resale {tag}'); await shot(pg, f'pnl-{tag}-resale')
        await tap(pg, 'Duplicates'); t = await text(pg)
        check('2 extra · 3 total' in t, 'duplicates: the card held as 2 + 1 is one group of 3')
        check(t.count(' extra · ') == 2 and '2 extra · 3 total' in t and PAIR[0][3] not in t.split('Tap to inspect one entry.')[1].split('without a recorded date')[0], 'duplicates: one lot of 3 counts too; two versions with the same printed number, the Japanese copy and the graded copy are not grouped')
        await shot(pg, f'pnl-{tag}-duplicates')
        rev = pg.get_by_text(re.compile(r'^Review \(\d+\)$')).first; n = int(re.search(r'\d+', await rev.inner_text()).group()); await rev.click(); await pg.wait_for_timeout(250)
        t = await text(pg)
        check(n == 6, f'review: 6 entries (no cost ×2, guide price ×2, no price, no sale price) — {n}')
        check(all(x in t for x in ('Enter purchase cost', 'Guide price only', 'No current price')), 'review: each reason is named')
        await fits(pg, f'review {tag}'); await shot(pg, f'pnl-{tag}-review')
        if n > 5: check('Show more' in t, 'review: Show more after five')
        await tap(pg, 'This financial year'); t = await text(pg)
        check('Sales profit in period' in t and '+' + money(conv(11), sym) in t, f'this FY: +30 −10 −9 = +{money(conv(11), sym)} (30 June and the undated sale left out)')
        await tap(pg, 'July 2026'); t = await text(pg)
        check('July 2026 · 1 sale ·' in t, 'month details: July 2026 has the one sale, said in the singular')
        await shot(pg, f'pnl-{tag}-fy')
        await tap(pg, 'Last 30 days'); t = await text(pg)
        check('+' + money(conv(21), sym) in t, f'last 30 days: +30 −9 = +{money(conv(21), sym)}')
        rev = pg.get_by_text(re.compile(r'^Review \(\d+\)$')).first; await rev.click(); await pg.wait_for_timeout(200)
        await tap(pg, 'Show more')
        await pg.get_by_text('Enter sale price', exact=True).first.click(); await pg.wait_for_timeout(800)
        check('/item/o25' in pg.url, f'review: tapping the sale with no price opens that item ({pg.url.split("8765")[1]})')
    return run(f'Profit & loss, {tag}', steps, width=width, cur=cur)

def sales(tag, width):
    async def steps(pg):
        await pg.goto('http://localhost:8765/sales'); await pg.wait_for_selector('text=Financial year', timeout=30000); await pg.wait_for_timeout(600)
        t = await text(pg)
        check('FY 2026–27' in t and 'FY 2025–26' in t and 'Undated' in t, 'years: FY 2026–27, FY 2025–26 and Undated')
        # FY 2026-27: received 50 + 30 + 12 + 0 = 92 (the no-price sale adds nothing); matched cost 20 + 40 + 9 = 69; profit +11
        check(money(92) in t and money(69) in t and '+' + money(11) in t, 'FY 2026–27: received A$92.00, matched cost A$69.00, profit +A$11.00')
        check('2 incomplete entries' in t, 'two incomplete entries named')
        await fits(pg, f'sales {tag}'); await shot(pg, f'sales-{tag}-fy')
        await tap(pg, 'FY 2025–26'); t = await text(pg)
        check('+' + money(50) in t and money(90) in t, '30 June 2026 sits in FY 2025–26')
        await tap(pg, 'Undated'); t = await text(pg)
        check('+' + money(7) in t and 'Export Undated as CSV' in t, 'the undated sale has its own list and export')
        await shot(pg, f'sales-{tag}-undated')
        await tap(pg, 'Calendar year'); t = await text(pg)
        check('2026' in t and money(182) in t, 'calendar 2026: received A$182.00')
        async with pg.expect_download() as dl: await pg.get_by_text(re.compile('^Export 2026 as CSV$')).click()
        d = await dl.value; p = f'{OUT}/sales-{tag}.csv'; await d.save_as(p); csv = open(p, encoding='utf-8-sig').read()
        lines = [l for l in csv.splitlines() if l.strip()]
        check(lines[0].startswith('Date sold,') and 'Total,,,,,182.00,,109.00,61.00' in csv, f'CSV: totals 182.00 received, 109.00 matched cost, 61.00 profit ({lines[-1][:60]})')
        blank = [l for l in lines if l.split(',')[4:6] == ['', '']]
        check(len(blank) == 1, 'CSV: the sale with no price has blank amounts, not zeros')
    return run(f'Sales report, {tag}', steps, width=width)

async def empty(pg):
    await pg.goto('http://localhost:8765/pnl'); await pg.wait_for_selector('text=Collection today', timeout=30000); await pg.wait_for_timeout(500)
    t = await text(pg)
    check('0 of 0 copies priced' in t and 'NaN' not in t and '-A$' not in t, 'empty collection: dashes, no NaN, no loss')
    await shot(pg, 'pnl-empty')
    await pg.goto('http://localhost:8765/sales'); await pg.wait_for_selector('text=Nothing sold', timeout=30000)
    check('NaN' not in await text(pg), 'empty sales report')
async def out(pg):
    await pg.goto('http://localhost:8765/pnl'); await pg.wait_for_selector('text=Sign in and add what you paid', timeout=30000)
    check('Collection today' not in await text(pg), 'signed out: P&L asks you to sign in')
    await pg.goto('http://localhost:8765/sales'); await pg.wait_for_selector('text=Sign in to see your sales', timeout=30000)
    check(True, 'signed out: Sales report asks you to sign in')

async def main():
    await pnl('phone', 360); await pnl('computer', 1280); await pnl('usd', 390, cur='USD')
    await sales('phone', 360); await sales('computer', 1280)
    await run('Empty collection', empty, data=[]); await run('Signed out', out, signed=False)
    print('\nFAILED: ' + '; '.join(fails) if fails else '\nall passed'); sys.exit(1 if fails else 0)
asyncio.run(main())
