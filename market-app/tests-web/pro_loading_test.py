# Browser check (26 Dec 2026): the Pro page never says "coming soon / everything is free", or shows a member the Start
# buttons, while the switches or the person's plan are still on their way.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/pro_loading_test.py
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
UID = '11111111-1111-1111-1111-111111111111'
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)

async def run(p, case, signed=False, member=False, live=True, slow=('app_settings',), broken=False):
    print(case)
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await b.new_context(viewport={'width': 390, 'height': 900})
    user = {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}
    sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': user}
    if signed: await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))})")
    await ctx.add_init_script("""window.__seen = {}; localStorage.setItem('pref:toured', '1');
      const look = () => { const t = document.body ? document.body.innerText : '';
        for (const w of ['coming soon\\nFor now', 'every feature free', 'Loading plans', 'Sign in to start Pro', 'Start Pro ·', '6× the points', 'You have Pro']) if (t.includes(w)) window.__seen[w] = 1;
        requestAnimationFrame(look); }; requestAnimationFrame(look);""")
    gate, state = asyncio.Event(), {'broken': broken}
    settings = [{'key': 'pro_live', 'value': live}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}, {'key': 'earn_pro', 'value': 100}]
    async def sb(route):
        u = route.request.url
        try:
            if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if any(x in u for x in slow): await gate.wait()
            if 'app_settings' in u: return await (route.fulfill(status=500, json={'message': 'down'}) if state['broken'] else route.fulfill(json=settings))
            if 'my_plan' in u: return await route.fulfill(json={'owner': False, 'member': member, 'source': 'stripe' if member else None})
            if '/auth/v1/user' in u: return await route.fulfill(json=user)
            await route.fulfill(json=None if '/rpc/' in u else [])
        except Exception: pass
    async def raw(route):
        f = REPO + route.request.url.split('/master/', 1)[1].split('?')[0]
        await (route.fulfill(path=f, content_type='application/json') if os.path.isfile(f) else route.fulfill(status=404, body=''))
    await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('http://localhost:8765/pro'); await pg.get_by_text('Unlimited scanning').first.wait_for(timeout=20000)
    await pg.wait_for_timeout(1500)
    seen = await pg.evaluate('window.__seen')
    if not broken: check('Loading plans' in seen, 'says it is loading')
    check('every feature free' not in seen, 'no "every feature free" while loading')
    check('6× the points' not in seen, 'no guessed points rate while loading')
    check('Sign in to start Pro' not in seen and 'Start Pro ·' not in seen, 'no Start button while loading')
    gate.set(); await pg.wait_for_timeout(1500)
    text, seen = await pg.inner_text('body'), await pg.evaluate('window.__seen')
    if broken:
        check('Couldn’t load the plans' in text and 'every feature free' not in text, 'says it could not load')
        state['broken'] = False; await pg.get_by_text('Try again').click(); await pg.wait_for_timeout(1500)
        check('Sign in to start Pro' in await pg.inner_text('body'), 'Try again brings the button')
    elif not live: check('every feature free' in text and 'Start Pro' not in text, 'Pro really off: still says so')
    elif member: check('You have Pro' in text and 'Start Pro ·' not in seen, 'member: has Pro, never shown Start')
    else: check(('Start Pro ·' if signed else 'Sign in to start Pro') in text, 'the button shows'); check('Points you earn' in text and '25%' in text and '100%' in text, 'the real points rate')
    check('Loading plans' not in text, 'loading line gone'); check(not errs, f'no page errors {errs[:1]}')
    await b.close()

async def main():
    async with async_playwright() as p:
        await run(p, 'visitor')
        await run(p, 'free account', signed=True)
        await run(p, 'free account, slow plan', signed=True, slow=('my_plan',))
        await run(p, 'member, slow plan', signed=True, member=True, slow=('my_plan',))
        await run(p, 'Pro off', live=False)
        await run(p, 'database down', slow=(), broken=True)
    print('ALL OK' if not fails else f'{len(fails)} FAILED'); sys.exit(bool(fails))
asyncio.run(main())
