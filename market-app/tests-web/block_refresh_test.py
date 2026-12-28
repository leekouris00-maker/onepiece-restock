# Browser check (28 Dec 2026): a trade list shows 3 cards across on a phone, and blocking someone takes them off the
# pages underneath (Market › Trades, Find traders) straight away, without a refresh.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/block_refresh_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'; LID = 'aaaaaaaaaaaa'
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
ITEMS = [{'id': f'x{i}', 'card': 't:485262', 'name': f'Test card {i}', 'qty': 1, 'cond': 'Raw', 'lang': 'EN', 'num': 'OP01-001'} for i in range(14)]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 393, 'height': 852}, device_scale_factor=2)
        user = {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': user}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        st = {'blocked': False}
        who = {'id': LID, 'name': 'Rude Roger', 'place': 'Vermont', 'state': 'VIC', 'count': 14}
        async def rt(r):
            u = r.request.url
            if 'localhost' in u: return await r.continue_()
            if 'raw.githubusercontent.com' in u:
                f = REPO + u.split('/master/', 1)[1].split('?')[0]
                return await (r.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else r.fulfill(status=404, body=''))
            if 'supabase.co' not in u: return await r.abort()
            if '/rpc/report_trader' in u: st['blocked'] = True; return await r.fulfill(json={'ok': True})
            if '/rpc/trade_hub' in u: return await r.fulfill(json={'matches': [], 'people': 0 if st['blocked'] else 1, 'cards': 0 if st['blocked'] else 14, 'me': None,
                'feed': [] if st['blocked'] else [{'t': 'list', **who, 'at': '2026-12-28T11:00:00Z', 'cards': ['t:485262']}]})
            if '/rpc/find_traders' in u: return await r.fulfill(json=[] if st['blocked'] else [{**who, 'cards': ['t:485262'], 'total': 14}])
            if '/rpc/get_trade_list' in u: return await r.fulfill(json={'name': 'Rude Roger', 'mine': False, 'live': True, 'items': ITEMS})
            if '/rpc/my_plan' in u: return await r.fulfill(json={'live': True, 'owner': False, 'member': True, 'source': 'apple'})
            if '/rpc/' in u: return await r.fulfill(json=None)
            if '/auth/v1/user' in u: return await r.fulfill(json=user)
            return await r.fulfill(json=[])
        await ctx.route('**/*', rt)
        for start, name in (('/market?tab=trades', 'Market › Trades'), ('/traders', 'Find traders')):
            st['blocked'] = False
            pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('http://localhost:8765' + start)
            row = pg.get_by_text('Rude Roger').first; await row.wait_for(timeout=20000)
            try: await pg.get_by_text('Skip', exact=True).click(timeout=4000); await pg.wait_for_timeout(500)
            except Exception: pass
            await row.click(); await pg.get_by_label('Test card 0', exact=True).wait_for(timeout=15000); await pg.wait_for_timeout(800)
            tops = [round((await pg.get_by_label(f'Test card {i}', exact=True).bounding_box())['y']) for i in range(4)]
            check(tops[0] == tops[1] == tops[2] < tops[3], f'{name}: 3 cards across {tops}')
            if 'market' in start: await pg.screenshot(path=f'{OUT}/grid.png')
            await pg.get_by_text('Report or block', exact=True).click(); await pg.wait_for_timeout(900)
            await pg.get_by_text('Just block', exact=True).click(); await pg.wait_for_timeout(1500)
            t = await pg.evaluate('document.body.innerText')
            check('/t/' not in pg.url and 'Rude Roger' not in t.replace('Rude Roger is blocked', ''), f'{name}: gone straight after blocking')
            if 'market' in start: await pg.screenshot(path=f'{OUT}/after-block.png')
            check(not errs, f'no page errors {errs[:1]}'); await pg.close()
        await b.close()
    print('ALL PASS' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)
asyncio.run(main())
