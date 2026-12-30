# Site polish (30 Dec 2026): page names, real links, signed-out pages and the computer's side menu, on the built site.
#   python3 tests-web/spa.py web-dist &      then      python3 tests-web/site_polish_test.py [path to the repo]
# Signed out, Supabase stubbed empty, price files read from the repo. Prints PASS/FAIL per check; exit 1 on any FAIL.
import asyncio, os, sys
from playwright.async_api import async_playwright
REPO = (sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')).rstrip('/') + '/'
BASE = 'http://localhost:8765'
CARD = 't:415183'          # Eustass"Captain"Kid ST02-001, in market_catalog.json
res = []
def ok(name, cond, got=''): res.append((name, bool(cond), got))

async def handle(r):
    u = r.request.url
    if 'localhost' in u: return await r.continue_()
    if 'supabase.co' in u: return await r.fulfill(json=None) if '/rpc/' in u else await r.fulfill(json=[]) if '/rest/v1/' in u else await r.fulfill(status=404, body='')
    if 'raw.githubusercontent.com' in u:
        f = REPO + u.split('/master/', 1)[1].split('?')[0]
        return await r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else await r.fulfill(status=404, body='')
    await r.abort()

async def page(ctx, path, wait=3000):
    pg = await ctx.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)[:200]))
    await pg.goto(BASE + path); await pg.wait_for_timeout(wait)
    await pg.evaluate('window.__same = true')          # gone after a real page load
    return pg
same = lambda pg: pg.evaluate('window.__same === true')
text = lambda pg: pg.evaluate('document.body.innerText')

