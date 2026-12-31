# Cards saved before signing up (1 Jan 2027, src/guest.js, src/guestui.jsx, src/data.js).
# Serve web-dist with spa.py first. RAW = the repo root (price files). Supabase is a stand-in that keeps `owned` rows.
#   python3 tests-web/spa.py web-dist &   RAW=../ python3 tests-web/guest_test.py
import asyncio, base64, json, os, sys
from playwright.async_api import async_playwright
RAW = os.environ.get('RAW', '../')
UID = '11111111-1111-1111-1111-111111111111'
KEY = 'sb-drcrswtieglukyfgotgj-auth-token'
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
CAT = json.load(open(RAW + 'market_catalog.json'))
# a plain card with a price, and its page
PICK = sorted([c for c in CAT['cards'] if c[5] == 'card' and c[2] and c[6] and 5 < c[6] < 60 and '(' not in c[3]], key=lambda c: c[0])[:4]
K = ['t:' + str(c[0]) for c in PICK]
NAME = [c[3] for c in PICK]

def jwt():
    enc = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    return enc({'alg': 'HS256', 'typ': 'JWT'}) + '.' + enc({'sub': UID, 'exp': 4102444800, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'new@x.com'}) + '.sig'
USER = {'id': UID, 'email': 'new@x.com', 'aud': 'authenticated', 'role': 'authenticated', 'identities': [{'id': 'i'}], 'created_at': '2027-01-01T00:00:00Z'}
SESSION = {'access_token': jwt(), 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER}
def row(i, qty=1, k=None, **more):
    return dict({'id': f'g{i}', 'card': k or K[i % len(K)], 'name': NAME[i % len(K)], 'qty': qty, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'group': 'Other',
                 'paid': None, 'value': None, 'notes': '', 'status': 'owned', 'soldFor': None, 'added': '2027-01-01', 'num': None, 'photo': None}, **more)
def acct(i, k=None): return {'id': f'm{i}', 'card': k or K[i % len(K)], 'name': NAME[K.index(k)] if k else NAME[i % len(K)], 'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'grp': 'Binder', 'notes': '', 'status': 'owned', 'added': '2026-12-01'}

async def run(case, checks, signed=False, guest=None, account=None, width=390, fail_save=False):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 900}, service_workers='block', timezone_id='Australia/Melbourne', locale='en-AU')
        init = "if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('pref:toured', '1');"
        if guest is not None: init += f"localStorage.setItem('guest:owned', {json.dumps(json.dumps(guest))});"
        if signed: init += f"localStorage.setItem('{KEY}', {json.dumps(json.dumps(SESSION))});"
        init += "}"
        # the sign-up answer comes from inside the page (Chrome sends that POST's check past the stand-in)
        init += """(() => { const f = window.fetch; window.fetch = (u, o) => {
          const s = String(u && u.url || u);
          if (s.includes('/auth/v1/signup')) return Promise.resolve(new Response(JSON.stringify(window.__SIGNUP), { status: 200, headers: { 'content-type': 'application/json' } }));
          return f(u, o); }; })();"""
        init += f"window.__SIGNUP = {json.dumps(SESSION)};"
        await ctx.add_init_script(init)
        store = list(account or []); calls = []
        async def sb(route):
            r = route.request; u = r.url; m = r.method
            if m == 'OPTIONS': return await route.fulfill(status=204, headers=CORS)
            path = u.split('.supabase.co', 1)[1]
            calls.append((m, path.split('?')[0], r.post_data))
            if '/auth/v1/user' in u: return await route.fulfill(json=USER, headers=CORS)
            if '/auth/v1/' in u: return await route.fulfill(status=204, headers=CORS)
            if '/rest/v1/owned' in u and m == 'GET': return await route.fulfill(json=store, headers=CORS)
            if '/rest/v1/owned' in u and m == 'POST':
                if fail_save: return await route.fulfill(status=500, json={'message': 'stand-in failure'}, headers=CORS)
                rows = json.loads(r.post_data); rows = rows if isinstance(rows, list) else [rows]
                ids = {x['id'] for x in rows}; store[:] = [x for x in store if x['id'] not in ids] + rows
                return await route.fulfill(status=201, json=None, headers=CORS)
            if '/rest/v1/owned' in u and m == 'DELETE': return await route.fulfill(status=204, headers=CORS)
            if '/rpc/' in u: return await route.fulfill(json=None, headers=CORS)
            if '/rest/v1/' in u: return await route.fulfill(json=[], headers=CORS)
            return await route.fulfill(status=404, body='', headers=CORS)
        async def route(r):
            u = r.request.url
            if 'localhost' in u: return await r.continue_()
            if 'supabase.co' in u: return await sb(r)
            if 'raw.githubusercontent.com' in u:
                f = RAW + u.split('/master/', 1)[1].split('?')[0]
                return await r.fulfill(path=f, content_type='application/json', headers=CORS) if os.path.isfile(f) else await r.fulfill(status=404, body='', headers=CORS)
            return await r.fulfill(status=404, body='')
        await ctx.route('**/*', route)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.calls = calls; pg.store = store
        res = []
        for name, fn in checks:
            try: res.append((name, await fn(pg)))
            except Exception as e: res.append((name, 'EXC ' + str(e)[:300]))
        res.append(('no page errors', not errs or errs[:2]))
        await b.close()
        for n, ok in res: print('PASS' if ok is True else 'FAIL', case, '·', n, '' if ok is True else ok)
        return all(ok is True for _, ok in res)

