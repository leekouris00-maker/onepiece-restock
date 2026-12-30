# Two phones, one real database (28 Dec 2026): two signed-in browsers trade with each other from the first offer to the
# finished swap, with nothing about trading made up: every call runs the real SQL functions as that person, row security included.
# Needs local Postgres with the whole chain loaded in a fresh database (see README): DB=two PGHOST=/tmp/pg
# Usage: python tests-web/spa.py web-dist &  then  RAW=<repo root>/ python tests-web/two_phones_test.py OUTDIR
import asyncio, io, json, os, sys, uuid
import psycopg2
from PIL import Image
from playwright.async_api import async_playwright, expect
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
RAW = os.environ.get('RAW', '/tmp/raw/')
ANN, BEN = '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c'
db = psycopg2.connect(host=os.environ.get('PGHOST', '/tmp/pg'), user='postgres', dbname=os.environ.get('DB', 'two')); db.autocommit = True
CAT = json.load(open(RAW + 'market_catalog.json'))
K = ['t:' + str(c[0]) for c in [c for c in CAT['cards'] if c[5] == 'card' and c[2]][:1200:24]]
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
def q(sql, *a):
    with db.cursor() as c: c.execute(sql, a); return c.fetchall() if c.description else None
one = lambda sql, *a: (q(sql, *a) or [[None]])[0][0]

def seed():
    q("insert into auth.users (id, email) values (%s, 'ann@x'), (%s, 'ben@x'), ('00000000-0000-0000-0000-00000000000a', 'owner@x')", ANN, BEN)
    q("insert into public.owners values ('00000000-0000-0000-0000-00000000000a')"); q("delete from public.testers"); q("insert into public.testers (user_id) values (%s), (%s)", ANN, BEN)
    for oid, u, k, nm, qty in (('a1', ANN, 5, 'Ann dear', 1), ('a2', ANN, 6, 'Ann small', 3), ('b1', BEN, 7, 'Ben dear', 1), ('b2', BEN, 8, 'Ben small', 1)):
        q("insert into public.owned (id, user_id, card, name, qty, kind, cond, lang, grp) values (%s, %s, %s, %s, %s, 'Card', 'Raw', 'EN', 'Trade')", oid, u, K[k], nm, qty)
    for k, v in ((5, 80), (6, 4), (7, 95), (8, 3)): q("insert into public.desk_prices (card, name, aud) values (%s, 'x', %s) on conflict (card) do update set aud = excluded.aud, at = now()", K[k], v)
    q("insert into public.binders (id, user_id, name, color, source, slots) values ('ab', %s, 'Alt arts', 'noir', '{\"kind\":\"pick\"}', '[\"o:a1\",\"o:a2\"]')", ANN)
    q("insert into public.trade_lists (user_id, id, name, ship_name, live, listed, place, state, groups, binders) values (%s, 'annlist00001', 'Ann', 'The Late Tide', true, true, 'Clayton', 'VIC', '{}', '{ab}'), (%s, 'benlist00001', 'Ben', null, true, true, 'Carlton', 'VIC', '{Trade}', '{}')", ANN, BEN)

def as_person(uid, sql, args=()):      # one statement as that person, with row security on
    db.autocommit = False
    try:
        with db.cursor() as c:
            c.execute("select set_config('request.jwt.claim.sub', %s, true), set_config('role', 'authenticated', true)", (uid,))
            c.execute(sql, args); r = c.fetchall() if c.description else []
        db.commit(); return r
    except Exception: db.rollback(); raise
    finally: db.autocommit = True
def rpc(uid, fn, body):
    for names, types in q("select p.proargnames, array(select format_type(t, null) from unnest(p.proargtypes) t) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = %s", fn):
        kinds = dict(zip(names or [], types))
        if set(body) <= set(kinds):
            val = lambda k: json.dumps(body[k]) if kinds[k] in ('jsonb', 'json') and body[k] is not None else body[k]
            return as_person(uid, f"select to_jsonb(public.{fn}({', '.join(f'{k} => %s::{kinds[k]}' for k in body)}))", [val(k) for k in body])[0][0]
    raise LookupError(fn)

