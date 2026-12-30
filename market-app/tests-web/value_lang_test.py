# Browser check of the language read on eBay deals (16 Dec 2026, photo_lang.py + ebay_value.lang_pass): a listing whose
# language was read off the photo says so, a guess that couldn't be read shows "EN?" and a warning, and a guess that
# hasn't been read yet stays off the list. Supabase and raw GitHub files are stubbed. Usage:
#   python tests-web/spa.py web-dist &   then   python tests-web/value_lang_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
fails = []

def check(case, cond, what):
    print(('ok   ' if cond else 'FAIL ') + case + ': ' + what)
    if not cond: fails.append(case + ': ' + what)

NOW = 1797140000
def it(i, by, title, **kw):
    return dict({"id": i, "lang": "en", "lang_by": by, "num": "OP01-024", "title": title, "total": 40.4, "pct": 23.0, "ref": 52.38,
                 "ref_kind": "tcgplayer", "profit": 5.17, "where": "Australia", "found": NOW - 600 * int(i), "seen": NOW,
                 "url": "https://www.ebay.com.au/itm/" + i, "pcheck": {"v": "match", "name": "Monkey.D.Luffy (OP01-024) (Alternate Art)"}}, **kw)
VALUE = {"updated": NOW, "photo_checks": True, "lang_checks": True, "counts": {"en": 4, "ja": 0}, "items": [
  it("1", "photo", "Luffy READ AS ENGLISH", lread="en"),
  it("2", "guess", "Luffy UNREADABLE PHOTO", lread="unsure"),
  it("3", "guess", "Luffy NOT READ YET"),
  it("4", "ebay", "Luffy LISTING SAYS ENGLISH", lread="en")]}

async def main(width):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 2400}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        async def sb(route):
            u = route.request.url
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': True, 'source': 'stripe'})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            if path == 'ebay_value.json': return await route.fulfill(json=VALUE)
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        case = f'{width}px'
        await pg.goto('http://localhost:8765/market?tab=restocks&part=deals'); await pg.wait_for_timeout(9000)
        t = await pg.evaluate('document.body.innerText')
        if 'Skip' in t: await pg.get_by_text('Skip', exact=True).first.click(); await pg.wait_for_timeout(800)
        # 30 Dec 2026: warnings show on the row; the rest of the evidence is behind each row's Details
        t0 = await pg.evaluate('document.body.innerText')
        for _ in range(12):
            left = pg.get_by_label('Details of this listing')
            if not await left.count(): break
            await left.first.click(); await pg.wait_for_timeout(150)
        check(case, 'localhost' in pg.url, 'opening details stays on the page')
        t = await pg.evaluate('document.body.innerText')
        await pg.screenshot(path=f'{OUT}/{case}-deals.png', full_page=True)
        check(case, 'English 3' in t, 'the guess not read yet is held back (count 3)')
        check(case, 'NOT READ YET' not in t, 'unread guess not shown')
        check(case, '✓ English (read from the photo)' in t, 'photo-read line')
        check(case, 'Language not stated and the photo couldn’t be read: check the photos' in t, 'unreadable warning')
        check(case, t.count('EN?') == 1, 'one EN? chip (the unreadable guess), got ' + str(t.count('EN?')))
        check(case, '✓ English (eBay listing)' in t, 'listing line unchanged')
        check(case, 'Language not stated and the photo couldn’t be read' in t0, 'the warning shows before Details is opened')
        await pg.get_by_label('How deals are checked').click(); await pg.wait_for_timeout(700)
        check(case, 'The words on the card are read from the photo as well' in await pg.evaluate('document.body.innerText'), 'how deals are checked')
        check(case, not errs, 'no page errors ' + (str(errs[:2]) if errs else ''))
        await b.close()

async def all_():
    for w in (390, 1300): await main(w)
asyncio.run(all_())
print('FAILED: ' + '; '.join(fails) if fails else 'ALL OK')
sys.exit(1 if fails else 0)
