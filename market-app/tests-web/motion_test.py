# The movement added on 3 Jan 2027: each thing moves when it should, lands where it should, and none of it under
# "reduce motion". Needs the built site on :8765 (tests-web/spa.py) and the stand-in account (standin.py).
import asyncio, re, sys
import standin as h
from playwright.async_api import async_playwright

bad = []
def ok(name, yes, more=''):
    print(('ok   ' if yes else 'FAIL ') + name + (f' · {more}' if more != '' else ''))
    if not yes: bad.append(name)

# notes every view transition (with where the card's picture was and landed), element animation and dropped picture
SPY = """() => { const L = window.__m = { vt: [], anim: [], drop: 0, nudge: 0 };
  const sv = document.startViewTransition && document.startViewTransition.bind(document);
  if (sv) document.startViewTransition = f => { const r = { flip: null, land: null, path: location.pathname }; L.vt.push(r);
    const t = sv(async () => { await f(); const e = [...document.querySelectorAll('*')].find(x => x.style && x.style.viewTransitionName === 'om-card'); r.land = e ? [e.getAttribute('data-art'), e.hasAttribute('data-hero'), Math.round(e.getBoundingClientRect().width)] : null; r.flip = document.documentElement.hasAttribute('data-flip'); });
    t.finished.then(() => { r.done = true; }, () => { r.done = true; }); return t; };
  const an = Element.prototype.animate;
  Element.prototype.animate = function (k, o) { L.anim.push([this.getAttribute('data-collect') || this.hasAttribute('data-drop') && 'drop' || this.tagName, JSON.stringify(k).slice(0, 90), (o && o.duration) || o]); if (this.hasAttribute('data-drop')) L.drop++; if (this.hasAttribute('data-collect')) L.nudge++; return an.call(this, k, o); }; }"""
PATHS = "() => [...document.querySelectorAll('svg path')].map(p => p.getAttribute('d') || '').filter(d => d.length > 60).map(d => d.length + ':' + d.slice(0, 60))"

async def tap_text(pg, role, name): await pg.get_by_role(role, name=name).first.click()