async def phone(browser, uid, name):
    ctx = await browser.new_context(viewport={'width': 390, 'height': 1000}, device_scale_factor=2, timezone_id='Australia/Melbourne')
    sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': {'id': uid, 'email': name + '@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
    await ctx.add_init_script("localStorage.setItem('pref:toured', '1');" + f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
    async def sb(route):
        r = route.request; u = r.url; path = u.split('.co', 1)[1].split('?')[0]
        H = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
        async def ok(x, status=200): await route.fulfill(status=status, json=x, headers=H)
        if r.method == 'OPTIONS': return await route.fulfill(status=200, headers=H, body='ok')
        try:
            if path.startswith('/rest/v1/rpc/'):
                fn = path.split('/')[-1]
                if fn == 'my_plan': return await ok({'live': True, 'owner': False, 'member': True, 'source': None})
                return await ok(rpc(uid, fn, json.loads(r.post_data or '{}')))
            if path.startswith('/rest/v1/'):
                t = path.split('/')[-1]
                if r.method != 'GET' or not t.replace('_', '').isalnum(): return await ok([])
                rows = as_person(uid, f"select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.{t} x")[0][0]
                return await ok((rows or [None])[0] if 'pgrst.object' in (r.headers.get('accept') or '') else rows)
            if path.startswith('/storage/v1/object/sign/'):
                bucket, f = path[len('/storage/v1/object/sign/'):].split('/', 1)
                seen = as_person(uid, 'select count(*) from storage.objects where bucket_id = %s and name = %s', (bucket, f))[0][0]
                return await ok({'signedURL': f'/object/sign/{bucket}/{f}?token=t'}) if seen else await ok({'message': 'Object not found'}, 400)
            if path.startswith('/storage/v1/object/'):
                bucket = path.split('/')[4]
                if r.method == 'POST':
                    as_person(uid, 'insert into storage.objects (bucket_id, name, owner, metadata) values (%s, %s, %s, %s)', (bucket, path.split(f'/{bucket}/', 1)[1], uid, json.dumps({'eTag': str(uuid.uuid4())})))
                    return await ok({'Key': 'x', 'Id': 'x'})
                if r.method == 'DELETE': as_person(uid, 'delete from storage.objects where bucket_id = %s and name = any(%s)', (bucket, json.loads(r.post_data)['prefixes'])); return await ok([])
            if '/auth/' in path: return await ok(sess['user'])
        except LookupError: return await ok({'code': 'PGRST202', 'message': 'Could not find the function'}, 404)
        except psycopg2.Error as e: return await ok({'code': e.pgcode, 'message': e.diag.message_primary}, 404 if e.pgcode == '42P01' else 400)
        return await ok([])
    async def other(r):
        u = r.request.url
        if 'localhost' in u or u[:5] in ('blob:', 'data:'): return await r.continue_()
        if 'supabase.co' in u and r.request.resource_type != 'image': return await sb(r)
        if 'raw.githubusercontent.com' in u:
            f = RAW + u.split('/master/', 1)[1].split('?')[0]
            return await r.fulfill(path=f, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}) if os.path.isfile(f) else await r.fulfill(status=404, body='')
        if r.request.resource_type == 'image':
            h = sum(map(ord, u)) * 47 % 360
            return await r.fulfill(content_type='image/svg+xml', headers={'Access-Control-Allow-Origin': '*'}, body=f'<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880" viewBox="0 0 63 88"><rect width="63" height="88" rx="3" fill="hsl({h},45%,40%)"/><circle cx="31" cy="36" r="19" fill="hsl({(h + 40) % 360},55%,66%)"/></svg>')
        return await r.fulfill(status=404, body='')
    await ctx.route('**/*', other)
    pg = await ctx.new_page(); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e))); return pg

BASE = 'http://localhost:8765/'
def picture(shade): b = io.BytesIO(); Image.new('RGB', (630, 880), (shade, 60, 40)).save(b, 'JPEG'); return {'name': 'card.jpg', 'mimeType': 'image/jpeg', 'buffer': b.getvalue()}
async def add_photos(pg, card):
    await pg.get_by_test_id('my-gap').get_by_role('button', name='Add photos').click()
    for i, f in enumerate(('Front', 'Back', 'With a note')):
        async with pg.expect_file_chooser() as fc: await pg.get_by_role('button', name=f'Add photo: {f}, {card}').click()
        await (await fc.value).set_files(picture(60 + i * 50)); await pg.get_by_role('button', name=f'Change photo: {f}, {card}').wait_for()
    await pg.get_by_role('button', name='Done').click()
async def reopen(pg, tab=None):
    await pg.goto(BASE + 'trades')
    if tab: await pg.get_by_role('tab', name=tab).click()
async def to_code(pg):
    await pg.get_by_role('button', name='We’re together now').click(); await pg.get_by_role('checkbox').first.wait_for(); await pg.wait_for_timeout(600)
    for i in range(await pg.get_by_role('checkbox').count()): await pg.get_by_role('checkbox').nth(i).click()
    await pg.get_by_role('button', name='Get my code').click(); await expect(pg.get_by_test_id('my-code')).to_have_text(__import__('re').compile(r'^\d{3} \d{3}$'))
    return await pg.get_by_test_id('my-code').inner_text()

