# Scanner in English and Japanese (28 Dec 2026, src/scanlang.js): the switch, the pictures and versions of that language,
# the picture check, the other language from the results, a number only one language has, adding, Stack and the tray.
# Run: python3 tests-web/spa.py web-dist &  then  python3 tests-web/scan_language_test.py   (needs /tmp/cam/cards.y4m from mk.py)
import asyncio, json, os, random, re, sys
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw, ImageFont
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
TMP = '/tmp/scanlang/'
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

A, B = art(11), art(22)
PICS = {}                                         # our picture store: card id -> file
def ref(cid, im): p = TMP + f'ref_{cid}.jpg'; im.save(p, quality=92); PICS[cid] = p
ref('617044', card(A, 'OP10-011', 'Tony Tony.Chopper')); ref('654102', card(B, 'OP10-011', 'Tony Tony.Chopper'))
ref('OP10-011', card(A, 'OP10-011', '')); ref('OP10-011_p1', card(B, 'OP10-011', ''))   # Japanese: no Latin name
photo(card(B, 'OP10-011', ''), TMP + 'jp_alt.jpg'); photo(card(B, 'OP10-011', 'Tony Tony.Chopper'), TMP + 'en_alt.jpg')
UID = '11111111-1111-1111-1111-111111111111'
SESS = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}

async def page(b, live=False, prefs=None):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    await ctx.add_init_script("window.__scanDebug={reads:[],texts:[],noStop:%s}; localStorage.setItem('pref:toured','1'); localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', %s);" % ('false' if live else 'true', json.dumps(json.dumps(SESS))))
    for k, v in (prefs or {}).items(): await ctx.add_init_script(f"if (!localStorage.getItem('pref:{k}')) localStorage.setItem('pref:{k}', {json.dumps(json.dumps(v))});")
    writes = []
    asked = []
    async def h(r):
        u = r.request.url
        if 'localhost' in u or '127.0.0.1' in u: return await r.continue_()
        if 'raw.githubusercontent.com' in u:
            f = REPO + u.split('/master/', 1)[1].split('?')[0]
            return await (r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else r.fulfill(status=404, body=''))
        if 'img.onemate.au' in u:
            cid = u.rsplit('/', 1)[1].rsplit('-', 1)[0]; asked.append(u)
            if '-l.webp' in u and cid in PICS: return await r.fulfill(path=PICS[cid], content_type='image/jpeg', headers={'Access-Control-Allow-Origin': '*'})
            return await r.fulfill(status=404, body='')
        if '/rest/v1/owned' in u and r.request.method == 'POST': b_ = json.loads(r.request.post_data); writes.extend(b_ if isinstance(b_, list) else [b_]); return await r.fulfill(status=201, body='')
        if '/rest/v1/app_settings' in u: return await r.fulfill(json=[{'key': 'pro_live', 'value': True}])
        if '/rpc/my_plan' in u: return await r.fulfill(json={'live': True, 'owner': False, 'member': True})
        if '/rpc/my_scans' in u or '/rpc/use_scan' in u: return await r.fulfill(json={'ok': True, 'unlimited': True, 'limit': 30, 'used': 1, 'left': None, 'resets': '2027-01-01'})
        if '/rest/v1/' in u or '/rpc/' in u: return await r.fulfill(json=[] if '/rest/v1/' in u else None)
        return await r.abort()
    await ctx.route('**/*', h)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    logs = []; pg.on('console', lambda m: logs.append(m.text) if 'picture match' in m.text else None)
    await pg.goto('http://localhost:8765/scan'); await pg.wait_for_timeout(4000)
    t = await pg.evaluate('document.body.innerText')
    if 'Skip' in t: await pg.get_by_text('Skip', exact=True).click(); await pg.wait_for_timeout(400)
    return ctx, pg, errs, writes, asked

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

tiles = lambda pg: pg.evaluate("[...document.querySelectorAll('[aria-label^=\"Add: \"],[aria-label^=\"Add to stack: \"]')].map(x => x.getAttribute('aria-label'))")
WANT = ['artwork matches', 'picture matches', 'Which one is in your hand', 'couldn’t match']
async def lang(pg, name): await pg.get_by_role('radio', name=f'{name} cards').last.click(); await pg.wait_for_timeout(600)
async def typed(pg, n):
    await pg.get_by_label('Type the card number').click(); await pg.wait_for_timeout(300)
    await pg.locator('input[placeholder="OP13-120"]').fill(n); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(1200)
    return await text(pg)