async def run(p, w, calm=False):
    tag = f"{w}{' calm' if calm else ''}"
    b, pg = await h.ctx(p, w, 844 if w < 700 else 900, member=True)
    if calm: await pg.emulate_media(reduced_motion='reduce')
    await h.go(pg, '/', 3000)
    await pg.evaluate(SPY)
    # 1W / 1M: the line bends, the raised part slides
    frames = []
    await pg.get_by_role('tab', name='1W').click()
    for _ in range(9):
        frames.append((await pg.evaluate(PATHS))[1:2]); await pg.wait_for_timeout(35)
    await pg.wait_for_timeout(500)
    end = (await pg.evaluate(PATHS))[1:2]
    mid = len({str(f) for f in frames})
    ok(f'{tag} · chart bends', (mid >= 4) if not calm else (mid <= 2), f'{mid} shapes')
    th = await pg.evaluate("() => { const t = document.querySelector('[data-testid=seg-thumb]'), on = [...document.querySelectorAll('[role=tab][aria-selected=true]')].find(e => e.innerText === '1W'); const a = t.getBoundingClientRect(), b = on.getBoundingClientRect(); return [Math.round(a.x - b.x), Math.round(a.width - b.width), getComputedStyle(t).transitionDuration]; }")
    ok(f'{tag} · switch lands on the choice', abs(th[0]) <= 1 and abs(th[1]) <= 1, str(th))
    ok(f'{tag} · switch slides', ('0.26s' in th[2]) != calm, th[2])
    # a section fades in the second time you go to it
    await pg.evaluate("() => { window.__m.anim.length = 0; }")
    if w < 700:
        for n in ('Market', 'Home', 'Market'):
            await pg.get_by_role('tab', name=n, exact=True).first.click(); await pg.wait_for_timeout(700)
        n = await pg.evaluate("() => window.__m.anim.filter(a => /0\\.15/.test(a[1])).length")
        ok(f'{tag} · sections fade', (n >= 1) != calm, n)
    # open a card from a list, then back: the picture goes and comes home
    await pg.evaluate("() => { const e = document.querySelector('main'); }")
    await pg.goto(h.BASE + '/search') if hasattr(h, 'BASE') else await h.go(pg, '/search', 2500)
    await pg.wait_for_timeout(2500); await pg.evaluate(SPY)
    art = pg.locator('[data-art^="t:"]:visible').first
    k = await art.get_attribute('data-art'); w0 = round((await art.bounding_box())['width'])
    await art.click(); await pg.wait_for_timeout(1400)
    await pg.get_by_role('link', name='Go back').last.click() if await pg.get_by_role('link', name='Go back').count() else await pg.keyboard.press('Escape')
    await pg.wait_for_timeout(1200)
    vt = await pg.evaluate('() => window.__m.vt')
    path = await pg.evaluate('() => location.pathname')
    if calm: ok(f'{tag} · no travelling', len(vt) == 0 and path == '/search', f'{len(vt)} {path}')
    else:
        ok(f'{tag} · opens with the picture', len(vt) >= 1 and vt[0]['land'] and vt[0]['land'][1], str(vt[:1]))
        ok(f'{tag} · back to the same small picture', len(vt) == 2 and vt[1]['land'] and vt[1]['land'][0] == k and vt[1]['land'][2] == w0 and not vt[1]['land'][1], str(vt[1:]))
        ok(f'{tag} · back on the list', path == '/search', path)
    await pg.evaluate(SPY)
    # watch: the star pops once
    c0 = next(o['card'] for o in h.OWN if str(o.get('card', '')).startswith('t:') and o['card'] not in h_favs)
    await h.go(pg, '/card/' + c0, 2600); await pg.evaluate(SPY)
    await pg.get_by_role('button', name='Watch this card').click(); await pg.wait_for_timeout(700)
    n = await pg.evaluate("() => window.__m.anim.filter(a => /rotate/.test(a[1])).length")
    ok(f'{tag} · star', True if calm and n == 0 else n == 1, n)
    # versions: a melt, landing on the new card's big picture, and the address changes
    v = pg.locator('a[href^="/card/"]:visible').first
    to = await v.get_attribute('href'); await v.click(); await pg.wait_for_timeout(1300)
    vt = await pg.evaluate('() => window.__m.vt'); now = await pg.evaluate('() => location.pathname')
    ok(f'{tag} · version flips', now == to and ((len(vt) == 1 and vt[0]['flip']) if not calm else not vt), f'{now} {vt}')
    lights = await pg.evaluate("() => [...document.querySelectorAll('[data-testid=art-light]')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.querySelectorAll('img').length)")
    ok(f'{tag} · one glow left', all(x == 1 for x in lights), str(lights))
    # adding a card: it drops into the collection and the tab nudges
    await pg.get_by_role('button', name=re.compile('^.?.?Add (to collection|another)')).first.click(); await pg.wait_for_timeout(1500)
    await pg.evaluate("() => { window.__m.vt.length = 0; window.__m.drop = 0; window.__m.nudge = 0; }")
    await pg.get_by_role('button', name='Add to my collection').last.click() if await pg.get_by_role('button', name='Add to my collection').count() else await pg.keyboard.press('Control+s')
    await pg.wait_for_timeout(1700)
    m = await pg.evaluate("() => [window.__m.drop, window.__m.nudge, window.__m.vt.length, document.querySelectorAll('[data-drop]').length, location.pathname]")
    ok(f'{tag} · card drops in, tab nudges, nothing left behind', (m[0] >= 1 and m[1] == 1 and m[2] == 0 and m[3] == 0) if not calm else m[:4] == [0, 0, 0, 0], str(m))
    # folding: Prize events on Promos
    await h.go(pg, '/market?tab=promos', 2600)
    row = pg.get_by_role('button', name='Release Event').first
    if await row.count():
        hs = []
        box = "() => Math.round([...document.querySelectorAll('main *')].filter(e => e.scrollHeight > e.clientHeight + 80 && e.clientHeight > 400).map(e => e.scrollHeight).pop() || 0)"
        h0 = await pg.evaluate(box); await row.click()
        for _ in range(8): hs.append(await pg.evaluate(box)); await pg.wait_for_timeout(35)
        await pg.wait_for_timeout(350); h1 = await pg.evaluate(box)
        steps = len({x for x in hs if h0 < x < h1})
        ok(f'{tag} · unfolds', h1 > h0 and ((steps >= 2) if not calm else steps == 0), f'{h0} {hs} {h1}')
        await row.click(); await pg.wait_for_timeout(500)
        ok(f'{tag} · folds back to the same height', await pg.evaluate(box) == h0)
    # the collection groups fold too, and come back whole
    await h.go(pg, '/portfolio', 2600)
    if w < 700:
        g = pg.locator('[aria-expanded=true]:visible').first
        n0 = await pg.locator('[data-art]:visible').count(); await g.click(); await pg.wait_for_timeout(600)
        n1 = await pg.locator('[data-art]:visible').count(); await pg.locator('[aria-expanded=false]:visible').first.click(); await pg.wait_for_timeout(600)
        ok(f'{tag} · group folds and returns', n1 < n0 and await pg.locator('[data-art]:visible').count() == n0, f'{n0} {n1}')
    o = await pg.evaluate('document.documentElement.scrollWidth - innerWidth')
    ok(f'{tag} · no errors, no sideways scroll', not pg.errs and o <= 0, f'{pg.errs[:3]} {o}')
    await b.close()

