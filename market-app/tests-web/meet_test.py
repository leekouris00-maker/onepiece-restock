# Browser check (28 Dec 2026): card photos and trading in person (src/proofview.jsx, src/meetview.jsx, app/fakes.jsx).
#   photos: add the three from a request, a refused one, see theirs, from my own ship and on someone else's;
#   meet: missing photos, plan, a home address, agree, the card check, my code, a wrong code, theirs typed and scanned
#   (a QR played through a fake camera), done, collection update; a member who isn't a tester; before the SQL.
# Usage: python tests-web/spa.py web-dist &  then  RAW=<repo root>/ python tests-web/meet_test.py OUTDIR   (ONLY=<case>)
import asyncio, datetime, io, json, os, subprocess, sys
from PIL import Image
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'
CAT = json.load(open(RAW + 'market_catalog.json'))
K = ['t:' + str(c[0]) for c in [c for c in CAT['cards'] if c[5] == 'card' and c[2]][:1200:24]]
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
ago = lambda h: (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=h)).isoformat()
def item(i, k, name): return {'id': i, 'card': K[k], 'name': name, 'qty': 1, 'cond': 'Raw', 'lang': 'EN', 'num': None}
FULL = {'front': 'ben/z1/f.jpg', 'back': 'ben/z1/b.jpg', 'note': 'ben/z1/n.jpg', 'at': ago(20)}
TRUST = {'sighted': None, 'verified': 0, 'met': 4, 'agreed': 9}
def picture(): b = io.BytesIO(); Image.new('RGB', (630, 880), (120, 60, 40)).save(b, 'JPEG'); return {'name': 'card.jpg', 'mimeType': 'image/jpeg', 'buffer': b.getvalue()}