async def main():
    seed()
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ann, ben = await phone(br, ANN, 'ann'), await phone(br, BEN, 'ben')
        try:
            print('Ben finds Ann’s ship and makes an offer')
            await ben.goto(BASE + 'market'); await ben.get_by_role('tab', name='Trades').click(); await ben.get_by_test_id('ship-tile').first.click()
            await expect(ben.get_by_test_id('ship-name')).to_have_text('The Late Tide'); await ben.get_by_test_id('trunk').first.click()
            await ben.get_by_role('button', name='Ann dear').locator('visible=true').first.click(); await ben.get_by_role('button', name='Ann small').locator('visible=true').first.click()
            await ben.get_by_role('button', name='Make an offer').locator('visible=true').click(); await ben.wait_for_timeout(600)
            await ben.get_by_role('button', name='Add your cards').click(); await ben.wait_for_timeout(700); await ben.get_by_role('button', name='Ben dear').click(); await ben.get_by_role('button', name='Use 1 card').click(); await ben.wait_for_timeout(600)
            await ben.get_by_role('button', name='Send offer').click(); await ben.get_by_text('Offer sent to Ann').wait_for()
            check(one('select jsonb_array_length(items) * 10 + jsonb_array_length(offer) from public.trade_requests') == 21, 'two cards asked for, one offered')
            print('Ann accepts; both add photos; they agree a place')
            await reopen(ann); await ann.get_by_role('button', name='Accept').click(); await ann.get_by_test_id('meet-panel').wait_for()
            check(await ann.get_by_role('button', name='Plan where and when').count() == 0, 'no plan yet: photos first')
            await add_photos(ann, 'Ann dear'); await ann.get_by_test_id('their-gap').wait_for(); check('Ben dear' in await ann.get_by_test_id('their-gap').inner_text(), 'Ann waits for Ben’s photos')
            await reopen(ben, 'Sent'); await add_photos(ben, 'Ben dear')
            await ben.get_by_role('button', name='See photos of Ann dear').click(); await ben.get_by_role('img', name='Front of Ann dear').wait_for(); check(True, 'Ben can open Ann’s photos')
            await reopen(ben, 'Sent'); await ben.get_by_role('button', name='Plan where and when').click(); await ben.get_by_label('A public place').fill('Clayton library'); await ben.get_by_role('button', name='Suggest this').click(); await ben.get_by_text('Waiting for Ann to agree').wait_for()
            await reopen(ann); await ann.get_by_role('button', name='That works').click(); await ann.get_by_text('You’ve both agreed').wait_for()
            check(one("select to_char(at at time zone 'Australia/Melbourne', 'HH24:MI') from public.trade_meets") == '13:00', 'agreed: Clayton library, 1 pm Melbourne time')
            await ann.screenshot(path=f'{OUT}/two_agreed.png')
            print('They meet and swap codes')
            await reopen(ben, 'Sent'); a, b = await to_code(ann), await to_code(ben); check(a != b, 'each phone has its own code')
            wrong = '000000' if '000 000' not in (a, b) else '999999'
            await ben.get_by_label('Their 6-digit code').fill(wrong); await ben.get_by_text('That’s not the code on their phone').wait_for(); check(True, 'a wrong code is refused')
            await ben.get_by_label('Their 6-digit code').fill(a); await ben.get_by_test_id('i-ok').wait_for(); check(one('select done_at is null from public.trade_meets'), 'one phone isn’t enough')
            await ben.screenshot(path=f'{OUT}/two_waiting.png')
            await ann.get_by_label('Their 6-digit code').fill(b); await ann.get_by_test_id('meet-done').wait_for(); await ben.get_by_test_id('meet-done').wait_for(timeout=12000); check(True, 'finished on both phones, Ben’s by itself')
            print('Both update their collections')
            for pg in (ann, ben):
                await pg.get_by_role('button', name='Done').click(); await pg.get_by_role('button', name='Update my collection').click(); await pg.get_by_role('button', name='Update it').click(); await pg.get_by_text('Your collection is up to date').wait_for()
            have = lambda u: one("select string_agg(name || ' x' || qty || ' ' || grp, ', ' order by name) from public.owned where user_id = %s", u)
            check(have(ANN) == 'Ann small x2 Trade, Ben dear x1 Traded for', f'Ann now has: {have(ANN)}')
            check(have(BEN) == 'Ann dear x1 Traded for, Ann small x1 Traded for, Ben small x1 Trade', f'Ben now has: {have(BEN)}')
            await ben.goto(BASE + 'ship/annlist00001'); await ben.get_by_text('Met 1 trader').wait_for(); hits = await ben.evaluate("[...document.querySelectorAll('*')].filter(e => !e.children.length && e.textContent.includes('Ann dear')).map(e => [e.tagName, !!e.offsetParent, (e.closest('[data-testid]') || {dataset: {}}).dataset.testid || ''])")
            print('       where the name still is:', hits)
            check(await ben.get_by_text('Ann dear').locator('visible=true').count() == 0, 'Ann’s ship says “Met 1 trader”, and the traded card isn’t shown on it')
            await ben.get_by_test_id('trunk').first.click(); await ben.get_by_test_id('trunk-card').first.wait_for()
            names = [await x.get_attribute('aria-label') for x in await ben.get_by_test_id('trunk-card').all()]
            check(len(names) == 1 and names[0].startswith('Ann small'), f'its trunk holds only what Ann still has: {names}')
            await ben.screenshot(path=f'{OUT}/two_ship.png')
        except Exception as e:
            check(False, str(e)[:500]); await ann.screenshot(path=f'{OUT}/two_ann_stuck.png'); await ben.screenshot(path=f'{OUT}/two_ben_stuck.png')
        check(not ann.errs and not ben.errs, f'no page errors {ann.errs[:1]}{ben.errs[:1]}'); await br.close()
    print('ALL OK' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)
asyncio.run(main())
