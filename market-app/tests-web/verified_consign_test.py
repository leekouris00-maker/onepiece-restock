import re
# Browser check (18 Dec 2026): verified trades and consignment (src/desk.js, app/verified.jsx, app/consign.jsx,
# app/desk.jsx), the 1-binder limit for free accounts, and "Put up for trade" on a binder.
#   free    = a free account that isn't a tester: 1 binder, can put it up for trade, sees no verified trades or consignment
#   tester  = a free tester: an accepted trade request becomes a verified trade and is walked to the end; asks us to sell a card
#   member  = a Pro tester: the member fee and the 10% commission
#   owner   = the Trade desk: check and pass a trade, accept a consignment, save the setup
# The database is a small stand-in here; the real rules are checked in verified_consign_test.sql.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/verified_consign_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
ADDRESS = 'OneMate, PO Box 1, Testville VIC 3000'
PHOTO = os.path.join(OUT, 'photo.png')
sys.path.insert(0, REPO)
import desk_prices   # the Kaido's price moves every day: work the expected amounts out from today's
EST = next(r['aud'] for r in desk_prices.rows() if r['card'] == 't:527041'); FLOOR = round(EST * 0.9)
aud = lambda n: 'A$' + (f'{n:.0f}' if n == int(n) else f'{n:.2f}')
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)

def owned_rows():
    base = dict(qty=1, kind='Card', notes='', status='owned', added='2026-11-20', grp='Binder', paid=None, value=None, sold_for=None, num=None, photo=None, updated_at='2026-11-20T00:00:00Z', lang='EN', cond='Raw')
    return [dict(base, id='o1', card='t:527035', name='Nami (SP)'), dict(base, id='o3', card='t:527041', name='Kaido (044) (SP)'), dict(base, id='o5', card='t:527007', name='Sabo (001) (Alternate Art)')]
KAIDO = {'id': 'x1', 'card': 't:527041', 'name': 'Kaido (044) (SP)', 'qty': 1, 'num': 'OP04-044', 'cond': 'Raw', 'lang': 'EN'}
SABO = {'id': 'o5', 'card': 't:527007', 'name': 'Sabo (001) (Alternate Art)', 'qty': 1, 'num': None, 'cond': 'Raw', 'lang': 'EN'}