def qr_video(text, path):      # a still QR as a short .y4m film for Chrome's fake camera
    js = "const Q=require('qrcode');const q=Q.create(process.argv[1],{errorCorrectionLevel:'M'}).modules;console.log(JSON.stringify([q.size,[...q.data]]))"
    size, data = json.loads(subprocess.check_output(['node', '-e', js, text]))
    im = Image.new('L', (640, 480), 235); s = 340 // size; x0, y0 = (640 - s * size) // 2, (480 - s * size) // 2
    for i, v in enumerate(data):
        if v: im.paste(20, (x0 + i % size * s, y0 + i // size * s, x0 + i % size * s + s, y0 + i // size * s + s))
    with open(path, 'wb') as f:
        f.write(b'YUV4MPEG2 W640 H480 F10:1 Ip A1:1 C420mpeg2\n')
        for _ in range(4): f.write(b'FRAME\n' + im.tobytes() + b'\x80' * (320 * 240 * 2))

async def run(case, steps, tester=True, sql=True, width=390, height=1300, video=None):
    if os.environ.get('ONLY') and os.environ['ONLY'] != case: return
    print(case)
    async with async_playwright() as p:
        args = ['--no-sandbox'] + (['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={video}'] if video else [])
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=args)
        ctx = await b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=2, permissions=['camera'] if video else [])
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script("localStorage.setItem('pref:toured', '1');" + f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        st = {'calls': [], 'refuse': False, 'tries': 5, 'they_ok': False, 'proofs': {'z1': dict(FULL)}, 'meet': None, 'need': ['o1', 'z1'], 'uploads': []}
        def req():
            r = {'id': 'r1', 'name': 'Ben', 'their_list': 'benlist00001', 'items': [item('o1', 40, 'My dear card')], 'offer': [item('z1', 1, 'Ben dear card'), item('z2', 2, 'Ben small card')], 'cash': None, 'cash_want': None,
                 'counters': None, 'countered': False, 'message': None, 'status': st.get('status', 'accepted'), 'reply': None, 'created_at': ago(3), 'updated_at': ago(2)}
            if sql: r.update(proofs=st['proofs'], need=st['need'], can_meet=tester, meet=st['meet'])
            return r
        async def sb(route):
            u, r = route.request.url, route.request
            H = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
            if r.method == 'OPTIONS': return await route.fulfill(status=200, headers=H, body='ok')
            async def ok(x, status=200): await route.fulfill(status=status, json=x, headers=H)
            if '/storage/v1/object/sign/' in u: return await ok({'signedURL': '/object/sign/cardproofs/' + u.split('/')[-1] + '?token=t'})
            if '/storage/v1/' in u:
                if r.method == 'POST': st['uploads'].append(u.split('/cardproofs/')[-1])
                if r.method == 'DELETE': st['calls'].append(('storage_delete', r.post_data))
                return await ok({'Key': 'x', 'Id': 'x'})
            body = json.loads(r.post_data or '{}') if r.method in ('POST', 'PATCH') and r.post_data else {}
            fn = u.split('/rpc/')[1].split('?')[0] if '/rpc/' in u else None
            if fn: st['calls'].append((fn, body))
            err = lambda m: ok({'code': 'P0001', 'message': m}, 400)
            m = st['meet']
            if fn == 'my_plan': return await ok({'live': True, 'owner': False, 'member': True, 'source': None})
            if fn == 'am_tester': return await ok(tester)
            if fn == 'am_owner': return await ok({'owner': False, 'claimable': False})
            if fn == 'my_trades': return await ok({'got': [req()], 'sent': []})
            if fn == 'card_proof_saved':
                if st['refuse']: st['refuse'] = False; return await err('That photo is already used. Take a new one of this card.')
                st['proofs'].setdefault(body['oid'], {'at': ago(0)})[body['p_face']] = body['p_path']; return await ok(st['proofs'][body['oid']])
            if fn == 'card_proof_remove': st['proofs'].pop(body['oid'], None); return await ok(None)
            if fn == 'meet_plan': st['meet'] = {'place': body['p_place'], 'at': body['p_at'], 'mine': True, 'agreed': False, 'rev': (m or {}).get('rev', 0) + 1, 'done_at': None, 'i_ok': False, 'they_ok': False, 'moved': False}; return await ok(None)
            if fn == 'meet_agree': m['agreed'] = True; return await ok(None)
            if fn == 'meet_off': st['meet'] = None; return await ok(None)
            if fn == 'meet_code': return await ok({'code': '204816', 'left': 300})
            if fn == 'meet_confirm':
                if body['p_code'] == '204816': return await ok({'ok': False, 'why': 'own'})
                if body['p_code'] != '735190': st['tries'] -= 1; return await ok({'ok': False, 'why': 'wrong', 'left': st['tries'] - 1})
                st['meet'] = {**(m or {'place': None, 'rev': 0, 'moved': False}), 'i_ok': True, 'done_at': ago(0) if st['they_ok'] else None}; return await ok({'ok': True, 'done': st['they_ok']})
            if fn == 'meet_move': m['moved'] = True; return await ok({'gone': 1, 'got': 2})
            if fn == 'get_ship':
                mine = body['lid'] == 'mylist000001'
                cards = [dict(item('o1', 40, 'My dear card'), kind='Card'), dict(item('o2', 41, 'My small card'), kind='Card')] if mine else [dict(item('z1', 1, 'Ben dear card'), kind='Card'), dict(item('z2', 2, 'Ben small card'), kind='Card'), dict(item('z3', 3, 'Ben bare card'), kind='Card')]
                return await ok({'id': body['lid'], 'name': 'Lee' if mine else 'Ben', 'ship': 'Harbour Master' if mine else 'The Late Tide', 'look': 'navy', 'live': True, 'listed': True, 'mine': mine, 'place': None, 'state': 'VIC', 'updated': ago(5), 'trust': TRUST, 'open': None, 'wants': [],
                                 'proofs': {k: v for k, v in st['proofs'].items() if k in [x['id'] for x in cards]}, 'need': ['o1', 'z1', 'z3'], 'trunks': [{'id': 'g:Trade', 'name': 'Trade', 'color': None, 'grid': None, 'sort': None, 'source': None, 'count': len(cards), 'cards': cards}]})
            if '/rest/v1/trade_lists' in u: return await ok({'user_id': UID, 'id': 'mylist000001', 'name': 'Lee', 'ship_name': 'Harbour Master', 'live': True, 'listed': True, 'place': None, 'state': 'VIC', 'groups': ['Trade'], 'binders': [], 'hidden': []})
            if '/rest/v1/owned' in u: st['calls'].append(('owned', None)); return await ok([{'id': 'o1', 'card': K[40], 'name': 'My dear card', 'qty': 1, 'kind': 'Card', 'cond': 'Raw', 'lang': 'EN', 'grp': 'Trade', 'status': 'owned', 'added': '2026-11-01'}])
            if fn: return await ok(None)
            if '/auth/' in u: return await ok(sess['user'])
            return await ok([])
        async def other(r):
            u = r.request.url
            if 'localhost' in u or u.startswith('blob:') or u.startswith('data:'): return await r.continue_()
            if 'supabase.co' in u and r.request.resource_type != 'image': return await sb(r)
            if 'raw.githubusercontent.com' in u:
                f = RAW + u.split('/master/', 1)[1].split('?')[0]
                return await r.fulfill(path=f, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}) if os.path.isfile(f) else await r.fulfill(status=404, body='')
            if r.request.resource_type == 'image':
                h = sum(map(ord, u)) * 47 % 360
                return await r.fulfill(content_type='image/svg+xml', headers={'Access-Control-Allow-Origin': '*'}, body=f'<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880" viewBox="0 0 63 88"><rect width="63" height="88" rx="3" fill="hsl({h},35%,24%)"/><rect x="3" y="3" width="57" height="82" rx="2" fill="hsl({h},45%,46%)"/><circle cx="31" cy="36" r="19" fill="hsl({(h + 40) % 360},55%,66%)"/><rect x="7" y="63" width="49" height="16" rx="2" fill="hsl({h},30%,88%)"/></svg>')
            return await r.fulfill(status=404, body='')
        await ctx.route('**/*', other)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        try: await steps(pg, st)
        except Exception as e: check(False, f'{case}: {str(e)[:400]}'); await pg.screenshot(path=f'{OUT}/meet_{case}_stuck.png')
        check(not errs, f'{case}: no page errors {errs[:2]}')
        await b.close()

