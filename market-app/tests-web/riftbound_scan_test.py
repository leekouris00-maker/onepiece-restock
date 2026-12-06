# Riftbound scanner with a fake camera: python3 mk_rb.py in /tmp/cam first (writes rb.y4m), then this. Expect reads [['OGN-030']].
import asyncio, json, os
from playwright.async_api import async_playwright
REPO = os.environ.get('REPO', '/home/claude/onepiece-restock/'); UID = '11111111-1111-1111-1111-111111111111'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=/tmp/cam/rb.y4m'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844})
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('onemate:game','rb'); window.__scanDebug={{reads:[],texts:[]}};")
        async def sb(route):
            u = route.request.url
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': False, 'owner': False, 'member': True})
            if '/rpc/my_scans' in u or '/rpc/use_scan' in u: return await route.fulfill(json={'ok': True, 'unlimited': True, 'limit': 30, 'used': 1, 'left': None, 'resets': '2027-01-01'})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            f = REPO + route.request.url.split('/master/', 1)[1].split('?')[0]
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        def h(r):
            u = r.request.url
            if 'localhost' in u: return asyncio.ensure_future(r.continue_())
            if 'supabase.co' in u: return asyncio.ensure_future(sb(r))
            if 'raw.githubusercontent.com' in u: return asyncio.ensure_future(raw(r))
            return asyncio.ensure_future(r.abort())
        await ctx.route('**/*', h)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/scan'); await pg.wait_for_timeout(30000)
        t = await pg.evaluate('document.body.innerText')
        dbg = await pg.evaluate('window.__scanDebug')
        await pg.screenshot(path='/tmp/phone-scan-rb.png')
        print('reads', [x for x in dbg['reads'] if x][:12])
        print('FOUND' if 'Jinx, Demolitionist' in t else 'NOT FOUND', t[:400].replace('\n', ' | '))
        print('errors', errs[:3])
        await b.close()
asyncio.run(main())