J = json.load(open(REPO + 'jp_catalog.json'))['cards']; E = json.load(open(REPO + 'market_catalog.json'))
en_nums = set(re.findall(r'(?:OP|ST|EB|PRB)\d{2}-\d{3}|P-\d{3}', json.dumps(E)))
JP_ONLY = next((c[2] for c in J if re.fullmatch(r'(OP|ST|EB)\d{2}-\d{3}|P-\d{3}', c[2]) and c[2] not in en_nums), None)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=/tmp/cam/cards.y4m'])
        ctx, pg, errs, writes, asked = await page(b)
        await pg.screenshot(path=TMP + '0_open.png')
        t = await pick(pg, TMP + 'en_alt.jpg', WANT); l = await tiles(pg)
        chk('English (the default): only English versions, the alternate art first', (len(l) > 1 and not any('Japanese' in x for x in l) and 'Alternate Art' in l[0]) or l)
        await lang(pg, 'Japanese'); await pg.wait_for_timeout(2500)
        for _ in range(40):
            t = await text(pg)
            if 'Looking at the artwork' not in t: break
            await pg.wait_for_timeout(500)
        l = await tiles(pg)
        chk('switched in the results: the Japanese versions, the parallel first', (l and all('Japanese' in x for x in l) and 'Parallel' in l[0]) or l)
        await pg.screenshot(path=TMP + '1_jp.png'); await again(pg)
        n0 = len(asked)
        t = await pick(pg, TMP + 'jp_alt.jpg', WANT); l = await tiles(pg)
        chk('a Japanese photo: number read, Japanese versions only, the parallel first', (l and all('Japanese' in x for x in l) and 'Parallel' in l[0]) or (l, t[-300:]))
        chk('the Japanese picture is the one shown', any('/jp/' in u for u in asked) or asked[-5:])
        await pg.get_by_label(re.compile('^Add: ')).first.click(); await pg.wait_for_timeout(1500)
        t = await text(pg); chk('Add: the Japanese card, language JP', ('Add to my collection' in t and 'Raw · JP' in t and 'Parallel' in t) or t[:500])
        await pg.get_by_text('Add to my collection', exact=True).last.click(); await pg.wait_for_timeout(1500)
        chk('saved as the Japanese card', (writes and writes[-1]['card'].startswith('j:OP10-011') and writes[-1]['lang'] == 'JP') or (writes, (await text(pg))[-300:]))
        await pg.goto('http://localhost:8765/scan'); await pg.wait_for_timeout(3500)
        t = await typed(pg, 'OP10-011'); l = await tiles(pg)
        chk('the choice is kept, typed numbers too', (l and all('Japanese' in x for x in l)) or l)
        await pg.get_by_text('Scan another').click(); await pg.wait_for_timeout(300); await lang(pg, 'English')
        t = await typed(pg, 'OP10-011'); l = await tiles(pg)
        chk('back to English', (l and not any('Japanese' in x for x in l)) or l)
        await pg.get_by_label(re.compile('^Add: ')).first.click(); await pg.wait_for_timeout(1500)
        t = await text(pg); chk('an English card after a Japanese one: language EN', 'Raw · EN' in t or t[:500])
        await pg.goto('http://localhost:8765/scan'); await pg.wait_for_timeout(3500)
        if JP_ONLY:
            t = await typed(pg, JP_ONLY); l = await tiles(pg)
            chk(f'{JP_ONLY} (only in Japanese) typed in English: found, scanner switched', (l and all('Japanese' in x for x in l) and 'price list' not in t) or (l, t[-300:]))
        else: print('note: no Japanese-only number')
        chk('no page errors', not errs or errs); await ctx.close()

        for name, code in (('Japanese', 'JP'), ('English', 'EN')):          # live camera, straight into a group
            dest = {'kind': 'group', 'group': 'Scanned', 'cond': 'Raw', 'lang': code, 'versions': 'regular'}
            ctx, pg, errs, writes, asked = await page(b, True, {'scanStack': True, 'scanDest': dest})
            for _ in range(60):
                if len(writes) >= 2: break
                await pg.wait_for_timeout(1000)
            got = [(w['card'], w['lang']) for w in writes[:2]]
            want = [('j:OP10-004', 'JP'), ('j:OP10-011', 'JP')] if code == 'JP' else [('t:617036', 'EN'), ('t:617044', 'EN')]
            chk(f'{name} live Stack into a group: both cards saved, the regular ones (an existing {code} choice is kept)', sorted(got) == sorted(want) or got)
            await pg.screenshot(path=TMP + f'2_stack_{code}.png'); chk('no page errors', not errs or errs); await ctx.close()

        ctx, pg, errs, writes, asked = await page(b, False, {'scanTray': [{'k': 't:617044', 'qty': 1}, {'k': 'j:OP10-011', 'qty': 2}], 'scanStack': True})
        await pg.get_by_label(re.compile('Review and add')).click(); await pg.wait_for_timeout(500)
        await pg.screenshot(path=TMP + '3_tray.png')
        await pg.get_by_text('Add 3 to my collection').click(); await pg.wait_for_timeout(1200)
        got = sorted((w['card'], w['lang'], w['qty']) for w in writes)
        chk('a mixed stack: each card keeps its language', got == [('j:OP10-011', 'JP', 2), ('t:617044', 'EN', 1)] or got)
        await ctx.close()
        ctx, pg, errs, writes, asked = await page(b, False, {'scanTray': [{'k': 't:617044', 'qty': 1}, {'k': 'j:OP10-011', 'qty': 2}], 'scanStack': True})
        await pg.get_by_label(re.compile('Review and add')).click(); await pg.wait_for_timeout(500)
        await pg.get_by_text('All Japanese').click(); await pg.get_by_text('Add 3 to my collection').click(); await pg.wait_for_timeout(1200)
        got = [(w['card'], w['lang'], w['qty']) for w in writes]
        chk('All Japanese: one row of three Japanese copies', got == [('j:OP10-011', 'JP', 3)] or got)
        chk('no page errors', not errs or errs); await ctx.close(); await b.close()
    bad = [l for l in out if l.startswith('FAIL')]
    print('\n' + ('ALL OK' if not bad else f'{len(bad)} FAILED'), f'({len(out)} checks)')
    sys.exit(1 if bad else 0)
asyncio.run(main())