def goto(path, wait=3500):
    async def f(pg): await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait); return True
    return f
async def text(pg): return await pg.evaluate('document.body.innerText')
def has(*ss):
    async def f(pg):
        t = await text(pg); miss = [s for s in ss if s not in t]
        return True if not miss else 'missing ' + repr(miss) + ' in ' + t[:700].replace('\n', ' | ')
    return f
def lacks(*ss):
    async def f(pg):
        t = await text(pg); bad = [s for s in ss if s in t]; return True if not bad else 'found ' + repr(bad)
    return f
def tap(t, wait=1800):
    async def f(pg): await pg.get_by_text(t, exact=True).last.click(); await pg.wait_for_timeout(wait); return True
    return f
def fill(label, v):
    async def f(pg): await pg.get_by_label(label, exact=True).last.fill(v); return True
    return f
def seen(tid, yes=True):
    async def f(pg):
        n = await pg.locator(f'[data-testid="{tid}"]').count(); return True if (n > 0) == yes else f'{tid}: {n}'
    return f
def kept(n=None, qty=None):
    # what the device holds: n entries (None = the key is gone), qty = cards in all
    async def f(pg):
        v = await pg.evaluate("localStorage.getItem('guest:owned')")
        if n is None: return True if v is None else v[:120]
        a = json.loads(v or '[]')
        ok = len(a) == n and (qty is None or sum(x['qty'] for x in a) == qty)
        return True if ok else f'{len(a)} entries, {sum(x["qty"] for x in a)} cards'
    return f
def saves(n):
    # POSTs to the account's owned table so far, by rows sent
    async def f(pg):
        rows = [len(json.loads(c[2]) if isinstance(json.loads(c[2]), list) else [1]) for c in pg.calls if c[0] == 'POST' and c[1] == '/rest/v1/owned']
        return True if sum(rows) == n else rows
    return f
def no_call(part):
    async def f(pg):
        hit = [c[:2] for c in pg.calls if part in c[1] or part in (c[2] or '')]; return True if not hit else hit[:3]
    return f
def in_store(*ids):
    async def f(pg):
        have = {x['id'] for x in pg.store}; miss = [i for i in ids if i not in have]; return True if not miss else (miss, sorted(have))
    return f
def shot(name):
    async def f(pg): await pg.screenshot(path=f'/tmp/guest-{name}.png', full_page=False); return True
    return f
ITEM = lambda i: f'/item/new?card={K[i].replace(":", "%3A")}'

