# First-load speed (1 Jan 2027): what the page does while its code arrives, and where the price files are kept.
#   python3 tests-web/spa.py web-dist &      then      python3 tests-web/load_speed_test.py [path to the repo]
# Signed out, Supabase stubbed empty, price files read from the repo. PASS/FAIL per check; exit 1 on any FAIL.
# These are checks of behaviour, not of time. For times: tests-web/load_time.py.
import asyncio, glob, json, os, sys
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = (sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..')).rstrip('/') + '/'
DIST = os.path.join(HERE, '..', 'web-dist')
BASE = 'http://localhost:8765'
SIX = ['market_catalog.json', 'ebay_comps.json', 'jp_catalog.json', 'ebay_checked_sold.json', 'jp_cardmarket.json', 'card_images.json']
res = []
def ok(name, cond, got=''): res.append((name, bool(cond), got))

def handler(log, files=True, hold=None):
    async def handle(r):
        u = r.request.url
        if 'localhost' in u:
            if hold and hold in u: await asyncio.sleep(2.5)           # the app's main code, arriving slowly
            log.append(u.split('localhost:8765')[1]); return await r.continue_()
        if 'supabase.co' in u: return await r.fulfill(json=None) if '/rpc/' in u else await r.fulfill(json=[]) if '/rest/v1/' in u else await r.fulfill(status=404, body='')
        if 'raw.githubusercontent.com' in u:
            name = u.split('/master/', 1)[1].split('?')[0]; log.append('file:' + name)
            f = REPO + name
            if not files: return await r.abort()                      # no connection to the price files
            return await r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else await r.fulfill(status=404, body='')
        await r.abort()
    return handle

SAVED = """async () => { const small = Object.keys(localStorage).filter(k => k.startsWith('cache:')), notes = Object.keys(localStorage).filter(k => k.startsWith('big:cache:'));
  const db = await new Promise((ok, no) => { const r = indexedDB.open('onemate-files'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const keys = db.objectStoreNames.contains('files') ? await new Promise(ok => { const q = db.transaction('files').objectStore('files').getAllKeys(); q.onsuccess = () => ok(q.result); }) : [];
  db.close();
  return { small, notes, db: keys, chars: Object.keys(localStorage).reduce((n, k) => n + k.length + localStorage.getItem(k).length, 0) }; }"""
tiles = lambda pg: pg.evaluate("document.querySelectorAll('a[href^=\"/card/t:\"]').length")

async def main():
    html = open(os.path.join(DIST, 'index.html')).read()
    # --- the page file itself
    ok('the page carries something to show before the code runs', '<div id="first"' in html and 'One Piece card prices in A$' in html)
    ok('the only code-file paths written in the page are its own three scripts (the update check reads them)', html.count('/_expo/static/js/web/') == 3, html.count('/_expo/static/js/web/'))
    ok('every page file has the same first lines (a card page, Market, the not-found page)', all('window.__early' in open(os.path.join(DIST, f)).read() for f in ('404.html', 'market.html', 'pro.html')))
    icon = glob.glob(os.path.join(DIST, 'assets', '**', 'Ionicons.*.ttf'), recursive=True)
    ok('the small icon font is the one shipped (under 100 KB, not the full 390 KB)', icon and all(os.path.getsize(f) < 100000 for f in icon), [os.path.getsize(f) for f in icon])

    async with async_playwright() as p:
        b = await p.chromium.launch()
        # --- a first visit, with the app's main code held back for 2.5 s
        log = []
        # no offline helper in this phone: it saves every code file again when it installs, which is not a second download by the page
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, service_workers='block')
        await ctx.route('**/*', handler(log, hold='/__common-'))
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(BASE + '/', wait_until='commit'); await pg.wait_for_timeout(1200)
        ok('while the code is still arriving: the name is on screen', await pg.evaluate("!!document.getElementById('first') && document.getElementById('first').getBoundingClientRect().height > 100 && document.body.innerText.includes('OneMate')"))
        early = [x for x in log if x.startswith('file:')]
        ok('…and all six price files have already been asked for', sorted(x[5:] for x in early) == sorted(SIX), early)
        pre = await pg.evaluate("[...document.querySelectorAll('link[rel=preload][as=script]')].map(l => l.getAttribute('href').split('/').pop().replace(/-[0-9a-f]{32}\\.js$/, ''))")
        ok('…and so has the code of the layouts and of Home', sorted(pre) == ['_layout', '_layout', 'index'], pre)
        for _ in range(60):
            if await tiles(pg) >= 4: break
            await pg.wait_for_timeout(250)
        await pg.wait_for_timeout(1500)
        ok('Home draws its cards', await tiles(pg) >= 4, await tiles(pg))
        ok('the name shown first is gone once the app has drawn', await pg.evaluate("!document.getElementById('first')"))
        asked = [x[5:] for x in log if x.startswith('file:')]
        ok('each price file was downloaded once, not twice', all(asked.count(n) == 1 for n in SIX), {n: asked.count(n) for n in SIX})
        chunks = [x.split('/')[-1] for x in log if '/_expo/static/js/web/' in x]
        ok('no code file was downloaded twice', len(chunks) == len(set(chunks)), [c for c in chunks if chunks.count(c) > 1])
        sv = await pg.evaluate(SAVED)
        ok('the price files are saved in the browser database', sorted(k[6:] for k in sv['db']) == sorted(SIX), sv['db'])
        ok('…and none of them in the small storage, which holds under 2,000 characters in all', not sv['small'] and sv['chars'] < 2000, (sv['small'], sv['chars']))
        ok('…with a "saved" note for each', len(sv['notes']) == 6, sv['notes'])
        ok('the page was not reloaded by the update check', '?v=' not in pg.url and not any('?v=' in x for x in log), pg.url)
        # the search index is made in bursts after a pause: searching straight away and a little later both work
        await pg.locator('a[href="/search"][role=tab]').tap(); await pg.wait_for_timeout(800)
        box = pg.locator('input').first; await box.fill('kid st02'); await pg.wait_for_timeout(1500)
        ok('search finds a card', 'ST02-001' in await pg.evaluate('document.body.innerText'))
        await pg.wait_for_timeout(5000); await box.fill('op09 shanks'); await pg.wait_for_timeout(1500)
        ok('search still finds cards once the index has been made in the background', 'OP09-004' in await pg.evaluate('document.body.innerText'))
        ok('no errors on the first visit', not errs, errs[:2]); await pg.close()

        # --- the same phone comes back, with no connection to the price files
        log2 = []
        await ctx.unroute('**/*'); await ctx.route('**/*', handler(log2, files=False))
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(BASE + '/'); await pg.wait_for_timeout(4000)
        ok('coming back with no connection to the price files: Home still draws its cards from the saved copy', await tiles(pg) >= 4, await tiles(pg))
        ok('…and nothing was asked for early, because the files are saved', await pg.evaluate("Object.keys(window.__early || {}).length === 0"))
        ok('no errors on the second visit', not errs, errs[:2]); await pg.close(); await ctx.close()

        # --- a phone that saved its prices the old way (in the small storage) before this update
        log3 = []
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        await ctx.route('**/*', handler(log3, files=False))
        old = {n: open(REPO + n, encoding='utf-8').read() for n in SIX}
        await ctx.add_init_script('if (!localStorage.getItem("seeded")) { localStorage.setItem("seeded", "1"); const f = ' + json.dumps(old) + '; for (const n in f) localStorage.setItem("cache:" + n, f[n]); }')
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(BASE + '/'); await pg.wait_for_timeout(5000)
        ok('prices saved the old way still show (no connection needed)', await tiles(pg) >= 4, await tiles(pg))
        sv = await pg.evaluate(SAVED)
        ok('…and have been moved into the database and cleared from the small storage', sorted(k[6:] for k in sv['db']) == sorted(SIX) and not sv['small'], (sv['db'], sv['small']))
        ok('no errors on the moved phone', not errs, errs[:2]); await pg.close(); await ctx.close()

        # --- a card page opened straight from a link
        log4 = []
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        await ctx.route('**/*', handler(log4))
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto(BASE + '/card/t:415183'); await pg.wait_for_timeout(4000)
        pre = await pg.evaluate("[...document.querySelectorAll('link[rel=preload][as=script]')].map(l => l.getAttribute('href').split('/').pop().replace(/-[0-9a-f]{32}\\.js$/, ''))")
        ok('a card link asks for the card page\'s code early', '[k]' in pre, pre)
        ok('the card page draws, with its name as the page heading', await pg.evaluate("[...document.querySelectorAll('h1')].some(h => /Kid/.test(h.innerText))") and 'ST02-001' in await pg.evaluate('document.body.innerText'))
        ok('no empty heading in the top bar', await pg.evaluate("[...document.querySelectorAll('h1,h2,[role=heading]')].every(h => h.innerText.trim().length > 0)"))
        ok('no errors on the card page', not errs, errs[:2]); await pg.close(); await ctx.close()
        await b.close()

    for name, good, got in res: print(('PASS ' if good else 'FAIL ') + name + ('' if good or got == '' else f'   got: {str(got)[:300]}'))
    print(f'{sum(1 for r in res if r[1])}/{len(res)} passed')
    sys.exit(0 if all(r[1] for r in res) else 1)
asyncio.run(main())