BASE = 'http://localhost:8765/'
last = lambda st, fn: next((b for f, b in reversed(st['calls']) if f == fn), None)
async def shot(pg, name): await pg.wait_for_timeout(900); await pg.screenshot(path=f'{OUT}/meet_{name}.png')
async def add(pg, label):
    async with pg.expect_file_chooser() as fc: await pg.get_by_role('button', name=f'photo: {label}, My dear card').click()
    await (await fc.value).set_files(picture())

async def photos(pg, st):
    await pg.goto(BASE + 'trades'); await pg.get_by_test_id('meet-panel').wait_for()
    check('My dear card' in await pg.get_by_test_id('my-gap').inner_text() and await pg.get_by_role('button', name='Plan where and when').count() == 0, 'no plan until my dear card has photos')
    await shot(pg, 'gap')
    await pg.get_by_test_id('my-gap').get_by_role('button', name='Add photos').click()
    await pg.get_by_text('Photos of My dear card', exact=True).wait_for(); await pg.wait_for_timeout(600)
    check('“Harbour Master” and today’s date' in await pg.evaluate('document.body.innerText'), 'the note asks for my ship’s name')
    st['refuse'] = True; await add(pg, 'Front'); await pg.get_by_text('That photo is already used').wait_for()
    check(last(st, 'storage_delete') is not None, 'a refused photo’s file is removed')
    for f in ('Front', 'Back', 'With a note'): await add(pg, f); await pg.get_by_role('button', name=f'Change photo: {f}, My dear card').wait_for()
    await shot(pg, 'photos')
    check(all(u.startswith(UID + '/o1/') for u in st['uploads']), 'files go in my folder, under that card')
    await pg.get_by_role('button', name='Done').click()
    await pg.get_by_role('button', name='Plan where and when').wait_for()
    check(True, 'with photos on both sides, a plan can be made')
    await pg.get_by_role('button', name='See photos of Ben dear card').click()
    await pg.get_by_role('tab', name='With a note').click()
    await pg.get_by_role('img', name='With a note of Ben dear card').wait_for()
    await shot(pg, 'theirs'); check(True, 'their photos open, face by face')

