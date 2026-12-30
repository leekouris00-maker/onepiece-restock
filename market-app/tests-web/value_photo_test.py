# Browser check of the eBay deals photo check (13 Dec 2026): listings not yet photo-checked stay off the list,
# checked ones say whether the photo matches the official picture of the version they're valued as.
# Supabase and raw GitHub files are stubbed (raw files come from this repo). Usage:
#   python tests-web/spa.py web-dist &   then   python tests-web/promo_sources_test.py OUTDIR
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
VALUE = {"updated": NOW, "photo_checks": True, "counts": {"en": 3, "ja": 1}, "items": [
  {"id": "1", "lang": "en", "lang_by": "ebay", "num": "EB02-061", "title": "Monkey D. Luffy EB02-061 SEC Alt Art Foil", "total": 49.6, "pct": 55.6,
   "ref": 111.84, "ref_kind": "tcgplayer", "profit": 47.7, "where": "USA", "gst": 4.5, "found": NOW - 600, "seen": NOW, "url": "https://www.ebay.com.au/itm/1",
   "pcheck": {"v": "match", "name": "Monkey.D.Luffy (061) (Alternate Art)"}},
  {"id": "2", "lang": "en", "lang_by": "guess", "num": "OP14-112", "title": "Boa Hancock OP14-112 Alt Art", "total": 166.25, "pct": 77.2,
   "ref": 729.45, "ref_kind": "tcgplayer", "profit": 468.4, "where": "USA", "found": NOW - 1200, "seen": NOW, "url": "https://www.ebay.com.au/itm/2",
   "pcheck": {"v": "match", "name": "Boa Hancock - OP14-112 (SP)", "relabel": True}},
  {"id": "3", "lang": "en", "lang_by": "ebay", "num": "OP17-040", "title": "Edward.Newgate OP17-040 Foil SP", "total": 78.06, "pct": 24.4,
   "ref": 103.3, "ref_kind": "tcgplayer", "profit": 11.8, "where": "USA", "found": NOW - 1800, "seen": NOW, "url": "https://www.ebay.com.au/itm/3",
   "pcheck": {"v": "unsure", "name": "Edward.Newgate (SP)"}},
  {"id": "4", "lang": "en", "lang_by": "ebay", "num": "OP16-065", "title": "Sakazuki OP16-065 Manga NOT CHECKED YET", "total": 1099.99, "pct": 27.2,
   "ref": 1510.29, "ref_kind": "tcgplayer", "profit": 213.9, "where": "Australia", "found": NOW - 60, "seen": NOW, "url": "https://www.ebay.com.au/itm/4"}]}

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
        check(case, 'English 3' in t, 'the not-yet-checked listing is held back (count 3)')
        check(case, 'NOT CHECKED YET' not in t, 'unchecked listing not shown')
        check(case, '✓ Photo matches the official Monkey.D.Luffy (061) (Alternate Art)' in t, 'match line')
        check(case, 'Boa Hancock - OP14-112 (SP) (valued as that, not as the title says)' in t, 'revalued line')
        check(case, '⚠ Photo not matched to the official Edward.Newgate (SP)' in t0, 'the warning shows before Details is opened')
        check(case, '⚠ Photo not matched to the official Edward.Newgate (SP)' in t, 'unsure warning')
        check(case, not errs, 'no page errors ' + (str(errs[:2]) if errs else ''))
        await b.close()

async def all_():
    for w in (390, 1300): await main(w)
asyncio.run(all_())
print('FAILED: ' + '; '.join(fails) if fails else 'ALL OK')
sys.exit(1 if fails else 0)