async def run(case, member=False, tester=False, owner=False):
    print(case)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 2200}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        settings = [{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}]
        can = tester or owner
        calls = []                       # every database call the app made: (name, body)
        vt = {'v': None}                 # the one verified trade, as my_vts would return it
        cons = []                        # my consignments
        tl = {'row': None}               # my trade list row
        desk = {'config': {'open': False, 'address': None, 'pay_link': None, 'post_fee': 9.5},
                'trades': [{'id': 'OM-DESK01', 'status': 'check', 'a_name': 'Ann', 'b_name': 'Ben', 'a_email': 'ann@x', 'b_email': 'ben@x', 'a_items': [SABO], 'b_items': [KAIDO], 'a_value': 20.7, 'b_value': 126.1,
                            'a_fee': 8, 'b_fee': 7, 'b_pro': True, 'post_fee': 9.5, 'a_paid_at': 'x', 'b_paid_at': 'x', 'a_here_at': 'x', 'b_here_at': 'x', 'a_track': 'AB1', 'b_track': 'CD2', 'checks': [], 'a_unpriced': 0, 'b_unpriced': 0,
                            'photos': [dict(side='b', item='x1', face=f, path='ben/OM-DESK01/' + f) for f in ('front', 'back')],
                            'updated_at': '2026-12-18T00:00:00Z', 'log': [{'at': '2026-12-18T00:00:00Z', 'act': 'posted', 'side': 'a'}]}],
                'consignments': [{'id': 'CS-DESK01', 'status': 'asked', 'name': 'Yamato (SP)', 'card': 't:527036', 'num': 'OP01-121', 'cond': 'Raw', 'lang': 'EN', 'est': 265.6, 'floor': 240, 'note': 'Pack fresh',
                                  'email': 'ann@x', 'member': False, 'updated_at': '2026-12-18T00:00:00Z'}]}
        def new_vt():
            return {'id': 'OM-TEST01', 'request_id': 'r1', 'side': 'a', 'status': 'lines', 'a_name': 'Lee', 'b_name': 'Ben', 'a_items': [], 'b_items': [KAIDO], 'a_ok': False, 'b_ok': False,
                    'a_paid': False, 'b_paid': False, 'a_posted': False, 'b_posted': False, 'a_here': False, 'b_here': False, 'a_got': False, 'b_got': False, 'post_fee': None,
                    'rev': 1, 'a_value': 0, 'b_value': 126.1, 'a_unpriced': 0, 'b_unpriced': 0, 'need': ['x1'], 'checks': [], 'photos': [dict(side='b', item='x1', face=f, path='ben/OM-TEST01/' + f) for f in ('front', 'back')]}
        missing = {'code': 'PGRST202', 'message': 'Could not find the function public.x in the schema cache'}
        async def sb(route):
            u = route.request.url; m = route.request.method
            body = json.loads(route.request.post_data or '{}') if '/storage/' not in u and m in ('POST', 'PATCH') and route.request.post_data else {}
            if m == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rest/v1/owned' in u and m == 'GET': return await route.fulfill(json=owned_rows())
            if '/rest/v1/binders' in u and m == 'GET':
                return await route.fulfill(json=[dict(id='b1', name='Trade binder', position=0, color='oxblood', grid='3x3', sort='number', show_prices=True, created_at='2026-12-01', slots=['o:o1', 'o:o3', 'o:o5'], source={'kind': 'pick'})])
            if '/rest/v1/trade_lists' in u:
                if m == 'GET': return await route.fulfill(json=tl['row'], headers={'content-type': 'application/json'}) if tl['row'] else await route.fulfill(status=200, body='null', headers={'content-type': 'application/json'})
                calls.append(('trade_lists', body))
                tl['row'] = dict({'user_id': UID, 'id': 'abcdefabcdef', 'name': None, 'live': False, 'groups': [], 'binders': [], 'hidden': [], 'listed': False, 'place': None, 'state': None}, **(tl['row'] or {}), **body)
                return await route.fulfill(status=201, json=tl['row'])
            if '/rpc/' in u:
                fn = u.split('/rpc/')[1].split('?')[0]; calls.append((fn, body))
                if fn == 'my_plan': return await route.fulfill(json={'live': True, 'owner': owner, 'member': member or owner, 'source': 'stripe' if member else None})
                if fn == 'am_tester': return await route.fulfill(json=can)
                if fn == 'am_owner': return await route.fulfill(json={'owner': owner, 'claimable': False})
                if fn == 'desk_info': return await route.fulfill(json={'can': can, 'open': False, 'post_fee': 9.5, 'cap': 1000, 'min': 50, 'pro': member or owner})
                if fn == 'my_trades':
                    return await route.fulfill(json={'got': [], 'sent': [{'id': 'r1', 'name': 'Ben', 'list_id': 'benlist00001', 'place': 'Clayton', 'items': [KAIDO], 'cash': None, 'message': 'Swap?', 'status': 'accepted', 'reply': 'Sure',
                                                                          'created_at': '2026-12-17T00:00:00Z', 'updated_at': '2026-12-17T00:00:00Z'}]})
                v = vt['v']
                if fn == 'my_vts': return await route.fulfill(json=[v] if v else [])
                if fn == 'vt_start':
                    if not can: return await route.fulfill(json={'ok': False, 'why': 'beta'})
                    vt['v'] = vt['v'] or new_vt(); return await route.fulfill(json={'ok': True, 'id': 'OM-TEST01'})
                if fn == 'vt_set_cards': v['a_items'] = [SABO for i in body['items'] if i['id'] == 'o5']; v['a_ok'] = v['b_ok'] = False; v['rev'] += 1; v['need'] = ['o5', 'x1']; v['a_value'] = 20.7; return await route.fulfill(json=None)
                if fn == 'vt_photo':
                    v['photos'] = [p for p in v['photos'] if (p['item'], p['face']) != (body['item'], body['face'])] + [dict(side='a', item=body['item'], face=body['face'], path=body['path'])]
                    v['rev'] += 1; return await route.fulfill(json=None)
                if fn == 'vt_accept' and body['p_rev'] != v['rev']: return await route.fulfill(status=400, json={'message': 'The cards or photos have changed since you opened this. Look again, then accept.'})
                if fn == 'owner_check':
                    ks = desk['trades'][0]['checks']; ks[:] = [k for k in ks if k['item'] != body['p_item']]
                    if body['p_result']: ks.append(dict(side=body['p_side'], item=body['p_item'], result=body['p_result'], note=body['p_note'], at='2026-12-28T00:00:00Z'))
                    return await route.fulfill(json=None)
                if fn == 'vt_accept':     # Ben has already accepted on his phone, so this one settles it
                    v.update(a_ok=True, b_ok=True, status='pay', a_fee=5 if member else 8, b_fee=12, a_pro=member, b_pro=False, post_fee=9.5, pay_link='https://buy.stripe.com/fee')
                    return await route.fulfill(json='pay')
                if fn == 'vt_posted': v.update(a_posted=True, my_track=body['tracking']); return await route.fulfill(json=None)
                if fn == 'vt_got': v.update(a_got=True, status='done'); return await route.fulfill(json='done')
                if fn == 'vt_cancel': v.update(status='cancelled'); return await route.fulfill(json=None)
                if fn == 'my_consignments': return await route.fulfill(json=cons)
                if fn == 'consign_ask':
                    if not can: return await route.fulfill(json={'ok': False, 'why': 'beta'})
                    cons.insert(0, {'id': 'CS-TEST01', 'owned_id': body['oid'], 'card': 't:527041', 'name': 'Kaido (044) (SP)', 'num': 'OP04-044', 'cond': 'Raw', 'lang': 'EN', 'est': body['p_est'], 'floor': body['p_floor'], 'status': 'asked'})
                    return await route.fulfill(json={'ok': True, 'id': 'CS-TEST01'})
                if fn == 'consign_posted': cons[0].update(status='posted', track=body['tracking']); return await route.fulfill(json=None)
                if fn == 'owner_desk': return await route.fulfill(json=desk) if owner else await route.fulfill(status=400, json={'message': 'Only the owner can do this'})
                if fn == 'owner_vt':
                    if body['act'] == 'result': desk['trades'][0]['status'] = 'return' if any(k['result'] != 'pass' for k in desk['trades'][0]['checks']) else 'ship'
                    if body['act'] == 'recheck': desk['trades'][0]['status'] = 'check'
                    return await route.fulfill(json=desk['trades'][0]['status'])
                if fn == 'owner_consign':
                    if body['act'] == 'accept': desk['consignments'][0]['status'] = 'accepted'
                    return await route.fulfill(json=desk['consignments'][0]['status'])
                if fn == 'owner_set_desk': desk['config'].update(body['cfg']); return await route.fulfill(json=None)
                return await route.fulfill(json=None)
            if '/storage/v1/object/sign/' in u: return await (route.fulfill(json={'signedURL': '/object/sign/x.png?token=t'}) if m == 'POST' else route.fulfill(path=PHOTO, content_type='image/png'))
            if '/storage/v1/object/deskphotos' in u and m == 'POST': calls.append(('upload', u)); await asyncio.sleep(3); return await route.fulfill(json={'Key': 'x', 'Id': '1'})
            if '/storage/v1/object/deskphotos' in u and m == 'DELETE': return await route.fulfill(json=[])
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            f = REPO + route.request.url.split('/master/', 1)[1].split('?')[0]
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        txt = lambda: pg.evaluate('document.body.innerText')
        async def go(path, wait=4500, shot=None):
            await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)
            if shot: await pg.screenshot(path=f'{OUT}/desk-{case}-{shot}.png', full_page=True)
            return await txt()
        async def tap(text, exact=True, wait=1300, shot=None):
            await pg.get_by_text(text, exact=exact).last.click(); await pg.wait_for_timeout(wait)
            if shot: await pg.screenshot(path=f'{OUT}/desk-{case}-{shot}.png', full_page=True)
            return await txt()
        called = lambda fn: [bd for f, bd in calls if f == fn]

        if case == 'free':
            t = await go('/binders', shot='shelf')
            check('Free accounts keep 1 binder.' in t, 'free: the shelf says free accounts keep 1 binder')
            await pg.get_by_label('Options for Trade binder').click(); await pg.wait_for_timeout(900)
            t = await txt(); check('Put up for trade' in t, 'free: the binder menu offers Put up for trade')
            await pg.screenshot(path=f'{OUT}/desk-free-menu.png')
            t = await tap('Put up for trade')
            row = (called('trade_lists') or [{}])[-1]
            check(row.get('binders') == ['b1'] and row.get('live') is True, 'free: the binder went on the trade list, and the list is on')
            check('on your trade list' in t, 'free: a message says so, with the way to switch on search')
            t = await go('/binders'); check('TRADE' in t, 'free: the shelf marks the binder as up for trade')
            await pg.get_by_label('Options for Trade binder').click(); await pg.wait_for_timeout(900)
            check('Take off your trade list' in await txt(), 'free: the menu now offers to take it off')
            t = await go('/trades'); await tap('Sent')
            t = await txt(); check('You asked Ben' in t and 'Make it a verified trade' not in t, 'free: an accepted request has no verified trade button')
            t = await go('/verified'); check('aren’t open yet' in t and 'What it costs' not in t, 'free: Verified trades says it isn’t open')
            t = await go('/consign'); check('isn’t open yet' in t, 'free: Sell through our store says it isn’t open')
            t = await go('/tools'); check('Verified trades' not in t and 'Sell through our store' not in t and 'Trade desk' not in t, 'free: Tools lists none of it')
            t = await go('/store'); check('Sell your cards through our store' not in t, 'free: Our store has no consignment button')
            t = await go('/pro'); check(re.search(r'Binders\s+1\s+Unlimited', t) and 'verified trades' not in t.lower(), 'free: the Pro page says 1 binder and doesn’t promise the desk yet')

        if case in ('tester', 'member'):
            t = await go('/trades'); t = await tap('Sent', shot='request')
            check('Make it a verified trade' in t and 'BETA' in t, f'{case}: an accepted request offers a verified trade, marked Beta')
            t = await tap('Make it a verified trade', wait=3500, shot='lines-empty')
            check('/verified' in pg.url and 'OM-TEST01' in t and 'Trade with Ben' in t, f'{case}: it opens the new trade')
            check('Pick the cards you’re sending' in t and 'Accept these cards' not in t, f'{case}: nothing to accept until you pick your cards')
            await tap('Pick your cards'); t = await tap('Sabo (Alternate Art)', shot='picker')
            check('Use 1 card' in t, f'{case}: the picker counts the cards and their value')
            t = await tap('Use 1 card', exact=False, wait=2500, shot='lines')
            check(called('vt_set_cards')[-1]['items'] == [{'id': 'o5'}], f'{case}: the picked card was saved')
            check('2 photos to add' in t and 'Accept these cards' not in t and 'Ben’s photos' in t, f'{case}: photos wanted before accepting, and Ben’s show')
            for face in ('front', 'back'):
                async with pg.expect_file_chooser() as fc: await pg.get_by_label(f'Add photo of Sabo (Alternate Art), {face}').click()
                await (await fc.value).set_files(PHOTO)
                if face == 'front':     # a slow upload: the other side says it's waiting, then can be tapped
                    await pg.wait_for_timeout(1200); check('Saving…' in await txt(), f'{case}: the second photo waits while the first is saved')
                await pg.get_by_label(f'Photo of Sabo (Alternate Art), {face}', exact=True).wait_for(timeout=20000); await pg.wait_for_timeout(600)
            t = await txt(); await pg.screenshot(path=f'{OUT}/desk-{case}-photos.png', full_page=True)
            await pg.get_by_label('Photo of Kaido (SP), front').click(); await pg.wait_for_timeout(900)
            check(await pg.get_by_label('Kaido (SP), front', exact=True).last.is_visible(), f'{case}: a photo opens large'); await pg.screenshot(path=f'{OUT}/desk-{case}-big.png')
            await pg.keyboard.press('Escape'); await pg.wait_for_timeout(700)
            ups = called('upload'); check(len(ups) == 2 and all(f'/{UID}/OM-TEST01/' in u for u in ups) and [b['face'] for b in called('vt_photo')] == ['front', 'back'], f'{case}: both photos uploaded to this trade’s own folder')
            fee = 'A$5' if member else 'A$8'
            check(f'Your fee: {fee}' in t and 'A$9.50 return postage' in t, f'{case}: the fee is {fee} plus postage')
            check(('member price' in t) if member else ('Pro members pay A$5 for this one' in t), f'{case}: ' + ('says it’s the member price' if member else 'shows what a member would pay'))
            dis = await pg.get_by_role('button', name='Accept these cards').get_attribute('aria-disabled')
            check(dis == 'true', f'{case}: Accept waits for the rules tick')
            v = vt['v']; v['rev'] += 1    # Ben swaps something while this screen is open
            await pg.get_by_role('checkbox').first.click(); await pg.wait_for_timeout(400)
            t = await tap('Accept these cards', wait=2000)
            check('changed since you opened this' in t and 'To pay' not in t, f'{case}: a change behind your back means looking again')
            t = await tap('Accept these cards', wait=2500, shot='pay')
            acc = called('vt_accept')[-1]
            check(acc == {'vid': 'OM-TEST01', 'p_rev': vt['v']['rev'], 'agree': True}, f'{case}: accepting names the version on screen, and sends no values')
            total = 'A$14.50' if member else 'A$17.50'
            check(f'To pay: {total}' in t and f'Pay {total}' in t, f'{case}: the total to pay is {total}')
            check('PACKING SLIP' not in t and ADDRESS not in t, f'{case}: no address before paying')
            vt['v'].update(status='post', a_paid=True, b_paid=True, address=ADDRESS, post_by='2026-12-23T00:00:00Z')    # the owner marked both paid
            t = await go('/verified', shot='post')
            check('PACKING SLIP' in t and ADDRESS in t and 'Post by' in t and 'Sabo (Alternate Art)' in t, f'{case}: the packing slip has the address, the cards and the date')
            await pg.get_by_label('Tracking number, once you’ve posted').fill('AB123456789AU')
            t = await tap('I’ve posted it', wait=2500)
            check(called('vt_posted')[-1]['tracking'] == 'AB123456789AU' and 'Posted · AB123456789AU' in t, f'{case}: posting saves the tracking number')
            check('Cancel this trade' not in t, f'{case}: no cancelling once it’s posted')
            vt['v'].update(status='return', problem_side='b', problem='Kaido: didn’t pass our check for a genuine card. Stamp is printed solid')
            t = await go('/verified', shot='stopped')
            check('Stamp is printed solid' in t and 'Go ahead' not in t, f'{case}: not genuine: told why, no going ahead')
            vt['v'].update(status='value', problem=None, problem_side=None, a_posted=False, b_unpriced=1)
            t = await go('/verified', shot='value')
            check('setting a value' in t and 'A$126.10 + 1 we’ll value' in t and 'Cancel this trade' in t, f'{case}: a card with no price waits for us')
            vt['v'].update(status='post', apart=True, address=None)
            t = await go('/verified', shot='apart')
            check('This trade can’t go ahead' in t and 'PACKING SLIP' not in t, f'{case}: blocked: told not to post')
            vt['v'].update(apart=False, b_unpriced=0, a_posted=True)
            vt['v'].update(status='problem', a_here=True, b_here=True, problem_side='b', problem='Corner crease on Kaido')
            t = await go('/verified', shot='problem')
            check('Corner crease on Kaido' in t and 'Go ahead' in t and 'Cancel trade' in t, f'{case}: a failed card on their side: you choose')
            vt['v'].update(status='sent', my_out='OUT11111111', problem_side=None, problem=None)
            t = await go('/verified', shot='sent')
            check('tracking OUT11111111' in t, f'{case}: your outgoing tracking shows')
            t = await tap('My cards arrived', wait=2500, shot='done')
            check(len(called('vt_got')) == 1 and 'FINISHED' in t, f'{case}: confirming receipt finishes the trade')
            # consignment
            t = await go('/consign?owned=o3', shot='consign')
            check('Kaido (SP)' in t and 'Lowest price you’ll accept' in t, f'{case}: the form starts with the card')
            pay = aud(round(FLOOR * (0.9 if member else 0.85), 2))     # 90% of today's value, less 10% or 15%
            check(f'you get {pay}' in t, f'{case}: the payout at your lowest price is {pay}')
            check(('member rate' in t) if member else (f'Pro members keep {aud(round(FLOOR * 0.9, 2))}' in t), f'{case}: ' + ('10% member rate' if member else 'shows what a member keeps'))
            await pg.get_by_role('checkbox').first.click(); await pg.wait_for_timeout(300)
            t = await tap('Ask us to sell it', wait=2500, shot='consign-asked')
            ask = called('consign_ask')[-1]
            check(ask['oid'] == 'o3' and ask['p_floor'] == FLOOR and abs(ask['p_est'] - EST) < 0.2 and ask['agree'] is True, f'{case}: the request was sent (floor {ask["p_floor"]}, worth {ask["p_est"]})')
            check('CS-TEST01' in t and 'Don’t post anything yet' in t, f'{case}: it shows in your list, waiting for our answer')
            cons[0].update(status='accepted', address=ADDRESS)
            t = await go('/consign', shot='consign-accepted')
            check('PACKING SLIP' in t and ADDRESS in t, f'{case}: once accepted, the packing slip has the address')
            cons[0].update(status='sold', sale_price=160, cut=16 if member else 24, payout=144 if member else 136, pro=member)
            t = await go('/consign')
            check(('you get A$144' if member else 'you get A$136') in t, f'{case}: a sale shows what you get')
            vt['v'].update(status='check')
            await go('/about'); t = await tap('Delete my account', wait=1800, shot='delete')
            check('You have deals open' in t and '1 verified trade has cards on the way or with us' in t and 'We still owe you for 1 card' in t, f'{case}: deleting the account says what happens to open deals')
            t = await tap('Keep my account'); check('You have deals open' not in t, f'{case}: and can be backed out of')
            vt['v'].update(status='done')
            t = await go('/tools'); check('Verified trades' in t and 'Sell through our store' in t and 'Trade desk' not in t, f'{case}: Tools lists both, not the owner’s desk')
            t = await go('/item/o3'); check('Sell it through our store' in t, f'{case}: a A$126 card in the collection offers consignment')
            t = await go('/item/o5'); check('Sell it through our store' not in t, f'{case}: a A$21 card doesn’t')

        if case == 'owner':
            t = await go('/desk', shot='desk')
            check('OM-DESK01' in t and 'No posting address yet' in t and 'Testers only' in t, 'owner: the desk lists the trade and warns there’s no address')
            dis = await pg.get_by_role('button', name='All passed').get_attribute('aria-disabled')
            check(dis == 'true' and '0 of 2 checked' in t, 'owner: nothing to finish until the cards are checked')
            row = lambda i: pg.get_by_test_id(i)
            await row('check-b-x1').get_by_text('Not genuine', exact=True).click(); await pg.wait_for_timeout(300)
            await row('check-b-x1').get_by_label('What you found (both traders read this)').fill('Stamp is printed solid')
            await row('check-b-x1').get_by_text('Save', exact=True).click(); await pg.wait_for_timeout(1500)
            check(called('owner_check')[-1] == {'p_vid': 'OM-DESK01', 'p_side': 'b', 'p_item': 'x1', 'p_result': 'fake', 'p_note': 'Stamp is printed solid'}, 'owner: a fail is saved with its note')
            t = await go('/desk', shot='desk-fake')
            check('Not genuine: Stamp is printed solid' in t and 'Stop the trade' in t, 'owner: still there after a reload; the only way on is to stop the trade')
            t = await tap('Stop the trade', wait=1800, shot='desk-stopped')
            check(called('owner_vt')[-1]['act'] == 'result' and 'Stop Ben trading' in t and 'Check again' in t, 'owner: stopped, with Stop Ben trading and Check again')
            await tap('Check again', wait=1500)
            await row('check-b-x1').get_by_text('Pass', exact=True).click(); await pg.wait_for_timeout(1500)
            await row('check-a-o5').get_by_text('Pass', exact=True).click(); await pg.wait_for_timeout(1500)
            t = await tap('All passed', wait=2000, shot='desk-passed')
            check(called('owner_vt')[-1] == {'vid': 'OM-DESK01', 'act': 'result', 'side': None, 'val': None}, 'owner: finishing the check is saved')
            check('Tracking of the parcel going to Ann' in t, 'owner: next, the outgoing tracking for each side')
            t = await tap('Consignments 1', shot='desk-cons')
            check('CS-DESK01' in t and 'lowest price A$240' in t and '15%' in t, 'owner: the consignment request shows its price and rate')
            t = await tap('Accept', wait=2000)
            check(called('owner_consign')[-1] == {'cid': 'CS-DESK01', 'act': 'accept', 'val': None}, 'owner: accepting is saved')
            t = await tap('Setup', shot='desk-setup')
            await pg.get_by_label('Where people post their cards (a PO Box, not your home)').fill(ADDRESS)
            await pg.get_by_role('button', name='Save').click(); await pg.wait_for_timeout(1500)
            cfg = called('owner_set_desk')[-1]['cfg']
            check(cfg['address'] == ADDRESS and cfg['post_fee'] == 9.5, 'owner: the setup saves the address and postage')
            t = await go('/selling'); check('Trade desk' in t, 'owner: Store manager links to the desk')
        if case == 'member':
            vt['v'].update(status='check'); await go('/about'); await tap('Delete my account', wait=1800); t = await tap('Delete everything', wait=2500)
            check(len(called('delete_my_account')) == 1 and 'We’ll email you about the deals' in t, 'member: deleting is never refused, and says we’ll be in touch')
        if case == 'owner':
            desk['trades'][0].update(status='check', b_user=None, b_contact='ben@x', b_name='Closed account'); desk['consignments'][0].update(status='sold', user_id=None, contact='ann@x', sale_price=300, cut=45, payout=255)
            t = await go('/desk', shot='desk-closed'); check('closed their account: use this email' in t and 'ben@x' in t, 'owner: a closed account is marked, with its email')
            t = await tap('Consignments 1'); check('They closed their account' in t and 'A$255' in t, 'owner: so is a sale we still owe on')
        check(not errs, f'{case}: no page errors {errs[:2]}')
        await b.close()

async def main():
    from PIL import Image; Image.new('RGB', (900, 1200), (120, 60, 60)).save(PHOTO)
    only = os.environ.get('ONLY', '')
    if only in ('', 'free'): await run('free')
    if only in ('', 'tester'): await run('tester', tester=True)
    if only in ('', 'member'): await run('member', tester=True, member=True)
    if only in ('', 'owner'): await run('owner', owner=True)
    print('ALL OK' if not fails else f'{len(fails)} FAILED: {fails}')
    sys.exit(1 if fails else 0)
asyncio.run(main())