async def ships(pg, st):
    await pg.goto(BASE + 'ship/benlist00001?trunk=g:Trade'); await pg.get_by_test_id('trunk-card').first.wait_for()
    check(await pg.get_by_test_id('proof-tag').count() == 1, 'a camera only on the card with photos')
    await pg.get_by_role('button', name='See photos of Ben dear card').click(); await pg.get_by_text('they don’t prove it’s genuine').wait_for()
    check(await pg.get_by_test_id('pick-bar').count() == 0, 'looking at photos doesn’t pick the card')
    await pg.goto(BASE + 'ship/mylist000001'); await pg.get_by_text('1 card could use photos').wait_for()
    check('Met 4 traders' in await pg.evaluate('document.body.innerText'), 'the trust line says who they’ve met')
    await pg.goto(BASE + 'ship/mylist000001?trunk=g:Trade'); await pg.get_by_role('button', name='Add photos of My dear card').wait_for(); await shot(pg, 'mytrunk')
    await pg.get_by_role('button', name='Add photos of My dear card').click(); await add(pg, 'Front'); await pg.get_by_role('button', name='Change photo: Front, My dear card').wait_for()
    check('o1' in st['proofs'], 'added from my own ship')

READY = lambda st: st['proofs'].__setitem__('o1', dict(FULL))
async def plan(pg, st):
    st['proofs'] = {'o1': dict(FULL)}
    await pg.goto(BASE + 'trades'); await pg.get_by_test_id('their-gap').wait_for()
    check('Ben dear card' in await pg.get_by_test_id('their-gap').inner_text(), 'waiting on their photos is said')
    st['proofs']['z1'] = dict(FULL); await pg.reload()
    await pg.get_by_role('button', name='Plan where and when').click()
    f = pg.get_by_label('A public place'); await f.fill('12 Smith St, Clayton'); check(await pg.get_by_test_id('home-warning').count() == 1, 'a street address gets a second look')
    await f.fill('Clayton library'); check(await pg.get_by_test_id('home-warning').count() == 0, 'a library doesn’t')
    await shot(pg, 'plan')
    await pg.get_by_role('button', name='Suggest this').click(); await pg.get_by_text('Waiting for Ben to agree').wait_for()
    x = last(st, 'meet_plan'); local = await pg.evaluate('s => { const d = new Date(s); return [d.getHours(), d.getMinutes()] }', x['p_at'])
    check(x['p_place'] == 'Clayton library' and local == [13, 0], 'tomorrow, 1 pm, by the phone’s clock')
    st['meet'].update(mine=False, place='Food court'); await pg.reload()
    await pg.get_by_role('button', name='That works').click(); await pg.get_by_text('You’ve both agreed').wait_for()
    check(last(st, 'meet_agree')['p_rev'] == 1, 'agreeing names the version seen')
    await shot(pg, 'agreed')
    await pg.get_by_role('button', name='Can’t make it').click(); await pg.get_by_role('button', name='Plan where and when').wait_for(); check(True, 'called off')

async def to_codes(pg):
    await pg.goto(BASE + 'trades'); await pg.get_by_role('button', name='We’re together now').click()
    await pg.get_by_role('checkbox').first.wait_for(); await pg.wait_for_timeout(600)
    b = pg.get_by_role('button', name='Get my code'); check(await b.is_disabled(), 'no code until every box is ticked')
    for i in range(await pg.get_by_role('checkbox').count()): await pg.get_by_role('checkbox').nth(i).click()
    return b
