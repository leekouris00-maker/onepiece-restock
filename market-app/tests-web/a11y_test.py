# Accessibility sweep of the built site with axe (1 Jan 2027): 15 pages at phone and computer size, signed out.
#   python3 tests-web/spa.py web-dist &      then      python3 tests-web/a11y_test.py [path to the repo]
# Needs node_modules (axe-core is a development dependency). Supabase stubbed empty, price files read from the repo.
# Rules: WCAG 2.0 / 2.1 / 2.2 levels A and AA, plus axe's best-practice set. One FAIL per rule broken on a page, with the
# first element it found; exit 1 on any FAIL. On 1 Jan 2027 this found 188 problems (177 of them a spoken name that
# didn't contain the words on the button or row); all fixed that day.
import asyncio, os, sys
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = (sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..')).rstrip('/') + '/'
BASE = 'http://localhost:8765'
AXE = open(os.path.join(HERE, '..', 'node_modules', 'axe-core', 'axe.min.js')).read()
PAGES = ['/', '/search', '/market', '/portfolio', '/account', '/card/t:415183', '/set/OP09', '/pro', '/tools', '/help', '/movers', '/signup', '/about', '/deals', '/sets']
RUN = """axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']}})
  .then(r => r.violations.map(v => ({id: v.id, impact: v.impact, n: v.nodes.length, html: v.nodes[0].html.slice(0, 140)})))"""

async def handle(r):
    u = r.request.url
    if 'localhost' in u: return await r.continue_()
    if 'supabase.co' in u: return await r.fulfill(json=None) if '/rpc/' in u else await r.fulfill(json=[]) if '/rest/v1/' in u else await r.fulfill(status=404, body='')
    if 'raw.githubusercontent.com' in u:
        f = REPO + u.split('/master/', 1)[1].split('?')[0]
        return await r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else await r.fulfill(status=404, body='')
    await r.abort()

async def main():
    bad = 0; seen = 0
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for name, vp, mob in (('phone', {'width': 390, 'height': 844}, True), ('computer', {'width': 1280, 'height': 900}, False)):
            ctx = await b.new_context(viewport=vp, is_mobile=mob, has_touch=mob)
            await ctx.route('**/*', handle)
            for path in PAGES:
                pg = await ctx.new_page(); await pg.goto(BASE + path); await pg.wait_for_timeout(3500)
                drawn = await pg.evaluate("document.querySelectorAll('[role=button],[role=link],a,button').length")
                await pg.evaluate(AXE); found = await pg.evaluate(RUN); seen += 1
                if drawn < 3: bad += 1; print(f'FAIL {name} {path}: the page did not draw ({drawn} things to press)')
                for v in found: bad += 1; print(f"FAIL {name} {path}: {v['id']} ({v['impact']}, {v['n']} place{'s' if v['n'] != 1 else ''}) e.g. {v['html']}")
                if drawn >= 3 and not found: print(f'PASS {name} {path}')
                await pg.close()
            await ctx.close()
        await b.close()
    print(f'{seen} page views, {bad} problem{"s" if bad != 1 else ""}')
    sys.exit(1 if bad else 0)
asyncio.run(main())
