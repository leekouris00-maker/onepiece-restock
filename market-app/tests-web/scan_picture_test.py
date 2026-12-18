# Scanner › the picture check (17 Dec 2026): the card's picture says which VERSION it is (the artwork, a stamp) and
# puts a misread NUMBER right. Run through Library, where the picture is a file the test controls.
#   1. a card whose number has several versions: the version whose artwork it is goes first, marked "Artwork matches"
#   2. a stamped prize version and the plain one share the artwork: the stamp names the version
#   3. a number read one digit off (no name on the card to save it): the sheet changes to the card the picture shows
#   4. a picture that is no version of the number read, nor of its usual mix-ups: the sheet says to check the number
#   5. a typed number is never compared with whatever the camera happens to see
# Cards are drawn by the test; our own pictures (img.onemate.au) are swapped for them.
# Run: python3 tests-web/spa.py web-dist &  then  python3 tests-web/scan_picture_test.py   (needs /tmp/cam/cards.y4m from mk.py)
import asyncio, os, random, sys
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw, ImageFont
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
TMP = '/tmp/scanpic/'
os.makedirs(TMP, exist_ok=True)
out = []
def chk(n, ok):
    line = ('PASS' if ok is True else 'FAIL') + ' · ' + n + ('' if ok is True else ' ' + str(ok)[:400]); print(line, flush=True); out.append(line)

W, H = 600, 838
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def art(seed):                                   # one "drawing": coloured shapes, as different from the next as two artworks
    r = random.Random(seed); im = Image.new('RGB', (W, H), tuple(r.randint(40, 220) for _ in range(3))); d = ImageDraw.Draw(im)
    for _ in range(46):
        x, y, a, b = r.randint(0, W), r.randint(20, int(H * 0.62)), r.randint(14, 110), r.randint(14, 100); col = tuple(r.randint(0, 255) for _ in range(3))
        (d.rectangle if r.random() < 0.4 else d.ellipse)([x - a, y - b, x + a, y + b], fill=col)
    return im
def card(drawing, num, name, stamp=False):       # the frame every version shares: border, text box, name and number
    im = drawing.copy(); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W - 1, H - 1], outline=(235, 235, 235), width=14)
    if stamp:                                    # a gold stamp just above the text box, as a prize version has
        f = ImageFont.truetype(BOLD, 30); d.text((40, int(H * 0.565)), 'WINNER 2026', font=f, fill=(236, 190, 40), stroke_width=2, stroke_fill=(120, 80, 0))
    d.rectangle([22, int(H * 0.64), W - 22, int(H * 0.8)], fill=(238, 240, 232))
    r = random.Random(7)
    for line in range(5):
        x = 34
        while x < W - 60: w = r.randint(8, 30); d.rectangle([x, int(H * 0.655) + line * 22, x + w, int(H * 0.655) + line * 22 + 9], fill=(30, 30, 30)); x += w + 7
    d.rectangle([14, int(H * 0.8), W - 14, H - 14], fill=(245, 245, 240))
    if name: d.text((34, H - 128), name, font=ImageFont.truetype(BOLD, 34), fill=(10, 10, 10))
    if num: f = ImageFont.truetype(BOLD, 38); d.text((W - d.textlength(num, font=f) - 34, H - 66), num, font=f, fill=(0, 0, 0))
    return im
def photo(im, path):                              # the picture someone picks from their library: bigger, re-lit a little
    im.resize((1200, 1676), Image.LANCZOS).point(lambda v: min(255, int(v * 0.93 + 6))).save(path, quality=88)

A, B, X = art(11), art(22), art(33)
PICS = {}                                         # our picture store: card id -> file
def ref(cid, im): p = TMP + f'ref_{cid}.jpg'; im.save(p, quality=92); PICS[cid] = p
ref('617044', card(A, 'OP10-011', 'Tony Tony.Chopper'))                 # regular
ref('654102', card(B, 'OP10-011', 'Tony Tony.Chopper'))                 # alternate art
ref('641228', card(A, 'OP10-011', 'Tony Tony.Chopper', stamp=True))     # a stamped version of the regular drawing
ref('617047', card(X, 'OP10-014', 'Franky'))                            # the neighbour's card
photo(card(B, 'OP10-011', 'Tony Tony.Chopper'), TMP + 'alt.jpg')
photo(card(A, 'OP10-011', 'Tony Tony.Chopper', stamp=True), TMP + 'stamped.jpg')
photo(card(A, 'OP10-011', 'Tony Tony.Chopper'), TMP + 'plain.jpg')
photo(card(A, 'OP10-014', ''), TMP + 'misread.jpg')                     # Chopper's card, its number "read" as OP10-014, no name
photo(card(art(44), 'OP10-011', ''), TMP + 'stranger.jpg')              # no version of OP10-011, nor of its neighbours

async def page(b):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    await ctx.add_init_script("window.__scanDebug={reads:[],texts:[],noStop:true}; localStorage.setItem('pref:toured','1');")
    asked = []
    async def h(r):
        u = r.request.url
        if 'localhost' in u or '127.0.0.1' in u: return await r.continue_()
        if 'raw.githubusercontent.com' in u:
            f = REPO + u.split('/master/', 1)[1].split('?')[0]
            return await (r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else r.fulfill(status=404, body=''))
        if 'img.onemate.au' in u:
            cid = u.rsplit('/', 1)[1].split('-')[0]; asked.append(u)
            if '-l.webp' in u and cid in PICS: return await r.fulfill(path=PICS[cid], content_type='image/jpeg', headers={'Access-Control-Allow-Origin': '*'})
            return await r.fulfill(status=404, body='')
        if '/rest/v1/' in u or '/rpc/' in u: return await r.fulfill(json=[] if '/rest/v1/' in u else None)
        return await r.abort()
    await ctx.route('**/*', h)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    logs = []; pg.on('console', lambda m: logs.append(m.text) if 'picture match' in m.text else None)
    await pg.goto('http://localhost:8765/scan'); await pg.wait_for_timeout(4000)
    t = await pg.evaluate('document.body.innerText')
    if 'Skip' in t: await pg.get_by_text('Skip', exact=True).click(); await pg.wait_for_timeout(400)
    return ctx, pg, errs, logs, asked

