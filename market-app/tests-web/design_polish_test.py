# Browser check (30 Dec 2026): how the site moves and lines up after the design polish.
#   sheets leave the way they came (tap outside, drag, Escape, a choice made), a drag that isn't far enough goes back,
#   a new tap works straight after opening; a tapped card's picture travels to its page and nothing is left behind;
#   the bar takes the title over on scroll; the sidebar stays on every page on a computer; the page doesn't jump about
#   as Market, Search and Meta load; loading shapes instead of words.
# Usage: python tests-web/spa.py web-dist &   then   RAW=<repo root>/ python tests-web/design_polish_test.py
import asyncio, sys
import standin as h
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
CLS = "window.__cls=0;new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__cls+=e.value}).observe({type:'layout-shift',buffered:true});"
TOP = "()=>{const e=document.querySelector('[data-testid=sheet]');return e?Math.round(e.getBoundingClientRect().top):null}"
WATCH = "()=>new Promise(r=>{const t0=performance.now(),o=[],f=()=>{const e=document.querySelector('[data-testid=sheet]');o.push(e?Math.round(e.getBoundingClientRect().top):null);performance.now()-t0<600?requestAnimationFrame(f):r(o)};f()})"

async def sheets(pg):
    more = pg.get_by_role('button', name='More', exact=True).first
    n = lambda: pg.get_by_test_id('sheet').count()
    await h.go(pg, '/portfolio')
    await more.tap(); await pg.wait_for_timeout(600); top = await pg.evaluate(TOP)
    check(top and top > 60, 'a sheet opens from the bottom')
    s = asyncio.create_task(pg.evaluate(WATCH)); await pg.touchscreen.tap(195, 40); ys = [y for y in await s if y is not None]
    check(ys == sorted(ys) and len(set(ys)) > 4 and ys[-1] > 600, f'tap outside: it slides away, never back up ({len(set(ys))} steps)')
    check(await n() == 0, 'and is gone')
    await more.tap(); await pg.wait_for_timeout(500)
    async def drag(to):
        c = await pg.context.new_cdp_session(pg); y = top + 14
        await c.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 195, 'y': y}]})
        for i in range(1, 9):
            await c.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 195, 'y': y + to * i / 8}]}); await pg.wait_for_timeout(30)
        return c
    c = await drag(50); await pg.wait_for_timeout(150); await c.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await pg.wait_for_timeout(500)
    check(await pg.evaluate(TOP) == top, 'dragged a little: it goes back up')
    c = await drag(200); s = asyncio.create_task(pg.evaluate(WATCH)); await pg.wait_for_timeout(20); await c.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); ys = [y for y in await s if y is not None]
    check(ys == sorted(ys) and await n() == 0, 'dragged down: it carries on from the finger and closes')
    y0 = (await more.bounding_box())['y']; check(y0 < 40, f'and the page underneath was not pulled down with it ({y0:.0f})')
    await more.tap(); await pg.wait_for_timeout(120)
    await pg.get_by_role('button', name='Import a CSV', exact=False).first.tap(); await pg.wait_for_timeout(1200)
    check('/import' in pg.url, 'a new tap works straight after it opens')
    await h.go(pg, '/portfolio')
    await pg.get_by_role('button', name='Sort by', exact=False).first.tap(); await pg.wait_for_timeout(500)
    await pg.get_by_role('button', name='Name', exact=True).first.tap(); await pg.wait_for_timeout(500)
    check(await n() == 0 and await pg.get_by_role('button', name='Sort by: Name').count() == 1, 'a choice is made and the sheet closes')

async def picture(pg):
    for path, name, to in (('/market', 'Lucy', '/card/'), ('/portfolio', 'Shanks', '/item/'), ('/portfolio', 'Nami', '/item/')):
        await h.go(pg, path)
        el = pg.locator('[role=button], a').and_(pg.get_by_label(name)).locator('visible=true').first; await el.scroll_into_view_if_needed(); await pg.wait_for_timeout(200)
        await pg.evaluate("window.__vt=0;const o=document.startViewTransition.bind(document);document.startViewTransition=f=>{window.__vt++;return o(f)};0")
        await el.tap(); await pg.wait_for_timeout(1200)
        left = await pg.evaluate("[...document.querySelectorAll('*')].filter(e=>e.style&&e.style.viewTransitionName).length")
        check(to in pg.url and await pg.evaluate('window.__vt') == 1 and left == 0, f'{name}: the picture travels to its page, nothing left behind')
    await pg.go_back(); await pg.wait_for_timeout(800); check('/portfolio' in pg.url, 'back works')
    await h.go(pg, '/card/' + h.OWN[1]['card'])
    head = lambda: pg.evaluate("[...document.querySelectorAll('h1,[role=heading]')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.top<60}).map(e=>e.innerText).join('|')")
    before = await head(); await pg.mouse.move(195, 500); await pg.mouse.wheel(0, 500); await pg.wait_for_timeout(500); after = await head()
    check('A$' not in before and 'A$' in after, f'the bar takes over the name and price ({after})')

async def still(pg):
    for path in ('/market', '/search', '/market?tab=meta', '/pro', '/card/' + h.OWN[1]['card']):
        await h.go(pg, path, 4000); v = await pg.evaluate('window.__cls'); check(v < 0.05, f'{path} holds still while it loads ({v:.3f})')

async def computer(pg):
    # 1 Jan 2027: the button is named by what is written on it ("Find anything" and its shortcut), so it's found inside the side menu
    side = pg.get_by_test_id('side').get_by_role('button', name='Find anything')
    for path in ('/', '/market', '/card/' + h.OWN[1]['card'], '/settings', '/binders', '/set/' + str(h.cards[0][1])):
        await h.go(pg, path); check(await side.count() == 1 and await side.is_visible(), f'{path}: the sidebar is there, once')
    await h.go(pg, '/scan'); check(await side.count() == 0, 'the scanner has the whole window')
    await h.go(pg, '/portfolio'); await pg.get_by_role('button', name='More', exact=True).first.click(); await pg.wait_for_timeout(500)
    b = await pg.get_by_test_id('sheet').bounding_box(); check(b['y'] > 60 and b['y'] + b['height'] < 880, 'a sheet is a dialog in the middle')
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500); check(await pg.get_by_test_id('sheet').count() == 0, 'Escape closes it')
    await h.go(pg, '/settings'); await pg.get_by_role('tab', name='Market').click(); await pg.wait_for_timeout(1000); check(pg.url.endswith('/market'), 'the sidebar goes to a section from any page')

async def main():
    async with async_playwright() as p:
        for name, w, extra, steps in (('sheets', 390, '', sheets), ('the picture', 390, '', picture), ('holding still', 390, CLS, still), ('computer', 1440, '', computer)):
            print(name); b, pg = await h.ctx(p, w, 844 if w < 700 else 900, scale=1, extra=extra)
            try: await steps(pg)
            except Exception as e: check(False, f'{name}: {str(e)[:300]}')
            check(not pg.errs, f'no page errors {pg.errs[:2]}'); await b.close()
    print('ALL OK' if not fails else f'{len(fails)} FAILED'); sys.exit(bool(fails))
asyncio.run(main())
