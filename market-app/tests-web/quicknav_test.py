# Browser check of the scroll-up section bar (19 Dec 2026, src/quicknav.jsx): on a page opened over the tabs, scrolling
# up slides the five sections in from the bottom; scrolling down or waiting hides them; tapping Home goes home.
# Not on the tab pages themselves (their own bar is there), and not on a computer.
# Supabase and raw GitHub files are stubbed. Usage: python tests-web/spa.py web-dist &  then  python tests-web/quicknav_test.py OUTDIR
import asyncio, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
ok = bad = 0
def check(what, cond, got=''):
    global ok, bad
    ok += bool(cond); bad += not cond
    print(('ok  ' if cond else 'FAIL') + ' ' + what + ('' if cond else f' (got {got})'))

BAR = "(() => { const b=document.querySelector('[data-testid=quicknav]'); if(!b) return null; const r=b.getBoundingClientRect(), s=getComputedStyle(b); return { top: Math.round(r.top), h: innerHeight, opacity: +s.opacity, events: s.pointerEvents, text: b.innerText.replace(/[^A-Za-z]+/g,' ').trim() }; })()"
# the page's tallest vertical scroller, scrolled by dy the way a finger would (several small steps)
SCROLL = """async dy => { let best=null; for (const e of document.querySelectorAll('*')) { const m=e.scrollHeight-e.clientHeight; if (m>200 && getComputedStyle(e).overflowY!=='visible' && e.getBoundingClientRect().height>200 && (!best || m>best.scrollHeight-best.clientHeight)) best=e; }
  if (!best) return null; for (let i=0;i<8;i++) { best.scrollTop += dy/8; await new Promise(r=>setTimeout(r,30)); } return best.scrollTop; }"""
async def shown(pg):
    b = await pg.evaluate(BAR)
    return bool(b) and b['opacity'] > 0.95 and b['top'] < b['h'] - 40 and b['events'] != 'none'
async def hidden(pg):
    b = await pg.evaluate(BAR)
    return b is None or (b['opacity'] < 0.05 and b['events'] == 'none')

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        async def page(w, h):
            ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=w < 600)
            async def sb(route):
                u = route.request.url
                if '/rpc/' in u: return await route.fulfill(json=None)
                if '/rest/v1/' in u: return await route.fulfill(json=[])
                return await route.fulfill(status=404, body='')
            async def raw(route):
                f = REPO + route.request.url.split('/master/', 1)[1].split('?')[0]
                if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
                return await route.fulfill(status=404, body='')
            async def route(r):
                u = r.request.url
                if 'localhost' in u: return await r.continue_()
                if 'supabase.co' in u: return await sb(r)
                if 'raw.githubusercontent.com' in u: return await raw(r)
                return await r.fulfill(status=404, body='')
            await ctx.route('**/*', route)
            pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            return ctx, pg, errs
        # ---- phone
        ctx, pg, errs = await page(390, 844)
        await pg.goto('http://localhost:8765/help'); await pg.wait_for_timeout(2500)
        check('phone, All functions: nothing shown before any scroll', await hidden(pg), await pg.evaluate(BAR))
        y = await pg.evaluate(SCROLL, 600); await pg.wait_for_timeout(400)
        check('the page scrolls', y and y > 300, y)
        check('scrolling down shows nothing', await hidden(pg), await pg.evaluate(BAR))
        await pg.evaluate(SCROLL, -10); await pg.wait_for_timeout(400)
        check('a nudge up (10 px) is not enough', await hidden(pg), await pg.evaluate(BAR))
        await pg.evaluate(SCROLL, -120); await pg.wait_for_timeout(500)
        bar = await pg.evaluate(BAR)
        check('scrolling up slides the sections in', await shown(pg), bar)
        check('all five sections are on it', bar and bar['text'] == 'Home Search Market Collection Profile', bar and bar['text'])
        await pg.screenshot(path=f'{OUT}/quicknav-shown.png')
        await pg.evaluate(SCROLL, 200); await pg.wait_for_timeout(500)
        check('scrolling down again slides them away', await hidden(pg), await pg.evaluate(BAR))
        await pg.evaluate(SCROLL, -120); await pg.wait_for_timeout(500)
        check('up again: back', await shown(pg), await pg.evaluate(BAR))
        await pg.wait_for_timeout(4400)
        check('left alone for 4 seconds: gone', await hidden(pg), await pg.evaluate(BAR))
        await pg.evaluate(SCROLL, -120); await pg.wait_for_timeout(500)
        await pg.locator('[data-testid=quicknav] [role=tab]', has_text='Home').click(); await pg.wait_for_timeout(1500)
        path = await pg.evaluate('location.pathname')
        check('tapping Home goes to Home', path == '/', path)
        check('and the bar is not on the tab pages', await pg.evaluate(BAR) is None, await pg.evaluate(BAR))
        tabs = await pg.evaluate("[...document.querySelectorAll('[role=tab]')].filter(e => e.getBoundingClientRect().height > 0).map(e => e.innerText.replace(/[^A-Za-z]+/g,' ').trim()).join(' ')")
        check('the usual bottom bar is there instead', tabs == 'Home Search Market Collection Profile', tabs)
        # a page opened from a tab, then Market from the bar
        await pg.goto('http://localhost:8765/pro'); await pg.wait_for_timeout(2000)
        await pg.evaluate(SCROLL, 400); await pg.wait_for_timeout(300); await pg.evaluate(SCROLL, -150); await pg.wait_for_timeout(500)
        check('the Pro page: shows on scroll up', await shown(pg), await pg.evaluate(BAR))
        await pg.locator('[data-testid=quicknav] [role=tab]', has_text='Market').click(); await pg.wait_for_timeout(1500)
        path = await pg.evaluate('location.pathname')
        check('tapping Market goes to Market', path == '/market', path)
        # a sideways row must not count as scrolling up
        await pg.goto('http://localhost:8765/help'); await pg.wait_for_timeout(2000)
        await pg.evaluate("(() => { const d=document.createElement('div'); d.id='side'; d.style.cssText='position:fixed;top:80px;left:0;width:300px;height:60px;overflow:auto;white-space:nowrap'; d.innerHTML='<div style=\"width:2000px;height:400px\">x</div>'; document.body.appendChild(d); })()")
        await pg.evaluate("(async () => { const d=document.getElementById('side'); d.scrollTop=300; await new Promise(r=>setTimeout(r,80)); for (let i=0;i<6;i++) { d.scrollLeft+=50; await new Promise(r=>setTimeout(r,30)); } })()"); await pg.wait_for_timeout(300)
        check('a sideways scroll shows nothing', await hidden(pg), await pg.evaluate(BAR))
        check('phone: no page errors', not errs, errs[:2])
        await ctx.close()
        # ---- the scanner and a computer: never
        ctx, pg, errs = await page(390, 844)
        await pg.goto('http://localhost:8765/scan'); await pg.wait_for_timeout(2000)
        check('not on the scanner', await pg.evaluate(BAR) is None, await pg.evaluate(BAR))
        await ctx.close()
        ctx, pg, errs = await page(1280, 900)
        await pg.goto('http://localhost:8765/help'); await pg.wait_for_timeout(2500)
        await pg.evaluate(SCROLL, 600); await pg.wait_for_timeout(300); await pg.evaluate(SCROLL, -200); await pg.wait_for_timeout(500)
        check('not on a computer', await pg.evaluate(BAR) is None, await pg.evaluate(BAR))
        check('computer: no page errors', not errs, errs[:2])
        await b.close()
    print(f'{ok} ok, {bad} failed')
    sys.exit(1 if bad else 0)

asyncio.run(main())
