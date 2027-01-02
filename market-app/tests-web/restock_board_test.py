# Browser check (2 Jan 2027): the Restocks board for testers, with real titles the bot sent that day.
#   tester: Market > Deals shows "Store restocks · Beta"; posts carry the product's plain name, its picture and the
#           difference from market; a sold-out check time; Japanese and unsure ones as the shop wrote them
#   other:  no chip at all on Deals; the old link still says "coming soon" and shows no post
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/restock_board_test.py OUTDIR
import asyncio, base64, datetime, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
ago = lambda m: (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=m)).isoformat()
def post(i, title, price, store, kind='box', made=30, checked=6, note=None):
    return {'id': f'p{i}', 'source': 'bot', 'k': None, 'title': title, 'kind': kind, 'price': price, 'store': store, 'chain': None, 'suburb': None,
            'state': 'ONLINE', 'url': 'https://shop.example/' + str(i), 'photo': None, 'note': note, 'created_at': ago(made), 'checked_at': ago(checked) if checked is not None else None,
            'expires_at': ago(-200), 'still': 0, 'gone': 0, 'mine': False, 'my_vote': None, 'poster_bounty': None}
FEED = [post(1, 'One Piece Card Game: Double Pack [DP-13]', 35, 'GB Toys', 'pack', 12, 1, 'Pre-order'),
        post(2, 'ONE PIECE TCG: The Dominance of God - Booster Box [OP-18]', 359.95, 'The Wandering Collector'),
        post(3, 'JAPANESE One Piece Card Game [OP-18] The Dominance of God Booster Box', 119.99, 'Cherry Collectables'),
        post(4, 'One Piece Card Game: Starter Deck Display – Baroque Works [ST-38]', 39.99, 'Rogue Online', 'deck', 200, None)]
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==')
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)

async def run(case, tester, path, wide=False):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1280 if wide else 390, 'height': 1250}, device_scale_factor=2)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        async def route(r):
            u = r.request.url
            if 'localhost' in u: return await r.continue_()
            if 'supabase.co' in u:
                if r.request.method == 'OPTIONS': return await r.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
                if '/rpc/my_plan' in u: return await r.fulfill(json={'live': True, 'owner': False, 'member': False})
                if '/rpc/am_tester' in u: return await r.fulfill(json=tester)
                if '/rpc/restock_feed' in u: return await r.fulfill(json=FEED)
                if '/rpc/restock_top_spotters' in u: return await r.fulfill(json=[])
                if '/rpc/restock_held' in u: return await r.fulfill(json=0)
                if '/rpc/' in u: return await r.fulfill(json=None)
                if '/auth/v1/user' in u: return await r.fulfill(json=sess['user'])
                return await r.fulfill(json=[])
            if 'raw.githubusercontent.com' in u:
                f = REPO + u.split('/master/', 1)[1].split('?')[0]
                return await (r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else r.fulfill(status=404, body=''))
            if 'tcgplayer' in u: return await r.fulfill(body=PNG, content_type='image/png')
            return await r.abort()
        await ctx.route('**/*', route)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        print(case)
        await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(8000)
        t = await pg.evaluate('document.body.innerText')
        pics = await pg.evaluate("[...document.images].filter(i => i.src.includes('tcgplayer') && i.src.includes('_200w')).length")
        await pg.screenshot(path=f'{OUT}/restock-{case}.png')
        await b.close()
        check(not errs, 'no page errors ' + str(errs[:2]))
        return t, pics

async def main():
    t, pics = await run('tester', True, '/market?tab=restocks&part=live')
    check('Store restocks · Beta' in t and 'only testers can see it' in t, 'testers get the board, marked Beta')
    check('OP-18 The Dominance of God Booster Box' in t and 'Double Pack Set Vol. 13' in t, 'plain product names')
    check('% over market' in t and '% under market' in t, 'against market, both ways')
    check('JAPANESE One Piece Card Game [OP-18]' in t, 'a Japanese box stays as the shop wrote it')
    check('Starter Deck Display – Baroque Works' in t, 'a deck called a display isn’t given the display’s name or price')
    check('In stock 6 min ago' in t and 'Open to pre-order, checked just now' in t and 'Was in stock when found' in t, 'when it was last checked')
    check('coming soon' not in t and 'OUR WATCHER · 30 MIN AGO' in t.upper(), 'no “coming soon” for testers, the time isn’t cut off'); check(pics == 2, f'pictures for the two known products ({pics})')
    check('listed, not buyable' not in t and '$300.00 max' not in t, 'nothing of the bot owner’s own limits')
    t, _ = await run('tester-wide', True, '/market?tab=restocks&part=live', wide=True)
    check('OP-18 The Dominance of God Booster Box' in t, 'computer width')
    t, _ = await run('other-deals', False, '/market?tab=restocks')
    check('Store restocks' not in t, 'everyone else: no chip on Deals')
    t, _ = await run('other-link', False, '/market?tab=restocks&part=live')
    check('coming soon' in t and 'Dominance of God' not in t, 'everyone else: the link says coming soon, no posts')
    t, _ = await run('tester-home', True, '/')
    check('RESTOCK' in t.upper() and 'Double Pack' in t, 'Home’s Today strip shows the newest one to testers')
    print('FAILED ' + str(fails) if fails else 'ALL OK'); sys.exit(bool(fails))
asyncio.run(main())