async def finger(p):
    # a sideways drag leans the card; an up-and-down one scrolls the page; a tap still opens the big picture
    b, pg = await h.ctx(p, 390, 844, member=True)
    c0 = next(o['card'] for o in h.OWN if str(o.get('card', '')).startswith('t:'))
    await h.go(pg, '/card/' + c0, 2600)
    touch = "([t, x, y]) => { const e = document.querySelector('[data-hero]'); e.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })); }"
    st = "() => { const e = document.querySelector('[data-hero]'); return [e.style.transform, e.style.touchAction, e.hasAttribute('data-tilt')]; }"
    fine = await pg.evaluate("() => matchMedia('(hover:hover) and (pointer:fine)').matches")
    if fine: print('skip  finger: this browser has a mouse'); await b.close(); return
    bx = await pg.locator('[data-hero]').first.bounding_box(); x, y = bx['x'] + 60, bx['y'] + 120
    await pg.evaluate(touch, ['pointerdown', x, y]); await pg.wait_for_timeout(60)
    a = await pg.evaluate(st); await pg.evaluate(touch, ['pointermove', x + 60, y]); await pg.wait_for_timeout(80); m = await pg.evaluate(st)
    await pg.evaluate(touch, ['pointerup', x + 60, y]); await pg.wait_for_timeout(60); z = await pg.evaluate(st)
    ok('finger · leans only once dragged, then settles', a[0] == '' and 'rotate' in m[0] and z[0] == '' and m[1] == 'pan-y', f'{a} {m} {z}')
    await b.close()

async def main():
    global h_favs
    h.OWN = h.owned()
    h_favs = {f.get('card') for f in (getattr(h, 'FAVS', None) or [])}
    async with async_playwright() as p:
        only = sys.argv[1:]
        for w, calm in ((390, False), (1440, False), (390, True)):
            if not only or str(w) in only: await run(p, w, calm)
        await finger(p)
    print('ALL OK' if not bad else f'{len(bad)} FAILED: ' + '; '.join(bad)); sys.exit(1 if bad else 0)
asyncio.run(main())
