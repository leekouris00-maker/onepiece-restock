# Create account page + no anonymous accounts (8 Dec 2026). Serve web-dist with spa.py first. Supabase is stubbed.
import asyncio, base64, json, sys
from playwright.async_api import async_playwright
UID = '11111111-1111-1111-1111-111111111111'
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
KEY = 'sb-drcrswtieglukyfgotgj-auth-token'

def jwt():
    enc = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    return enc({'alg': 'HS256', 'typ': 'JWT'}) + '.' + enc({'sub': UID, 'exp': 4102444800, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'lee@x.com'}) + '.sig'
USER = {'id': UID, 'email': 'lee@x.com', 'aud': 'authenticated', 'role': 'authenticated'}

async def run(case, signed_in, checks, width=390, anon=False, signup='confirm'):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 900}, service_workers='block')
        init = "localStorage.setItem('pref:toured', '1');"
        # Chrome sends this POST's CORS check straight to the network, past the stub, so answer it inside the page
        init += """(() => { const f = window.fetch; window.__recover = []; window.fetch = (u, o) => {
          const s = String(u && u.url || u);
          if (s.includes('/auth/v1/signup')) { window.__signup = (window.__signup || []).concat([o && o.body || '']);
            const b = window.__SIGNUP; return Promise.resolve(new Response(JSON.stringify(b), { status: b.code ? 422 : 200, headers: { 'content-type': 'application/json' } })); }
          if (s.includes('/auth/v1/recover')) { window.__recover.push(s + ' ' + (o && o.body || ''));
            return Promise.resolve(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })); }
          return f(u, o); }; })();"""
        NEW = {'id': UID, 'email': 'new@x.com', 'aud': 'authenticated', 'role': 'authenticated', 'identities': [{'id': 'i'}]}
        sb_body = {'confirm': NEW, 'taken': dict(NEW, identities=[]), 'err': {'code': 422, 'msg': 'User already registered', 'error_code': 'user_already_exists'}}[signup]
        init += f"window.__SIGNUP = {json.dumps(sb_body)};"
        if anon:
            u = {'id': UID, 'email': '', 'aud': 'authenticated', 'role': 'authenticated', 'is_anonymous': True}
            sess = {'access_token': jwt(), 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': u}
            init += f"localStorage.setItem('{KEY}', {json.dumps(json.dumps(sess))});"
        if signed_in:
            sess = {'access_token': jwt(), 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER}
            init += f"localStorage.setItem('{KEY}', {json.dumps(json.dumps(sess))});"
        await ctx.add_init_script(init)
        calls = []
        async def sb(route):
            r = route.request; u = r.url
            if '/auth/v1/' in u: calls.append((r.method, u.split('/auth/v1/', 1)[1], r.post_data))
            if r.method == 'OPTIONS': return await route.fulfill(status=204, headers=CORS)
            if '/auth/v1/recover' in u or '/auth/v1/logout' in u: return await route.fulfill(status=204, headers=CORS)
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
    async def f(pg): await pg.screenshot(path=f'/tmp/signup-{name}.png'); return True
    return f

def recover(part):
    async def f(pg):
        r = await pg.evaluate('window.__recover'); return True if any(part in x for x in r) else r
    return f
async def kept(pg):
    v = await pg.get_by_label('Email', exact=True).last.input_value(); return True if v == 'lee@x.com' else v

LINK = '#access_token=' + jwt() + '&expires_at=4102444800&expires_in=3600&refresh_token=rt1&token_type=bearer&type=recovery'

async def signups(pg): return await pg.evaluate('window.__signup || []')
def no_signup():
    async def f(pg): s = await signups(pg); return True if not s else s
    return f
def signed(body):
    async def f(pg): s = await signups(pg); return True if any(body in x for x in s) else s
    return f
def stored_session():
    async def f(pg):
        v = await pg.evaluate(f"localStorage.getItem('{KEY}')"); return True if not v else v[:80]
    return f

def carried(v):
    async def f(pg): got = await pg.get_by_label('Email', exact=True).last.input_value(); return True if got == v else got
    return f

async def main():
    ok = True
    ok &= await run('anon', False, [
        ('open profile', lambda pg: goto(pg, '/account')),
        ('shows sign in, not an empty account', has('Sign in', 'Create account', 'Forgot password?')),
        ('no blank signed-in panel', lacks('Sign out', 'collection entries')),
        ('anonymous session cleared', stored_session()),
        ('shot', shot('anon')),
    ], anon=True)
    ok &= await run('empty', False, [
        ('open profile', lambda pg: goto(pg, '/account')),
        ('tap Sign in with empty form', tap('Sign in')),
        ('asks for email', has('Type your email address.')),
        ('tap Create account', tap('Create account')),
        ('opens create account page', url('/signup')),
        ('page fields', has('Create account', 'Type it again', 'Already have an account? Sign in')),
        ('shot page', shot('page')),
        ('typing short password', fill('Email', 'new@x.com')),
        ('pw', fill('Password (at least 6 characters)', 'abc')), ('pw2', fill('Type it again', 'abc')),
        ('submit', tap('Create account')),
        ('says too short', has('at least 6 characters.')),
        ('pw mismatch', fill('Password (at least 6 characters)', 'abcdef')), ('pw2b', fill('Type it again', 'abcdeg')),
        ('submit2', tap('Create account')),
        ('says mismatch', has('don’t match')),
        ('never reached Supabase', no_signup()),
        ('match', fill('Type it again', 'abcdef')),
        ('submit3', tap('Create account')),
        ('sign-up sent with email', signed('new@x.com')),
        ('check your email', has('Check your email', 'new@x.com')),
        ('shot sent', shot('sent')),
        ('back to sign in', tap('Back to sign in')),
        ('on profile', url('/account')),
    ])
    ok &= await run('prefill', False, [
        ('open profile', lambda pg: goto(pg, '/account')),
        ('type email', fill('Email', 'lee2@x.com')),
        ('tap Create account', tap('Create account')),
        ('email carried over', carried('lee2@x.com')),
        ('on create page', url('/signup')),
    ])
    ok &= await run('taken', False, [
        ('open', lambda pg: goto(pg, '/signup')),
        ('e', fill('Email', 'lee@x.com')), ('p', fill('Password (at least 6 characters)', 'abcdef')), ('p2', fill('Type it again', 'abcdef')),
        ('submit', tap('Create account')),
        ('already have account', has('already an account')),
    ], signup='taken')
    ok &= await run('err', False, [
        ('open', lambda pg: goto(pg, '/signup')),
        ('e', fill('Email', 'lee@x.com')), ('p', fill('Password (at least 6 characters)', 'abcdef')), ('p2', fill('Type it again', 'abcdef')),
        ('submit', tap('Create account')),
        ('already registered', has('already an account')),
    ], signup='err')
    ok &= await run('signedin', True, [
        ('open profile', lambda pg: goto(pg, '/account')),
        ('signed in panel', has('lee@x.com', 'Sign out')),
        ('signup page when signed in', lambda pg: goto(pg, '/signup')),
        ('says signed in', has('You’re signed in as lee@x.com')),
    ])
    ok &= await run('computer', False, [
        ('open', lambda pg: goto(pg, '/signup')),
        ('fields', has('Create account', 'Type it again')),
        ('shot', shot('computer')),
    ], width=1440)
    print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)

asyncio.run(main())