async def phone(b):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    await ctx.route('**/*', handle)
    # --- links
    pg = await page(ctx, '/')
    hrefs = await pg.evaluate("[...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))")
    ok('phone home: the five tabs are links', all(h in hrefs for h in ['/', '/search', '/market', '/portfolio', '/account']), hrefs[:8])
    cards = [h for h in hrefs if h.startswith('/card/t:')]
    ok('phone home: card tiles are links to /card/t:…', len(cards) >= 6, len(cards))
    ok('phone home: tab bar still a tablist of 5 tabs', await pg.evaluate("document.querySelectorAll('[role=tablist] [role=tab]').length") == 5)
    await pg.locator(f'a[href="{cards[0]}"]').first.tap(); await pg.wait_for_timeout(1500)
    ok('tap a tile: opens the card inside the app (no page load)', pg.url.endswith(cards[0]) and await same(pg), pg.url)
    t = await pg.title()
    ok('card page names itself', t.endswith(' · OneMate') and t != 'OneMate' and 'A$' in t, t)
    await pg.go_back(); await pg.wait_for_timeout(800)
    ok('back on Home the name is OneMate again', await pg.title() == 'OneMate', await pg.title())
    await pg.locator('a[href="/market"][role=tab]').tap(); await pg.wait_for_timeout(1200)
    ok('tab bar: Market opens without a page load', pg.url.endswith('/market') and await same(pg) and await pg.title() == 'Market · OneMate', (pg.url, await pg.title()))
    mh = await pg.evaluate("[...document.querySelectorAll('a[role=tab]')].map(a => a.getAttribute('href'))")
    ok('Market: its own tabs are links (/promos, /decks, /meta)', all(h in mh for h in ['/promos', '/decks', '/meta', '/market?tab=trades']), mh)
    await pg.locator('a[href="/meta"]').tap(); await pg.wait_for_timeout(1500)
    ok('Market › Meta: named Meta, no page load', await pg.title() == 'Meta · OneMate' and await same(pg), await pg.title())
    await pg.locator('a[href="/market"][role=tab]').first.tap(); await pg.wait_for_timeout(800)
    ok('Market › Prices: named Market again', await pg.title() == 'Market · OneMate', await pg.title())
    ok('no errors (home, card, market)', not pg.errs, pg.errs[:2]); await pg.close()
    # --- names on a direct visit
    for path, want in (('/meta', 'Meta · OneMate'), ('/decks', 'Winning decks · OneMate'), ('/promos', 'Promos · OneMate'), ('/movers', 'Market movers · OneMate')):
        pg = await page(ctx, path); ok(f'{path} opened directly: "{want}"', await pg.title() == want, await pg.title()); await pg.close()
    pg = await page(ctx, '/card/' + CARD)
    ok('card opened directly: name, number and price', await pg.title() == 'Eustass"Captain"Kid ST02-001 · A$106.09 · OneMate' or ('ST02-001' in await pg.title() and 'A$' in await pg.title()), await pg.title())
    vh = await pg.evaluate("[...document.querySelectorAll('a[href^=\"/card/\"]')].length")
    ok('card page: other versions are links', vh >= 2, vh)
    await pg.close()
    pg = await page(ctx, '/set/OP09')
    ok('set opened by its code: named', await pg.title() == 'OP09: Emperors in the New World · One Piece card prices · OneMate', await pg.title())
    n = await pg.evaluate("document.querySelectorAll('a[href^=\"/card/t:\"]').length")
    ok('set page: its cards are links', n >= 8, n)
    await pg.close()
    pg = await page(ctx, '/search')
    sh = await pg.evaluate("[...document.querySelectorAll('a[href^=\"/set/\"]')].map(a => a.getAttribute('href'))")
    ok('search: sets are links, by code where it is plain', len(sh) >= 5 and any(h in sh for h in ('/set/OP18', '/set/EB06', '/set/ST-38')) and not any(' ' in h or '%20' in h for h in sh), sh[:6])
    plain = next((h for h in sh if not h[5:].isdigit()), sh[0])
    await pg.locator(f'a[href="{plain}"]:visible').first.tap(); await pg.wait_for_timeout(1500)
    ok('tap a set: opens inside the app, and the page has that set', pg.url.endswith(plain) and await same(pg) and ' cards' in await text(pg) and 'isn’t here' not in await text(pg), pg.url)
    ok('…and names itself', 'One Piece card prices · OneMate' in await pg.title(), await pg.title())
    await pg.close()
    # --- signed-out pages
    for path, title in (('/deals', 'Sign in to use deal alerts'), ('/history', 'Sign in to see your points'), ('/sets', 'Sign in to track your sets')):
        pg = await page(ctx, path); tx = await text(pg)
        ok(f'{path} signed out: says what it is for, with a button', title in tx and 'Sign in or create an account' in tx, tx[:120].replace('\n', ' | '))
        await pg.locator('[role=button]:visible', has_text='Sign in or create an account').first.tap(); await pg.wait_for_timeout(1200)
        ok(f'{path}: the button opens Profile', pg.url.endswith('/account') and 'Password' in await text(pg), pg.url)
        ok(f'{path}: no errors', not pg.errs, pg.errs[:2]); await pg.close()
    pg = await page(ctx, '/deals'); tx = await text(pg)
    ok('/deals signed out: no Pro note, no database note', 'part of Pro' not in tx and 'supabase' not in tx.lower(), '')
    await pg.close(); await ctx.close()