async def codes(pg, st):
    READY(st); b = await to_codes(pg); await shot(pg, 'check'); await b.click()
    await pg.get_by_test_id('my-code').wait_for(); await pg.wait_for_timeout(500)
    check(await pg.get_by_test_id('my-code').inner_text() == '204 816', 'my code')
    f = pg.get_by_label('Their 6-digit code')
    await f.fill('111111'); await pg.get_by_test_id('code-say').wait_for(); check('3 tries left' in await pg.get_by_test_id('code-say').inner_text(), 'a wrong code says how many tries are left')
    await f.fill('204816'); await pg.get_by_text('That’s your own code').wait_for()
    await shot(pg, 'codes')
    await f.fill('735 190'); await pg.get_by_test_id('i-ok').wait_for(); check(True, 'my side confirmed, waiting for them')
    st['meet'].update(done_at=ago(0)); await pg.get_by_test_id('meet-done').wait_for(timeout=9000); check(True, 'it finishes by itself when they type mine')
    await shot(pg, 'done')
    await pg.get_by_role('button', name='Done').click(); await pg.get_by_test_id('meet-finished').wait_for()
    t = await pg.evaluate('document.body.innerText')
    check('Decline' not in t and 'Make it a verified' not in t and 'Update reply' not in t, 'a finished trade has nothing left to answer')
    n = sum(1 for f, _ in st['calls'] if f == 'owned')
    await pg.get_by_role('button', name='Update my collection').click(); check('takes 1 card out of your collection and adds 2 cards' in await pg.get_by_test_id('meet-finished').inner_text(), 'it says what will change first')
    await pg.get_by_role('button', name='Update it').click(); await pg.get_by_text('Your collection is up to date').wait_for(); await pg.wait_for_timeout(1200)
    check(sum(1 for f, _ in st['calls'] if f == 'owned') > n, 'and the collection reloads'); await shot(pg, 'finished')

async def scan(pg, st):
    READY(st); st['they_ok'] = True; b = await to_codes(pg); await b.click()
    await pg.get_by_role('button', name='Scan it').click(); await pg.get_by_test_id('meet-done').wait_for(timeout=15000)
    check(last(st, 'meet_confirm')['p_code'] == '735190', 'their code read from the QR through the camera')
async def other_qr(pg, st):
    READY(st); b = await to_codes(pg); await b.click(); await pg.get_by_role('button', name='Scan it').click(); await pg.wait_for_timeout(4000)
    await shot(pg, 'scan'); check(last(st, 'meet_confirm') is None and await pg.get_by_test_id('qr-scan').count() == 1, 'some other QR code is ignored')

async def fakes(pg, st):
    await pg.goto(BASE + 'fakes'); await pg.get_by_text('Bottom-left stamp').wait_for(); await shot(pg, 'fakes'); check(await pg.get_by_role('link', name='CGC Cards').count() == 1, 'the guide names its sources')
async def member(pg, st):
    await pg.goto(BASE + 'trades'); await pg.get_by_test_id('offered').wait_for(); await pg.wait_for_timeout(600)
    check(await pg.get_by_test_id('meet-panel').count() == 0 and await pg.get_by_test_id('proof-tag').count() == 0, 'a member who isn’t a tester sees no change')

async def main():
    qr_video('onemate-meet:735190', '/tmp/qr_meet.y4m'); qr_video('https://example.com/735190', '/tmp/qr_other.y4m')
    await run('photos', photos); await run('ships', ships); await run('plan', plan); await run('codes', codes)
    await run('scan', scan, video='/tmp/qr_meet.y4m'); await run('other_qr', other_qr, video='/tmp/qr_other.y4m')
    await run('fakes', fakes); await run('member', member, tester=False); await run('nosql', member, sql=False)
    print('ALL OK' if not fails else f'{len(fails)} FAILED: {fails}'); sys.exit(1 if fails else 0)
asyncio.run(main())