async def main():
    ok = []
    # 1. a visitor adds cards with no account
    ok.append(await run('visitor', [
        ('collection page', goto('/portfolio')), ('says no account needed', has('Add your first 10 cards without an account', 'Add a card')),
        ('open the add page', goto(ITEM(0))), ('can add', has('Add to my collection', 'Saved on this device only (10 cards at most)')), ('no sign-in wall', lacks('Sign in to save this')),
        ('add it', tap('Add to my collection')), ('on the device', kept(1, 1)), ('nothing sent', saves(0)),
        ('collection', goto('/portfolio')), ('own view', seen('guest-collection')), ('count', has('1 card · room for 9 more without an account', 'Saved on this device only', '1 of 10 cards', NAME[0])),
        ('priced', lacks('A$0.00')), ('shot', shot('collection')),
        ('home', goto('/')), ('home panel', seen('guest-home')), ('home words', has('Your cards on this device', 'See your cards')), ('shot home', shot('home')),
        ('still there after a reload', goto('/portfolio')), ('listed', has(NAME[0])),
        ('add 9 of another', goto(ITEM(1))), ('qty', fill('Quantity', '9')), ('add', tap('Add to my collection')), ('ten', kept(2, 10)),
        ('the 11th', goto(ITEM(2))), ('asked for an account', seen('guest-full')), ('words', has('You’ve saved 10 cards on this device', 'Create account')), ('no device line', seen('guest-line', False)), ('shot full', shot('full')),
        ('to sign-up', tap('Create account')), ('sign-up page', has('The 10 cards you added on this device move into your new account.')),
        ('collection full', goto('/portfolio')), ('full words', has('10 cards', 'Create a free account to add more')),
        ('no points or tracking', no_call('/rpc/track')), ('no scans logged', no_call('log_scanned')), ('still nothing sent', saves(0)),
    ]))
    # 2. over the limit by quantity; editing and removing a full list still works
    ok.append(await run('limit', [
        ('add page', goto(ITEM(2))), ('qty 2 with 9 kept', fill('Quantity', '2')), ('add', tap('Add to my collection')), ('refused', has('You can keep 10 cards on this device without an account')), ('unchanged', kept(1, 9)),
        ('edit the kept one', goto('/item/g0')), ('to 10', fill('Quantity', '10')), ('save', tap('Save')), ('ten', kept(1, 10)),
        ('edit again', goto('/item/g0')), ('to 11', fill('Quantity', '11')), ('save 11', tap('Save')), ('refused again', has('You can keep 10 cards on this device')), ('still ten', kept(1, 10)),
        ('down to 3', fill('Quantity', '3')), ('save 3', tap('Save')), ('three', kept(1, 3)),
        ('remove it', goto('/item/g0')), ('remove', tap('Remove from collection')), ('empty', kept(0)), ('nothing sent', saves(0)),
    ], guest=[row(0, 9)]))
    # 3. signing up moves them into the new account
    ok.append(await run('sign up', [
        ('sign-up page', goto('/signup')), ('says they move', has('The 4 cards you added on this device move into your new account.')),
        ('email', fill('Email', 'new@x.com')), ('password', fill('Password (at least 6 characters)', 'secret1')), ('again', fill('Type it again', 'secret1')),
        ('create', tap('Create account', 2200)), ('told once', has('4 cards from this device are now saved to your account')), ('moved', saves(3)), ('in the account', in_store('g0', 'g1', 'g2')), ('device emptied', kept(None)),
        ('collection', goto('/portfolio')), ('listed', has(NAME[0], NAME[1], NAME[2])), ('member view', seen('guest-collection', False)), ('no question', seen('guest-move', False)),
        ('moved once', saves(3)), ('no scans logged', no_call('log_scanned')),
    ], guest=[row(0), row(1, 2), row(2)]))
    # 4. signing in to an account that already has cards: asked first
    ok.append(await run('existing account, add', [
        ('home', goto('/')), ('asked', seen('guest-move')), ('words', has('You added 2 cards on this device before signing in', 'Add them', 'Remove them')), ('nothing sent yet', saves(0)), ('shot', shot('ask')),
        ('add them', tap('Add them', 2500)), ('sent', saves(2)), ('in the account', in_store('m0', 'm1', 'g0', 'g1')), ('device emptied', kept(None)), ('question gone', seen('guest-move', False)),
    ], signed=True, guest=[row(0), row(1)], account=[acct(0, K[2]), acct(1, K[3])]))
    ok.append(await run('existing account, remove', [
        ('collection', goto('/portfolio')), ('asked', seen('guest-move')),
        ('remove them', tap('Remove them', 2000)), ('nothing sent', saves(0)), ('device emptied', kept(None)), ('question gone', seen('guest-move', False)), ('account untouched', has(NAME[2])),
    ], signed=True, guest=[row(0), row(1)], account=[acct(0, K[2])]))
    # 5. already moved (the device's copy wasn't cleared): nothing asked, nothing sent twice
    ok.append(await run('moved before', [
        ('home', goto('/')), ('no question', seen('guest-move', False)), ('nothing sent', saves(0)), ('device emptied', kept(None)),
    ], signed=True, guest=[row(0)], account=[dict(acct(0), id='g0')]))
    # 6. the move fails: the cards stay on the device for the next try
    ok.append(await run('move fails', [
        ('home', goto('/')), ('still on the device', kept(2, 2)), ('not said moved', lacks('now saved to your account')),
    ], signed=True, guest=[row(0), row(1)], account=[], fail_save=True))
    # 7. computer width
    ok.append(await run('computer', [
        ('collection', goto('/portfolio')), ('own view', seen('guest-collection')), ('words', has('2 cards · room for 8 more without an account')),
        ('home', goto('/')), ('home panel', seen('guest-home')), ('shot', shot('wide')),
    ], guest=[row(0), row(1)], width=1440))
    print('ALL OK' if all(ok) else 'SOME FAILED'); sys.exit(0 if all(ok) else 1)
asyncio.run(main())
