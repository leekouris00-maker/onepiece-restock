# Scanner › Library (15 Dec 2026): pick a picture you already have and the card in it is read.
# The bug this guards: scan.jsx imported React Native's Image, so `new Image()` in the Library code failed with
# "Object is not a constructor (evaluating 'new o.default')" and stayed on the status line.
# Also: a picture with no card, a file that isn't a picture (a short message, the status line stays normal),
# the camera coming back after the phone stopped it, and the wording for "no camera".
# Run: python3 tests-web/spa.py web-dist &  then  python3 tests-web/library_test.py   (needs /tmp/cam/cards.y4m from mk.py)
import asyncio, os, sys
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw, ImageFont
REPO = '/home/claude/or/'
out = []
def chk(n, ok):
    line = ('PASS' if ok is True else 'FAIL') + ' · ' + n + ('' if ok is True else ' ' + str(ok)[:300]); print(line, flush=True); out.append(line)

def card(path, num, name, size=(1200, 1676)):       # a phone photo of one card, filling the picture
    W, H = size; im = Image.new('RGB', size, (245, 245, 240)); d = ImageDraw.Draw(im)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 76)
    fn = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 64)
    if name: d.text((70, H - 250), name, font=fn, fill=(10, 10, 10))
    if num: d.text((W - d.textlength(num, font=f) - 70, H - 130), num, font=f, fill=(0, 0, 0))
    im.save(path, quality=90)

async def page(b, camera=True):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    init = "window.__scanDebug={reads:[],texts:[],noStop:true};"   # noStop: the live camera reads but never opens a card, so only Library does
    if not camera: init += "navigator.mediaDevices.getUserMedia=()=>Promise.reject(Object.assign(new Error('x'),{name:'NotFoundError'}));"
    await ctx.add_init_script(init)
    async def h(r):
        u = r.request.url
        if 'localhost' in u or '127.0.0.1' in u: return await r.continue_()
        if 'raw.githubusercontent.com' in u:
            f = REPO + u.split('/master/', 1)[1].split('?')[0]
            return await (r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else r.fulfill(status=404, body=''))
        if '/rest/v1/' in u or '/rpc/' in u: return await r.fulfill(json=[] if '/rest/v1/' in u else None)
        return await r.abort()
    await ctx.route('**/*', h)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('http://localhost:8765/scan'); await pg.wait_for_timeout(4000)
    t = await pg.evaluate('document.body.innerText')
    if 'Skip' in t: await pg.get_by_text('Skip', exact=True).click(); await pg.wait_for_timeout(400)
    return ctx, pg, errs

text = lambda pg: pg.evaluate('document.body.innerText')

async def main():
    card('/tmp/lib_card.jpg', 'OP10-011', 'Tony Tony.Chopper')
    card('/tmp/lib_blank.jpg', '', '')
    open('/tmp/lib_bad.jpg', 'wb').write(b'not a picture at all')
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=/tmp/cam/cards.y4m'])
        ctx, pg, errs = await page(b)
        inp = pg.locator('input[type=file]')
        chk('Library button is there', await pg.get_by_label('Read a card from a photo you already have').count() == 1)

        # a picture of a card → its versions and prices
        await inp.set_input_files('/tmp/lib_card.jpg')
        try: await pg.get_by_text('Scan another').wait_for(timeout=60000)
        except Exception: pass
        t = await text(pg)
        chk('card picture read: OP10-011 shown', ('OP10-011' in t and 'Scan another' in t and 'version' in t) or t[-400:])
        chk('no "not a constructor" error', 'constructor' not in t or t[-300:])
        await pg.screenshot(path='/tmp/lib_1_card.png')
        await pg.get_by_text('Scan another').click(); await pg.wait_for_timeout(400)

        # a picture with no card in it → says so
        await inp.set_input_files('/tmp/lib_blank.jpg')
        try: await pg.get_by_text('Couldn\'t find a card number').wait_for(timeout=60000)
        except Exception: pass
        t = await text(pg)
        chk('no card in the picture: says so', "Couldn't find a card number" in t or t[-300:])
        await pg.get_by_text('Scan another').click(); await pg.wait_for_timeout(400)

        # a file that isn't a picture → a short message, and the status line is back to normal afterwards
        await inp.set_input_files('/tmp/lib_bad.jpg'); await pg.wait_for_timeout(1500)
        t = await text(pg)
        chk('bad file: plain message', 'couldn’t be opened' in t or t[-300:])
        await pg.screenshot(path='/tmp/lib_2_bad.png')
        await pg.wait_for_timeout(6000)
        t = await text(pg)
        chk('status line back to normal after the message', ('couldn’t be opened' not in t and any(x in t for x in ['Fill the outline', 'Reading…', 'Still looking'])) or t[-300:])

        # the same picture can be picked twice in a row (the input is cleared)
        await inp.set_input_files('/tmp/lib_card.jpg')
        try: await pg.get_by_text('Scan another').wait_for(timeout=60000)
        except Exception: pass
        chk('same picture again works', 'OP10-011' in await text(pg))
        n0 = await pg.evaluate('window.__scanDebug.reads.length')      # reading is paused while the sheet is open
        await pg.evaluate('window.__scanDebug.noStop=false')
        await pg.get_by_text('Scan another').click(); await pg.wait_for_timeout(400)

        # live scanning still works afterwards (the reader's settings weren't left wrong)
        ok = False
        for _ in range(60):
            await pg.wait_for_timeout(500)
            if 'Scan another' in await text(pg): ok = True; break
        n1 = await pg.evaluate('window.__scanDebug.reads.length')
        chk('camera reading carries on and finds a card', (ok and n1 > n0) or (n0, n1, (await text(pg))[-200:]))
        if ok: await pg.get_by_text('Scan another').click(); await pg.wait_for_timeout(300)

        # the phone stopped the camera while the page was away: it starts again on coming back
        await pg.evaluate("document.querySelector('video').srcObject.getTracks().forEach(t=>t.stop())")
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(2500)
        st = await pg.evaluate("(()=>{const v=document.querySelector('video'),t=v.srcObject&&v.srcObject.getVideoTracks()[0];return [t&&t.readyState,v.paused]})()")
        chk('camera restarts after being stopped', st == ['live', False] or st)
        # paused only (the usual case after the share sheet): played again
        await pg.evaluate("document.querySelector('video').pause()")
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(800)
        chk('paused picture plays again', await pg.evaluate("document.querySelector('video').paused") is False)
        chk('no page errors', not errs or errs)
        await ctx.close()

        # no camera: the tip names the right button, and Library still reads a picture
        ctx, pg, errs = await page(b, camera=False)
        t = await text(pg)
        chk('no camera: says to use Library', 'No camera here. Use Library or type the number below.' in t or t[-300:])
        await pg.locator('input[type=file]').set_input_files('/tmp/lib_card.jpg')
        try: await pg.get_by_text('Scan another').wait_for(timeout=60000)
        except Exception: pass
        chk('no camera: Library still reads the card', 'OP10-011' in await text(pg))
        chk('no page errors (no camera)', not errs or errs)
        await ctx.close(); await b.close()
    bad = [l for l in out if l.startswith('FAIL')]
    print(f'{len(out) - len(bad)}/{len(out)}'); sys.exit(1 if bad else 0)
asyncio.run(main())
