# The offline copy and page addresses (25 Dec 2026). Serve web-dist with spa.py first.  python tests-web/offline_pages_test.py
#   - the privacy policy and terms open as themselves once the app is saved on the phone, and never replace the app
#   - a phone whose saved copy is already the privacy policy gets the app back
#   - pages with a fixed address have a file and a name of their own; a wrong address gets our own page
import asyncio, sys
from playwright.async_api import async_playwright
B = 'http://localhost:8765'
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 860})
        async def see(path, wait=4000):
            pg = await ctx.new_page(); await pg.goto(B + path); await pg.wait_for_timeout(wait)
            out = (await pg.title(), await pg.evaluate('document.body.innerText'), pg.url); await pg.close(); return out
        await see('/')
        for path, h in (('/privacy.html', 'Privacy policy'), ('/terms.html', 'Terms of use')):
            t, x, _ = await see(path, 1500); check(t.startswith(h) and 'Last updated' in x, f'{path} opens as itself with the app saved')
            t, x, _ = await see('/'); check('Know what your cards are worth' in x, f'the app still opens after {path}')
        # a phone spoiled by the old version: its saved app is the privacy policy, then this version installs
        pg = await ctx.new_page(); await pg.goto(B + '/terms.html')
        await pg.evaluate("""async () => { const c = await caches.open('opm-v1'); await c.put(location.origin + '/', await fetch('/privacy.html?check=1'));
          await (await navigator.serviceWorker.getRegistration()).unregister(); }""")
        await pg.close(); await see('/')                   # no worker in charge: the app comes from the site and installs it again
        t, x, _ = await see('/'); check('Know what your cards are worth' in x, 'a spoiled saved copy is dropped')
        await ctx.set_offline(True)
        for path, want in (('/', 'OneMate'), ('/privacy.html', 'Privacy policy')):
            pg = await ctx.new_page()
            try: await pg.goto(B + path); await pg.wait_for_timeout(2500); check(want in await pg.evaluate('document.body.innerText'), f'{path} opens without signal')
            except Exception as e: check(False, f'{path} without signal: {e}')
            await pg.close()
        await ctx.set_offline(False)
        for path, name in (('/pro', 'OneMate Pro'), ('/market', 'Market · OneMate'), ('/market?tab=decks', 'Winning decks · OneMate'), ('/', 'OneMate')):   # 30 Dec 2026: Market's tabs name the page
            t, _, _ = await see(path, 2500); check(t == name, f'{path} is called {t!r}')
        t, x, _ = await see('/nope'); check('That page isn’t here' in x and 'Unmatched' not in x, 'a wrong address gets our own page')
        _, x, _ = await see('/_sitemap'); check('That page isn’t here' in x, 'the router’s own list of pages is off')
        await b.close()
    print('ALL OK' if not fails else f'{len(fails)} FAILED'); sys.exit(bool(fails))
asyncio.run(main())
