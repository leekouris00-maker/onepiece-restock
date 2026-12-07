# Forgot / change password (8 Dec 2026). Serve web-dist with spa.py first. Supabase is stubbed.
import asyncio, base64, json, sys
from playwright.async_api import async_playwright
UID = '11111111-1111-1111-1111-111111111111'
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
KEY = 'sb-drcrswtieglukyfgotgj-auth-token'

def jwt():
    enc = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    return enc({'alg': 'HS256', 'typ': 'JWT'}) + '.' + enc({'sub': UID, 'exp': 4102444800, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'lee@x.com'}) + '.sig'
USER = {'id': UID, 'email': 'lee@x.com', 'aud': 'authenticated', 'role': 'authenticated'}

async def run(case, signed_in, checks, width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 900}, service_workers='block')
        init = "localStorage.setItem('pref:toured', '1');"
        # Chrome sends this POST's CORS check straight to the network, past the stub, so answer it inside the page
        init += """(() => { const f = window.fetch; window.__recover = []; window.fetch = (u, o) => {
          const s = String(u && u.url || u); if (s.includes('/auth/v1/recover')) { window.__recover.push(s + ' ' + (o && o.body || ''));
            return Promise.resolve(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })); }
          return f(u, o); }; })();"""
        if signed_in:
            sess = {'access_token': jwt(), 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER}
            init += f"localStorage.setItem('{KEY}', {json.dumps(json.dumps(sess))});"
        await ctx.add_init_script(init)
        calls = []
        async def sb(route):
            r = route.request; u = r.url
            if '/auth/v1/' in u: calls.append((r.method, u.split('/auth/v1/', 1)[1], r.post_data))
            if r.method == 'OPTIONS': return await route.fulfill(status=204, headers=CORS)
            if '/auth/v1/recover' in u: return await route.fulfill(json={}, headers=CORS)
            if '/auth/v1/user' in u: return await route.fulfill(json=USER)
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url
                        else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.calls = calls
        res = []
        for name, fn in checks:
            try: res.append((name, await fn(pg)))
            except Exception as e: res.append((name, 'EXC ' + str(e)[:200]))
        res.append(('no page errors', not errs or errs[:2]))
        await b.close()
        for n, ok in res: print('PASS' if ok is True else 'FAIL', case, '·', n, '' if ok is True else ok)
        return all(ok is True for _, ok in res)

async def goto(pg, path, wait=4000):
    await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait); return True
async def text(pg): return await pg.evaluate('document.body.innerText')
def has(*ss):
    async def f(pg):
        t = await text(pg); miss = [s for s in ss if s not in t]
        return True if not miss else 'missing ' + repr(miss) + ' in ' + t[:500].replace('\n', ' | ')
    return f
def lacks(*ss):
    async def f(pg):
        t = await text(pg); bad = [s for s in ss if s in t]; return True if not bad else 'found ' + repr(bad)
    return f
def tap(t):
    async def f(pg): await pg.get_by_text(t, exact=True).last.click(); await pg.wait_for_timeout(2000); return True
    return f
def fill(label, v):
    async def f(pg): await pg.get_by_label(label, exact=True).last.fill(v); return True
    return f
def url(s, no=None):
    async def f(pg):
        ok = s in pg.url and (no is None or no not in pg.url)
        return True if ok else pg.url
    return f
def called(method, path, body=None):
    async def f(pg):
        hit = [c for c in pg.calls if c[0] == method and c[1].startswith(path) and (body is None or body in (c[2] or '') or body in c[1])]
        return True if hit else pg.calls[-4:]
    return f
def shot(name):
    async def f(pg): await pg.screenshot(path=f'/tmp/reset-{name}.png'); return True
    return f

def recover(part):
    async def f(pg):
        r = await pg.evaluate('window.__recover'); return True if any(part in x for x in r) else r
    return f
async def kept(pg):
    v = await pg.get_by_label('Email', exact=True).last.input_value(); return True if v == 'lee@x.com' else v

LINK = '#access_token=' + jwt() + '&expires_at=4102444800&expires_in=3600&refresh_token=rt1&token_type=bearer&type=recovery'

async def main():
    ok = []
    ok.append(await run('ask', False, [
        ('profile', lambda pg: goto(pg, '/account')), ('link shown', has('Forgot password?')),
        ('type email', fill('Email', 'lee@x.com')), ('tap', tap('Forgot password?')), ('on reset', url('/reset')),
        ('form', has('Reset password', 'Email me a reset link')), ('email kept', kept),
        ('shot', shot('ask')),
        ('send', tap('Email me a reset link')), ('sent', has('Check your email', 'lee@x.com')),
        ('asked Supabase', recover('lee@x.com')), ('link back to /reset', recover('redirect_to=http%3A%2F%2Flocalhost%3A8765%2Freset')),
        ('shot', shot('sent')),
    ]))
    ok.append(await run('link', False, [
        ('open link', lambda pg: goto(pg, '/reset' + LINK)), ('keys gone from address', url('/reset', 'access_token')),
        ('new form', has('Choose a new password', 'New password', 'Type it again')), ('shot', shot('new')),
        ('mismatch', fill('New password', 'abcdef12')), ('2', fill('Type it again', 'abcdef13')), ('save', tap('Save new password')), ('says', has('don’t match')),
        ('fix', fill('Type it again', 'abcdef12')), ('save again', tap('Save new password')),
        ('saved', called('PUT', 'user', 'abcdef12')), ('to profile', url('/account')), ('signed in', has('lee@x.com', 'Sign out')),
    ]))
    ok.append(await run('link at home', False, [
        ('open', lambda pg: goto(pg, '/' + LINK, 6000)), ('sent on', url('/reset', 'access_token')), ('form', has('Choose a new password')),
    ]))
    ok.append(await run('expired', False, [
        ('open', lambda pg: goto(pg, '/reset#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')),
        ('says', has('expired or was already used', 'Email me a reset link')), ('clean', url('/reset', 'error')),
    ]))
    ok.append(await run('signed in', True, [
        ('profile', lambda pg: goto(pg, '/account')), ('button', has('Change password')), ('tap', tap('Change password')),
        ('form', has('Change password', 'For lee@x.com', 'Save new password')), ('no forgot', lacks('Email me a reset link')),
    ]))
    ok.append(await run('computer', False, [('reset', lambda pg: goto(pg, '/reset')), ('form', has('Email me a reset link')), ('shot', shot('wide'))], width=1440))
    sys.exit(0 if all(ok) else 1)

if __name__ == '__main__':
    asyncio.run(main())
