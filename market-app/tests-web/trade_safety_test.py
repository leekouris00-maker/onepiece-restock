# Browser check (15 Dec 2026): report and block on a trade list and a trade request, the Blocked list, Unblock, and signed out.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/trade_safety_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'; RID = '22222222-2222-2222-2222-222222222222'
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
ITEM = {'id': 'x1', 'card': 't:485262', 'name': 'Test card', 'qty': 1, 'cond': 'Raw', 'lang': 'EN', 'num': 'OP01-001'}

async def page(p, signed):
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    user = {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}
    sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': user}
    if signed: await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
    st = {'calls': [], 'blocked': False}
    async def sb(route):
        u = route.request.url
        if '/rpc/report_trader' in u:
            st['calls'].append(json.loads(route.request.post_data)); st['blocked'] = True
            return await route.fulfill(json={'ok': True, 'name': 'Rude Roger'})
        if '/rpc/unblock_trader' in u: st['calls'].append(json.loads(route.request.post_data)); st['blocked'] = False; return await route.fulfill(json=None)
        if '/rpc/my_blocks' in u: return await route.fulfill(json=[{'id': 'b1', 'name': 'Rude Roger', 'at': '2026-12-15T00:00:00Z'}] if st['blocked'] else [])
        if '/rpc/my_trades' in u: return await route.fulfill(json={'got': [] if st['blocked'] else [{'id': RID, 'name': 'Rude Roger', 'their_list': None, 'items': [ITEM], 'cash': 20, 'message': 'hello there', 'status': 'new', 'reply': None, 'created_at': '2026-12-14T00:00:00Z'}], 'sent': []})
        if '/rpc/get_trade_list' in u: return await route.fulfill(json={'name': 'Rude Roger', 'mine': False, 'live': True, 'items': [ITEM]})
        if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': True, 'source': 'apple'})
        if '/rpc/' in u: return await route.fulfill(json=None)
        if '/auth/v1/user' in u: return await route.fulfill(json=user)
        if '/rest/v1/' in u: return await route.fulfill(json=[])
        return await route.fulfill(status=404, body='')
    async def raw(route):
        f = REPO + route.request.url.split('/master/', 1)[1].split('?')[0]
        return await (route.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else route.fulfill(status=404, body=''))
    async def rt(r):
        u = r.request.url
        if 'localhost' in u: return await r.continue_()
        if 'supabase.co' in u: return await sb(r)
        if 'raw.githubusercontent.com' in u: return await raw(r)
        return await r.abort()
    await ctx.route('**/*', rt)
    pg = await ctx.new_page(); st['errs'] = []; pg.on('pageerror', lambda e: st['errs'].append(str(e)))
    return b, pg, st

async def skip_tour(pg):  # the new-visitor intro
    try: await pg.get_by_text('Skip', exact=True).click(timeout=5000); await pg.wait_for_timeout(500)
    except Exception: pass

async def main():
    async with async_playwright() as p:
        b, pg, st = await page(p, True)
        await pg.goto('http://localhost:8765/trades'); await pg.get_by_text('Rude Roger wants').wait_for(timeout=15000); await skip_tour(pg)
        await pg.get_by_text('Report or block', exact=True).click(); await pg.wait_for_timeout(900)
        await pg.screenshot(path=f'{OUT}/safety-sheet.png')
        await pg.get_by_text('Report and block', exact=True).click(force=True); await pg.wait_for_timeout(300)
        check(not st['calls'], 'report needs a reason first')
        await pg.get_by_text('Scam or fake cards', exact=True).click()
        await pg.get_by_label('Anything we should know (optional)').fill('asked for money first')
        await pg.get_by_text('Report and block', exact=True).click(); await pg.wait_for_timeout(1200)
        check(st['calls'] == [{'lid': None, 'rid': RID, 'reason': 'Scam or fake cards', 'note': 'asked for money first'}], f"report sent {st['calls']}")
        t = await pg.evaluate('document.body.innerText')
        check('Rude Roger wants' not in t and 'Blocked (1)' in t, 'request gone, Blocked list shows')
        await pg.screenshot(path=f'{OUT}/safety-blocked.png')
        await pg.get_by_text('Unblock', exact=True).click(); await pg.wait_for_timeout(900)
        t = await pg.evaluate('document.body.innerText')
        check('Rude Roger wants' in t and 'Blocked (1)' not in t, 'unblock brings them back')
        st['calls'].clear()
        await pg.goto('http://localhost:8765/t/aaaaaaaaaaaa'); await pg.get_by_text('Report or block', exact=True).wait_for(timeout=15000)
        await pg.get_by_text('Report or block', exact=True).scroll_into_view_if_needed(); await pg.get_by_text('Report or block', exact=True).click(); await pg.wait_for_timeout(900)
        await pg.get_by_text('Just block', exact=True).click(); await pg.wait_for_timeout(900)
        check(st['calls'] == [{'lid': 'aaaaaaaaaaaa', 'rid': None, 'reason': None, 'note': None}], 'block only, from a trade list')
        check('/t/' not in pg.url, 'leaves their list after blocking')
        check(not st['errs'], f"no page errors {st['errs'][:1]}")
        await b.close()
        b, pg, st = await page(p, False)
        await pg.goto('http://localhost:8765/t/aaaaaaaaaaaa'); await pg.get_by_text('Report or block', exact=True).wait_for(timeout=15000); await skip_tour(pg); await pg.get_by_text('Report or block', exact=True).click(timeout=15000); await pg.wait_for_timeout(1200)
        check('/account' in pg.url and not st['calls'], 'signed out: asks to sign in')
        await b.close()
    print('ALL PASS' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)
asyncio.run(main())