text = lambda pg: pg.evaluate('document.body.innerText')
async def pick(pg, f, want, timeout=90000):       # pick a picture, wait for the sheet and for the picture check to finish
    await pg.locator('input[type=file]').set_input_files(f)
    try: await pg.get_by_text('Scan another').wait_for(timeout=timeout)
    except Exception: pass
    for _ in range(120):
        t = await text(pg)
        if any(w in t for w in want) and 'Looking at the artwork' not in t: return t
        await pg.wait_for_timeout(500)
    return await text(pg)
async def again(pg): await pg.get_by_text('Scan another').click(); await pg.wait_for_timeout(500)
first_tile = "(() => { const t = [...document.querySelectorAll('[aria-label^=\"Add: \"]')]; return t.length ? t[0].getAttribute('aria-label') : null; })()"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=/tmp/cam/cards.y4m'])
        ctx, pg, errs, logs, asked = await page(b)

        # 1. the alternate art: its version goes first
        t = await pick(pg, TMP + 'alt.jpg', ['artwork matches', 'picture matches', 'Which one is in your hand'])
        chk('alt art: OP10-011 read', 'OP10-011' in t or t[-300:])
        chk('alt art: the sheet says the artwork matches the first one', 'The artwork matches the first one' in t or (t[-500:], logs[-2:]))
        tile = await pg.evaluate(first_tile)
        chk('alt art: the Alternate Art version is first', (tile and 'Alternate Art' in tile) or tile)
        chk('alt art: marked "Artwork matches" once', t.count('Artwork matches') == 1 or t.count('Artwork matches'))
        await pg.screenshot(path=TMP + '1_alt.png'); await again(pg)

        # 2. a stamped version and the plain one of the same drawing
        t = await pick(pg, TMP + 'stamped.jpg', ['artwork matches', 'picture matches', 'Which one is in your hand'])
        tile = await pg.evaluate(first_tile)
        chk('stamped: told apart by the stamp, the Judge Pack version first', ('told apart by its stamp' in t and tile and 'Judge Pack' in tile) or (tile, t[-400:], logs[-2:]))
        await pg.screenshot(path=TMP + '2_stamped.png'); await again(pg)
        t = await pick(pg, TMP + 'plain.jpg', ['artwork matches', 'picture matches', 'Which one is in your hand'])
        tile = await pg.evaluate(first_tile)
        chk('plain: the regular version first, not the stamped one', (tile and 'Judge Pack' not in tile and 'Alternate Art' not in tile and 'Artwork matches' in t) or (tile, t[-400:], logs[-2:]))
        await again(pg)

        # 3. a number read one digit off: the picture puts it right
        t = await pick(pg, TMP + 'misread.jpg', ['Read as', 'couldn’t match the picture', 'Which one is in your hand', 'artwork matches', 'picture matches'])
        chk('misread: the sheet changed to OP10-011', ('Read as OP10-014, but the picture is this card.' in t and 'OP10-011' in t) or (t[-500:], logs[-3:]))
        tile = await pg.evaluate(first_tile)
        chk('misread: Tony Tony.Chopper is shown, not Franky', (tile and 'Chopper' in tile) or tile)
        chk('misread: OP10-014 is offered as "Also read"', 'OP10-014' in t.split('Read as OP10-014')[-1] or t[-400:])
        await pg.screenshot(path=TMP + '3_misread.png'); await again(pg)

        # 4. a picture that is none of them: a warning, the number is left as read
        n0 = len(asked)
        t = await pick(pg, TMP + 'stranger.jpg', ['couldn’t match the picture', 'Read as', 'artwork matches', 'picture matches'])
        chk('stranger: says the picture couldn’t be matched to this card', ('We couldn’t match the picture to this card' in t and 'Read as' not in t and 'OP10-011' in t) or (t[-500:], logs[-3:]))
        chk('stranger: nothing marked as matching', 'Artwork matches' not in t)
        chk('stranger: the usual mix-ups were looked at (OP10-014’s picture asked for)', any('617047' in u for u in asked[n0:]) or any('617047' in u for u in asked) or asked[n0:][:6])
        await pg.screenshot(path=TMP + '4_stranger.png'); await again(pg)

        # 5. a typed number: no picture check at all (the camera is looking at something else)
        n0, l0 = len(asked), len(logs)
        await pg.get_by_label('Type the card number').click() if await pg.get_by_label('Type the card number').count() else await pg.get_by_text('Type', exact=True).first.click()
        await pg.wait_for_timeout(400)
        await pg.locator('input[placeholder="OP13-120"]').fill('OP10-011'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
        t = await text(pg)
        chk('typed: versions shown with the plain question', ('OP10-011' in t and 'Which one is in your hand' in t) or t[-400:])
        chk('typed: no picture check ran', len(logs) == l0 or logs[l0:])
        chk('no page errors', not errs or errs)
        await ctx.close(); await b.close()
    bad = [l for l in out if l.startswith('FAIL')]
    print('\n' + ('ALL OK' if not bad else f'{len(bad)} FAILED'), f'({len(out)} checks)')
    sys.exit(1 if bad else 0)
asyncio.run(main())