async def computer(b):
    ctx = await b.new_context(viewport={'width': 1440, 'height': 900})
    await ctx.route('**/*', handle)
    side = lambda pg: pg.evaluate("document.querySelectorAll('[data-testid=side]').length")
    for path in ('/', '/market', '/card/' + CARD, '/set/OP09', '/movers', '/tools', '/help', '/pro', '/deals', '/nope'):
        pg = await page(ctx, path, 2500)
        ok(f'computer {path}: one side menu', await side(pg) == 1, await side(pg))
        if path in ('/card/' + CARD, '/movers'):
            box = await pg.evaluate("(() => { const s = document.querySelector('[data-testid=side]').getBoundingClientRect(); const over = [...document.querySelectorAll('h1,[role=heading],[role=button],a')].filter(e => !e.closest('[data-testid=side]')).map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.left < s.right - 1).length; return [Math.round(s.width), Math.round(s.height), over]; })()")
            ok(f'computer {path}: the menu is full height and the page sits beside it, not under it', box[0] == 228 and box[1] == 900 and box[2] == 0, box)
        await pg.close()
    for path in ('/scan', '/signup', '/reset'):
        pg = await page(ctx, path, 2000); ok(f'computer {path}: no side menu', await side(pg) == 0, await side(pg)); await pg.close()
    pg = await page(ctx, '/card/' + CARD)
    sel = await pg.evaluate("[...document.querySelectorAll('[data-testid=side] [role=tab]')].filter(e => e.getAttribute('aria-selected') === 'true').length")
    ok('computer card page: no section lit', sel == 0, sel)
    await pg.locator('[data-testid=side] a[href="/market"]').click(); await pg.wait_for_timeout(1500)
    lit = await pg.evaluate("[...document.querySelectorAll('[data-testid=side] [role=tab]')].filter(e => e.getAttribute('aria-selected') === 'true').map(e => e.getAttribute('href'))")
    ok('side menu from a card: Market opens, lit, no page load', pg.url.endswith('/market') and lit == ['/market'] and await same(pg) and 'Moved most this week' in await text(pg), (pg.url, lit))
    # new tab: Ctrl-click is the browser's
    first = await pg.locator('a[href^="/card/t:"]:visible').first.get_attribute('href')
    async with ctx.expect_page() as newp:
        await pg.locator(f'a[href="{first}"]:visible').first.click(modifiers=['Control'])
    np = await newp.value; await np.wait_for_timeout(2500)
    ok('Ctrl-click a card: a new tab on that card, this one stays', np.url.endswith(first) and pg.url.endswith('/market') and await same(pg), (np.url, pg.url))
    ok('…and the new tab has the side menu and its name', await side(np) == 1 and 'A$' in await np.title(), await np.title())
    await np.close()
    await pg.locator(f'a[href="{first}"]:visible').first.click(); await pg.wait_for_timeout(1500)
    ok('plain click a card: opens inside the app', pg.url.endswith(first) and await same(pg), pg.url)
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(800)
    ok('Esc goes back to Market', pg.url.endswith('/market'), pg.url)
    await pg.locator('[data-testid=side] a[href="/help"]').click(); await pg.wait_for_timeout(1200)
    hh = await pg.evaluate("[...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))")
    ok('All functions: opens, and its rows are links', pg.url.endswith('/help') and all(h in hh for h in ['/movers', '/trade', '/settings']), len(hh))
    ok('computer: no errors', not pg.errs, pg.errs[:2]); await pg.close()
    # home: the two big buttons no longer span the page
    pg = await page(ctx, '/')
    w = await pg.evaluate("Math.round([...document.querySelectorAll('[role=button]')].find(e => e.innerText.includes('Scan a card') && e.getBoundingClientRect().height > 40).getBoundingClientRect().width)")
    ok('computer home: Scan a card is a button, not a banner', 300 <= w <= 440, w)
    await pg.close(); await ctx.close()
    # resize across the line: the page isn't thrown away
    ctx = await b.new_context(viewport={'width': 1440, 'height': 900}); await ctx.route('**/*', handle)
    pg = await page(ctx, '/card/' + CARD)
    await pg.set_viewport_size({'width': 600, 'height': 900}); await pg.wait_for_timeout(600)
    a = await side(pg), await same(pg), 'ST02-001' in await text(pg)
    await pg.set_viewport_size({'width': 1440, 'height': 900}); await pg.wait_for_timeout(600)
    ok('narrow the window: menu goes, page stays; widen: menu back', a == (0, True, True) and await side(pg) == 1 and 'ST02-001' in await text(pg), a)
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for part in (phone, computer):
            try: await part(b)
            except Exception as e: ok(part.__name__ + ': ran to the end', False, str(e)[:300])
        await b.close()
    for n, good, got in res: print('PASS' if good else 'FAIL', n, '' if good else got)
    bad = sum(1 for r in res if not r[1]); print(f'{len(res) - bad}/{len(res)} passed'); sys.exit(1 if bad else 0)
asyncio.run(main())
