# Scanner photo mode (14 Dec 2026): Photo → photo mode, card reading stops, the round button saves the camera's
# picture (computer: a download; phone: the share sheet with a JPEG file), counter + thumbnail, Scan cards → back.
# 15 Dec 2026: each photo is also read; the card found shows bottom-left and opens its versions and prices.
# Run: python3 tests-web/spa.py web-dist &  then  python3 tests-web/photo_mode_test.py   (needs /tmp/cam/cards.y4m from mk.py)
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
REPO = '/home/claude/or/'
out = []
def chk(n, ok):
    line = ('PASS' if ok is True else 'FAIL') + ' · ' + n + ('' if ok is True else ' ' + str(ok)[:300]); print(line, flush=True); out.append(line)

async def page(b, mobile):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=mobile, is_mobile=mobile, accept_downloads=True)
    init = "window.__scanDebug={reads:[],texts:[]};"
    if mobile:   # stand-in for the phone's share sheet: remember what was shared, then "Save Image"
        init += "window.__shared=[];navigator.canShare=o=>!!(o&&o.files&&o.files.length);navigator.share=async o=>{window.__shared.push(o.files.map(f=>({name:f.name,type:f.type,size:f.size})));};"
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

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=/tmp/cam/cards.y4m'])

        # ── computer ──
        ctx, pg, errs = await page(b, False)
        t = await pg.evaluate('document.body.innerText')
        chk('buttons: Library, Type it, Stack, Photo', all(x in t for x in ['Library', 'Type it', 'Stack', 'Photo']) or t[-300:])
        await pg.screenshot(path='/tmp/pm_0_scanner.png')
        await pg.get_by_label('Photo mode: take pictures that save to your camera roll').click(); await pg.wait_for_timeout(600)
        t = await pg.evaluate('document.body.innerText')
        chk('title Photo mode', 'Photo mode' in t or t[:200])
        chk('scan buttons hidden', 'Type it' not in t and 'Library' not in t or t[-300:])
        chk('computer status', 'save a picture of what the camera sees' in t or t)
        n0 = await pg.evaluate('window.__scanDebug.reads.length'); await pg.wait_for_timeout(2500)
        n1 = await pg.evaluate('window.__scanDebug.reads.length')
        chk('card reading stops in photo mode', n1 - n0 <= 1 or (n0, n1))
        await pg.screenshot(path='/tmp/pm_1_photo_mode.png')
        async with pg.expect_download() as dl:
            await pg.get_by_label('Take a photo', exact=True).click()
        d = await dl.value; path = '/tmp/pm_shot.jpg'; await d.save_as(path)
        head = open(path, 'rb').read(3)
        chk('download is a JPEG named OneMate …', (head[:2] == b'\xff\xd8' and re.match(r'OneMate \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.jpg$', d.suggested_filename) is not None) or (head, d.suggested_filename))
        from PIL import Image
        chk('full camera picture 360×640', Image.open(path).size == (360, 640) or Image.open(path).size)
        await pg.wait_for_timeout(400)
        chk('counter shows 1', await pg.get_by_label(re.compile(r'^1 photo saved to Downloads')).count() == 1 or (await pg.evaluate('document.body.innerText'))[-200:])
        async with pg.expect_download():
            await pg.get_by_label('Take a photo', exact=True).click()
        await pg.wait_for_timeout(400)
        chk('counter shows 2', await pg.get_by_label(re.compile(r'^2 photos saved to Downloads')).count() == 1)
        await pg.screenshot(path='/tmp/pm_2_after_shots.png')
        # each photo is also read (15 Dec 2026): shoot while a card is in the outline → its picture, number and price bottom-left
        mid = "()=>{const v=document.querySelector('video'),c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const g=c.getContext('2d');g.drawImage(v,0,0);return g.getImageData(c.width>>1,c.height>>1,1,1).data[0]}"
        async def wait_for(card):
            for _ in range(160):
                if (await pg.evaluate(mid) > 200) == card: return True
                await pg.wait_for_timeout(150)
            return False
        await wait_for(False)
        async with pg.expect_download():
            await pg.get_by_label('Take a photo', exact=True).click()
        await pg.wait_for_timeout(6000)
        t = await pg.evaluate('document.body.innerText')
        chk('photo of nothing: saved, no card read', ('No card number read' in t and await pg.get_by_label(re.compile(r'^Card read')).count() == 0) or t[-300:])
        chk('card in view', await wait_for(True)); await pg.wait_for_timeout(400)
        async with pg.expect_download():
            await pg.get_by_label('Take a photo', exact=True).click()
        prev = pg.get_by_label(re.compile(r'^Card read: OP10-0(04|11), .*4 photos saved to Downloads'))
        try: await prev.wait_for(timeout=20000); ok = True
        except Exception: ok = (await pg.evaluate('document.body.innerText'))[-300:]
        chk('photo of a card: card preview bottom-left', ok)
        if ok is True:
            box = await prev.bounding_box()
            chk('preview sits bottom-left', (box['x'] + box['width'] / 2 < 195 and box['y'] > 600) or box)
            t = await pg.evaluate('document.body.innerText')
            chk('status says it was read', ' read. Tap the card' in t or t[-300:])
            await pg.screenshot(path='/tmp/pm_5_card_read.png')
            await prev.click(); await pg.wait_for_timeout(700)
            t = await pg.evaluate('document.body.innerText')
            chk('tapping it opens versions and prices', ('Scan another' in t and 'Prices' in t) or t[-400:])
            await pg.screenshot(path='/tmp/pm_6_card_sheet.png')
            await pg.get_by_text('Scan another', exact=True).click(); await pg.wait_for_timeout(400)
            chk('back in photo mode after the sheet', 'Photo mode' in await pg.evaluate('document.body.innerText'))
        await pg.get_by_label('Leave photo mode and scan cards again').click(); await pg.wait_for_timeout(600)
        t = await pg.evaluate('document.body.innerText')
        chk('back to scanning', 'Scan a card' in t and 'Type it' in t or t[:300])
        n0 = await pg.evaluate('window.__scanDebug.reads.length'); await pg.wait_for_timeout(3000)
        n1 = await pg.evaluate('window.__scanDebug.reads.length')
        chk('card reading back on', n1 > n0 or (n0, n1, await pg.evaluate('document.body.innerText')))
        chk('no page errors (computer)', not errs or errs)
        await ctx.close()

        # ── phone ──
        ctx, pg, errs = await page(b, True)
        await pg.get_by_label('Photo mode: take pictures that save to your camera roll').click(); await pg.wait_for_timeout(600)
        t = await pg.evaluate('document.body.innerText')
        chk('phone status mentions Save Image', 'then Save Image' in t or t)
        await pg.get_by_label('Take a photo', exact=True).click(); await pg.wait_for_timeout(600)
        shared = await pg.evaluate('window.__shared')
        chk('share sheet gets one JPEG', (len(shared) == 1 and shared[0][0]['type'] == 'image/jpeg' and shared[0][0]['size'] > 1000 and shared[0][0]['name'].startswith('OneMate')) or shared)
        chk('phone counter 1', await pg.get_by_label(re.compile(r'^1 photo taken')).count() == 1)
        # the phone says the share sheet needs a fresh tap → "Save this photo?" sheet
        await pg.evaluate("()=>{navigator.share=async o=>{if(!window.__retry){window.__retry=1;throw new DOMException('no','NotAllowedError')} window.__shared.push(o.files.map(f=>({name:f.name,type:f.type,size:f.size})));}}")
        await pg.get_by_label('Take a photo', exact=True).click(); await pg.wait_for_timeout(600)
        t = await pg.evaluate('document.body.innerText')
        chk('fallback sheet', 'Save this photo?' in t or t[-300:])
        await pg.screenshot(path='/tmp/pm_3_phone_fallback.png')
        await pg.get_by_text('Save to Photos', exact=True).click(); await pg.wait_for_timeout(600)
        t = await pg.evaluate('document.body.innerText')
        chk('saved from the sheet', ('Save this photo?' not in t and len(await pg.evaluate('window.__shared')) == 2) or t[-300:])
        chk('phone counter 2', await pg.get_by_label(re.compile(r'^2 photos taken')).count() == 1)
        # cancelling the share sheet saves nothing
        await pg.evaluate("()=>{navigator.share=async()=>{throw new DOMException('x','AbortError')}}")
        await pg.get_by_label('Take a photo', exact=True).click(); await pg.wait_for_timeout(500)
        t = await pg.evaluate('document.body.innerText')
        chk('cancel: no sheet, still 2', 'Save this photo?' not in t and await pg.get_by_label(re.compile(r'^2 photos taken')).count() == 1)
        await pg.screenshot(path='/tmp/pm_4_phone.png')
        chk('no page errors (phone)', not errs or errs)
        await ctx.close(); await b.close()
    fails = [o for o in out if o.startswith('FAIL')]
    print(f'{len(out) - len(fails)}/{len(out)} passed'); sys.exit(1 if fails else 0)

asyncio.run(main())
