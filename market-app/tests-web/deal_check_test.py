# Browser check (16 Dec 2026): Check a deal (app/check.jsx), Pro only.
#   member: an eBay link (the check-deal function stubbed) -> Good buy with every number, the check saved, the history row;
#           a pasted title + price -> Good price, +10% GST from overseas; language chips; red flags; limit; function not set up
#   free:   the page shows the Pro note, no check is sent, the button leads to the Pro page with its reason
#   also:   the Deals page button, the Pro page perk
# 20 Dec 2026 (printing safety): no verdict and nothing saved until the photo has been compared; a photo that can't
#   be matched asks ("Yes, this is the card" for one printing, the picker for several) instead of assuming; a shared
#   number is never judged as the set printing by default; an old price table, an auction, unknown postage and mixed
#   languages get no verdict; leaving the page while the photo loads saves nothing.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/deal_check_test.py OUTDIR
import asyncio, json, os, sys
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
RULES = json.load(open(REPO + 'deal_check.json'))['rules']
CARDS = {
    'en|OP01-016|': ['t:454534', 'Nami', 3.85, [4, 6, 3.5, 4.5], None, [['t:706310', 'Nami', 0.71, [1, 5, 0.9, 1.1], 'ST-31: Starter Deck 31 RED Monkey.D.Luffy'], ['t:523775', 'Nami (Gift Collection 2023)', 84.34, [80, 5, 75, 85], 'One Piece Promotion Cards']], 'OP01: Romance Dawn'],
    'ja|OP05-119|aa': ['j:OP05-119_p1', 'Monkey.D.Luffy', 105, [100, 9, 90, 110], [[98, 'shopa', '111111111111'], [104, 'shopb', '222222222222']]],
    'en|OP05-119|aa': ['t:530122', 'Monkey.D.Luffy (119) (Alternate Art)', 220, None, None],
}
LISTING = {'id': '999999999999', 'title': 'One Piece Luffy OP05-119 SEC Parallel Japanese', 'url': 'https://www.ebay.com.au/itm/999999999999', 'image': None, 'price': 70, 'currency': 'AUD', 'post': 5,
           'country': 'JP', 'aspects': [{'name': 'Language', 'value': 'Japanese'}], 'offers': False, 'auction': False, 'seller': ['99.8', 2500], 'sellerId': 'tokyo_cards', 'ended': False, 'group': False}
# 16 Dec: picture matching. Test-drawn cards (tests-web/artmatch/): ref_a = the set printing, ref_b = a reprint with
# new art, ref_c = the same drawing in other colours; photo_* = those cards photographed on a desk.
ART = os.path.join(os.path.dirname(__file__), 'artmatch') + '/'
PICS = {'454534': 'ref_a.jpg', '706310': 'ref_b.jpg', '523775': 'ref_c.jpg', 'PHOTO_A': 'photo_a.jpg', 'PHOTO_B': 'photo_b.jpg', 'PHOTO_X': 'photo_x.jpg'}
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)

# the catalogue with only the three test-drawn printings of Nami OP01-016 (the real one has a dozen, and the checker
# only trusts a photo that was compared with every printing's picture)
CAT = json.load(open(REPO + 'market_catalog.json'))
CAT['cards'] = [c for c in CAT['cards'] if c[2] != 'OP01-016' or str(c[0]) in PICS]

async def run(case, member=True, fn='ok', wide=False, schema=2, slow=0, leave=False):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1280 if wide else 390, 'height': 1900}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        settings = [{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}]
        calls, saved, rows = [], [], []
        async def sb(route):
            u = route.request.url
            body = json.loads(route.request.post_data or '{}') if route.request.method == 'POST' and route.request.post_data else {}
            if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/functions/v1/smooth-task' in u:
                calls.append(body)
                if fn == 'missing': return await route.fulfill(status=404, json={'code': 'NOT_FOUND'})
                if fn == 'limit': return await route.fulfill(json={'ok': False, 'why': 'limit'})
                if fn == 'options': return await route.fulfill(json={'ok': False, 'why': 'options', 'id': 7, 'left': 20})
                return await route.fulfill(json={'ok': True, 'id': 7, 'left': 29, 'listing': dict(LISTING, **(fn if isinstance(fn, dict) else {}))})
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': False, 'member': member, 'source': 'stripe' if member else None})
            if '/rpc/deal_check_start' in u: calls.append(body); return await route.fulfill(json={'ok': True, 'id': 8, 'left': 28} if member else {'ok': False, 'why': 'pro'})
            if '/rpc/deal_check_save' in u:
                saved.append(body)
                rows.insert(0, {'id': body['p_id'], 'at': '2026-12-16T00:00:00Z', 'src': 'ebay' if body['p_id'] == 7 else 'text', 'listing': '999999999999' if body['p_id'] == 7 else 'Luffy OP05-119 parallel japanese',
                                'card': body['p_card'], 'verdict': body['p_verdict'], 'total': body['p_total'], 'value': body['p_value']})
                return await route.fulfill(json=None)
            if '/rest/v1/deal_checks' in u: return await route.fulfill(json=rows)
            if '/rpc/am_tester' in u: return await route.fulfill(json=member)   # 17 Dec 2026: testers only now (src/beta.jsx): the member here is a tester, the free account isn't
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            if path == 'deal_check.json': return await route.fulfill(json=dict({'updated': 1, 'rules': RULES, 'cards': CARDS}, **({'printingSchema': schema} if schema else {})))
            if path == 'market_catalog.json': return await route.fulfill(json=CAT)
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        async def pic(route):
            u = route.request.url
            name = next((f for k, f in PICS.items() if k in u), None)
            if not name or (name.startswith('photo') and fn.get('nophoto')): return await route.abort()
            if slow and name.startswith('photo'): await asyncio.sleep(slow)
            try: await route.fulfill(path=ART + name, content_type='image/jpeg', headers={'Access-Control-Allow-Origin': '*'})
            except Exception: pass      # the page was left (or closed) while a slow photo was on its way
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(pic(r)) and None) if any(k in r.request.url for k in PICS) else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        txt = lambda: pg.evaluate('document.body.innerText')
        async def press(name): await pg.get_by_text(name, exact=True).first.click(); await pg.wait_for_timeout(1500)
        print(case)
        # 1 Jan 2027: the page opens on "Pick the item" (tests-web/price_check_test.py); these cases are the paste tab
        await pg.goto('http://localhost:8765/check?mode=paste'); await pg.wait_for_timeout(5000)
        t = await txt()
        box = pg.get_by_test_id('check-input')
        if case == 'free':
            # 17 Dec 2026: not a tester -> the page says it isn't open; no form, no Pro pitch, nothing sent (see testers_test.py)
            check('The Deal Checker isn’t open yet' in t and 'Paste an eBay link' not in t, 'not a tester: the page says it isn’t open yet')
            check(await box.count() == 0 and 'part of Pro' not in t and not calls, 'not a tester: no form, no Pro pitch, nothing sent')
            await pg.goto('http://localhost:8765/pro'); await pg.wait_for_timeout(3500); t = await txt()
            check('Deal Checker' not in t, 'the Pro page no longer lists the Deal Checker')
            await b.close(); return
        check('Paste an eBay link' in t and 'How a deal is checked' in t, 'the page opens with what it does and how')
        if False:
            pass
        elif fn in ('missing', 'limit', 'options'):
            await box.fill('https://www.ebay.com.au/itm/999999999999'); await press('Check this deal')
            t = await txt()
            want = {'missing': 'isn’t switched on yet', 'limit': '30 checks in the last day', 'options': 'menu of cards'}[fn]
            check(want in t and 'Verdict' not in t, f'{fn}: says why in plain words, no verdict')
        elif isinstance(fn, dict) and 'image' in fn:
            # the listing's photo decides the printing: "Nami OP01-016" could be the set printing (ref_a), the reprint (ref_b)
            # or the same drawing in other colours (ref_c). Nothing is shown or saved until the photo has been compared.
            await box.fill('https://www.ebay.com.au/itm/999999999999'); await pg.get_by_text('Check this deal', exact=True).first.click()
            if slow:
                await pg.wait_for_timeout(1200); t = await txt()
                check('Comparing the artwork' in t and await pg.get_by_test_id('verdict').count() == 0 and not saved, f'slow photo: no verdict and nothing saved while it is compared {saved[:1]}')
            if leave:
                await pg.get_by_role('link', name='Home').first.click() if await pg.get_by_role('link', name='Home').count() else await pg.evaluate("history.pushState({}, '', '/'); dispatchEvent(new PopStateEvent('popstate'))")
                await pg.wait_for_timeout(int(slow * 1000) + 3000)
                check(not saved and '/check' not in pg.url, f'left the page while the photo loaded: nothing saved {saved[:1]} {pg.url}')
                check(not errs, f'no page errors {errs[:1]}'); await b.close(); return
            await pg.wait_for_selector('[data-testid="verdict"]', timeout=90000); await pg.wait_for_timeout(600)
            t = await txt(); v = await pg.get_by_test_id('verdict').inner_text()
            check(len(saved) == 1, f'the check is saved once, after the photo {saved}')
            if fn.get('nophoto'):
                check('Choose the printing' in v and await pg.get_by_test_id('pic-ok').count() == 0 and 'Sells for' not in t and saved[-1]['p_verdict'] == 'cant' and saved[-1]['p_value'] is None, f'photo failed to load: asks for the printing, no price {saved[-1:]}')
            elif 'PHOTO_B' in fn['image']:
                check('The photo matches this one' in t and 'ST-31' in t and await pg.get_by_test_id('pic-ok').count() == 1, 'photo of the reprint: the checker uses the reprint and says the photo matches')
                check(saved[-1]['p_value'] == 1, f'photo of the reprint: judged on the reprint\'s own sales {saved[-1:]}')
            elif 'PHOTO_A' in fn['image']:
                # ref_a and ref_c are one drawing in different colours: the photo counts only when the colours settle it
                ok = await pg.get_by_test_id('pic-ok').count() == 1
                check(('The photo matches this one' in t and 'OP01: Romance Dawn' in t and saved[-1]['p_value'] == 4) if ok else ('Choose the printing' in v and saved[-1]['p_value'] is None), f'photo of the set printing: confirmed as the set printing, or asked; never another printing ({"confirmed" if ok else "asked"}) {saved[-1:]}')
            else:
                check(await pg.get_by_test_id('pic-ok').count() == 0 and 'Choose the printing' in v and 'Sells for' not in t and saved[-1]['p_value'] is None, f'photo of another card: not confirmed, no price, asks for the printing {saved[-1:]}')
                n = len(calls); await pg.get_by_test_id('choose-version').click(); await pg.wait_for_timeout(900)
                await pg.get_by_text('ST-31: Starter Deck 31 RED Monkey.D.Luffy', exact=True).first.click(); await pg.wait_for_timeout(1500)
                t = await txt(); v = await pg.get_by_test_id('verdict').inner_text()
                check('You picked this one' in t and 'Overpriced' in v and saved[-1]['p_value'] == 1 and len(calls) == n, f'then picking a printing judges it on that printing alone, with no new check {saved[-1:]}')
            await pg.screenshot(path=f'{OUT}/photo-{case}.png', full_page=True)
        elif isinstance(fn, dict):
            await box.fill('https://www.ebay.com.au/itm/999999999999'); await press('Check this deal')
            t = await txt(); v = await pg.get_by_test_id('verdict').inner_text() if await pg.get_by_test_id('verdict').count() else ''
            if case == 'graded':
                check('Can’t tell' in t and 'Not one clean, raw card' in t and 'psa' in t.lower(), 'graded: no verdict, the word that ruled it out is shown')
                check('Sells for' not in t, 'graded: no sold price is put beside it')
            elif case == 'old-table':
                check('Can’t tell' in v and 'Price list needs updating' in v and 'Sells for' not in t and saved[-1]['p_value'] is None, f'a price table from before the printing checks: no Japanese verdict {saved[-1:]}')
            elif case in ('auction', 'ended'):
                check('Can’t tell' in v and 'Delivered price unavailable' in v and 'Sells for' not in t and await pg.get_by_test_id('confirm-version').count() == 0, f'{case}: no verdict without one fixed, delivered price')
                check(await pg.get_by_test_id('post-entry').count() == 0, f'{case}: no postage box (postage is not what is missing)')
            elif case == 'no-postage':
                # 20 Dec 2026: still no verdict on a guessed postage, but the member can type what the listing charges
                check('Can’t tell' in v and 'Enter the postage' in v and 'Sells for' not in t and saved[-1]['p_value'] is None, f'no-postage: no verdict and nothing valued until postage is known {saved[-1:]}')
                check(await pg.get_by_test_id('post-entry').count() == 1, 'no-postage: a box to enter the postage')
                n = len(saved)
                await pg.get_by_test_id('post-input').fill('5'); await pg.get_by_text('Use this postage').click(); await pg.wait_for_timeout(2500)
                v = await pg.get_by_test_id('verdict').inner_text()
                check('Is this the card?' in v and 'Good' not in v, 'no-postage: postage alone doesn’t skip the printing check (no photo here: the member confirms the card)')
                await pg.get_by_test_id('confirm-version').click(); await pg.wait_for_timeout(1500)
                t = await txt(); v = await pg.get_by_test_id('verdict').inner_text()
                check('Good' in v and 'A$82.50' in t and 'postage A$5.00 (entered by you)' in t and 'GST A$7.50' in t, f'no-postage: with A$5 typed the delivered price is A$82.50 (GST on card + postage) and it is judged [{v[:60]}]')
                check('Postage entered by you' in t and 'Good buy' not in v, 'no-postage: marked as entered by the member, and never the "sure" verdict')
                check(len(saved) > n and saved[-1]['p_total'] == 82.5 and saved[-1]['p_value'] == 100, f'no-postage: the check is saved once more with the real total {saved[-1:]}')
            elif case == 'mixed-language':
                # 20 Dec 2026: no verdict until the language is settled, and one tap settles it
                check('Can’t tell' in v and 'Pick the language' in v and 'Sells for' not in t and 'Which language is the card?' in t, 'English and Japanese both in the title: no verdict, a language choice instead')
                await pg.get_by_text('Japanese', exact=True).last.click(); await pg.wait_for_timeout(2500)
                v = await pg.get_by_test_id('verdict').inner_text()
                check('Is this the card?' in v and 'Good' not in v, 'mixed-language: the language alone doesn’t skip the printing check')
                await pg.get_by_test_id('confirm-version').click(); await pg.wait_for_timeout(1500)
                t = await txt(); v = await pg.get_by_test_id('verdict').inner_text()
                check('Good' in v and 'Good buy' not in v and 'Language picked by you' in t and 'Sells for' in t, f'mixed-language: one tap on Japanese gives the verdict, marked as picked by the member [{v[:60]}]')
            else:
                check('Is this the card?' in v and 'Good' not in v, 'weak seller: nothing judged until the card is confirmed')
                await pg.get_by_test_id('confirm-version').click(); await pg.wait_for_timeout(1500)
                t = await txt(); v = await pg.get_by_test_id('verdict').inner_text()
                check('Good price' in v and 'Good buy' not in v and '97.5% positive from 40' in t, 'weak seller: good price, with the seller called out')
        else:
            await box.fill('https://www.ebay.com.au/itm/999999999999?hash=x'); await press('Check this deal')
            t = await txt()
            check(calls and calls[0] == {'item': '999999999999'}, f'the item number goes to the server {calls[:1]}')
            # the listing has no photo we can read (as in the iPhone app, which has no picture matching): one printing, so
            # the member is shown our picture and confirms it; nothing is judged before that
            v = await pg.get_by_test_id('verdict').inner_text()
            check('Can’t tell' in v and 'Is this the card?' in v and 'Sells for' not in t and 'Good' not in v, 'photo not compared: no verdict, asks "is this the card?"')
            check(saved and saved[0] == {'p_id': 7, 'p_card': 'ja|OP05-119|aa', 'p_verdict': 'cant', 'p_total': 82.5, 'p_value': None} and len(saved) == 1, f'saved once, as not judged {saved[:2]}')
            await pg.screenshot(path=f'{OUT}/check-{case}-confirm.png', full_page=True)
            n = len(calls); await pg.get_by_test_id('confirm-version').click(); await pg.wait_for_timeout(1500); t = await txt()
            check(len(calls) == n, 'confirming the card does not use another check')
            check('Good buy' in t and 'A$17.50 under what it sells for (18% under)' in t, 'confirmed: Good buy, 18% under')
            check('A$82.50' in t and 'card A$70.00 · postage A$5.00 · GST A$7.50 · from Japan' in t, 'landed cost: card + postage + GST from Japan')
            check('Sells for' in t and '9 recent eBay sales of this exact card' in t, 'what it sells for, and how many sales')
            check('Established sellers ask from' in t and 'A$98.00' in t, 'what other sellers ask')
            check('OP05-119 · Japanese · Alt art / parallel' in t and 'Language from the listing’s details' in t, 'the card it was read as')
            check('29 checks left today' in t, 'checks left')
            check(saved[-1] == {'p_id': 7, 'p_card': 'ja|OP05-119|aa', 'p_verdict': 'good', 'p_total': 82.5, 'p_value': 100} and len(saved) == 2, f'the confirmed result replaces it in the history {saved[-1:]}')
            check('Checked by you' in t, 'history shows the check')
            await pg.screenshot(path=f'{OUT}/check-{case}-ebay.png', full_page=True)
            # the eBay app's Share button gives a short link: it goes to the server as a link and comes back as the listing
            await box.fill('Check out this item on eBay! https://ebay.io/m/Fo95cg'); await press('Check this deal')
            v = await pg.get_by_test_id('verdict').inner_text() if await pg.get_by_test_id('verdict').count() else ''
            check(calls[-1] == {'link': 'https://ebay.io/m/Fo95cg'} and 'Is this the card?' in v, f'short eBay link: sent to the server to follow {calls[-1]}')
            # a listing from anywhere else: title + price
            await box.fill('Luffy OP05-119 parallel japanese'); await pg.wait_for_timeout(400)
            await pg.get_by_test_id('check-price').fill('70'); await press('Check this deal')
            t = await txt()
            check('Good price' in t and 'A$30 under what it sells for (30% under)' in t and 'check those yourself' in t, 'pasted title: good price, seller and photos not checked')
            check(calls[-1] == {'p_src': 'text', 'p_listing': 'Luffy OP05-119 parallel japanese'}, 'pasted title: counted by the database')
            await pg.get_by_text('Posted from overseas (+10% GST)').click(); await pg.get_by_test_id('check-post').fill('10'); await press('Check this deal')
            t = await txt(); check('A$88.00' in t and 'GST A$8.00' in t and 'A$12 under what it sells for' in t, 'from overseas: postage and GST added')
            # no language in the title: never assumed (20 Dec 2026), one tap to say which (no new check)
            n = len(calls)
            await box.fill('Luffy OP05-119 parallel $70'); await pg.wait_for_timeout(400); await pg.get_by_test_id('check-post').fill(''); await pg.get_by_text('In Australia').click(); await press('Check this deal')
            t = await txt(); check('Pick the language' in t and 'Which language is the card?' in t and 'Can’t tell' in t and 'Sells for' not in t, 'no language in the title: asks, and judges nothing')
            m = len(calls); await press('Japanese'); t = await txt()
            check('Language picked by you' in t and 'Good price' in t and len(calls) == m and m == n + 1, 'picking Japanese re-reads it without a new check')
            # 16 Dec (Lee's Nami OP01-016): several printings share the number. 20 Dec: none is assumed, the picker decides
            n = len(calls)
            await box.fill('Nami OP01-016 Rare One Piece English'); await pg.get_by_test_id('check-price').fill('60'); await press('Check this deal')
            t = await txt(); v = await pg.get_by_test_id('verdict').inner_text()
            check('3 printings share this number' in t and 'Select the matching artwork' in t and 'Choose the printing' in v and 'Overpriced' not in v and 'Sells for' not in t, 'shared number: no printing is assumed, the member is asked')
            await pg.get_by_test_id('choose-version').click(); await pg.wait_for_timeout(900)
            t = await txt(); check('Which OP01-016 is it?' in t and 'Nami (Gift Collection 2023)' in t and 'ST-31' in t, 'shared number: the picker lists every printing with its set')
            await pg.screenshot(path=f'{OUT}/versions-{case}.png')
            await pg.get_by_text('Nami (Gift Collection 2023)', exact=True).first.click(); await pg.wait_for_timeout(1200)
            t = await txt(); v = await pg.get_by_test_id('verdict').inner_text()
            check('Good price' in v and 'You picked this one' in t and len(calls) == n + 1, 'shared number: picking the gift collection printing re-judges it without a new check')
            await box.fill('Luffy alt art'); await pg.get_by_test_id('check-price').fill('50'); await press('Check this deal')
            t = await txt(); check('Which card?' in t and 'OP05-119' in t, 'no card number: asks for it')
            await pg.screenshot(path=f'{OUT}/check-{case}-text.png', full_page=True)
            await pg.goto('http://localhost:8765/pick'); await pg.wait_for_timeout(4500)
            # 16 Dec: "Our price for this card" on a board row: every version of that number with our price, then its card page
            if await pg.get_by_text('Our price for this card', exact=True).count():
                board = json.load(open(REPO + 'ebay_value.json')).get('board') or []
                await press('Our price for this card'); t = await txt()
                num = board[0]['num'] if board else ''
                check(f'{num} in OneMate' in t and ('version of this card' in t or 'Tap for the full page' in t), f'Deals board: the sheet lists our versions of {num}')
                await pg.screenshot(path=f'{OUT}/ourprice-{case}.png')
                if num == 'OP12-031': check('no price yet' not in t and 'Flagship' in t, 'Deals board: the Flagship Battle Tashigi has a price (the board’s own sold check)')
                row = pg.get_by_text(num, exact=False).last
                await row.click(); await pg.wait_for_timeout(2500); check('/card/' in pg.url, 'Deals board: a version opens its card page')
                await pg.goto('http://localhost:8765/pick'); await pg.wait_for_timeout(4500)
            else:
                check(not (json.load(open(REPO + 'ebay_value.json')).get('board') or []), 'Deals board: "Our price for this card" shows on the open row')
            await press('Check a deal you’ve found'); check('/check' in pg.url, 'the Deals page leads here')
            await pg.goto('http://localhost:8765/scan'); await pg.wait_for_timeout(4000); check(not errs, f'the scanner page still opens with picture matching in it {errs[:1]}')
            # the ways in (16 Dec, later): Home tile, Market > eBay deals row, a card's Buy box (card filled in), a link pasted in search
            await pg.goto('http://localhost:8765/'); await pg.wait_for_timeout(5000)
            t = await txt(); check('deal checker' in t.lower() and 'Found a card on eBay?' in t, 'Home: the Deal Checker tile shows'); await pg.screenshot(path=f'{OUT}/home-{case}.png')
            await press('Found a card on eBay?'); check('/check' in pg.url, 'Home: the tile opens the checker')
            await pg.goto('http://localhost:8765/market?tab=restocks'); await pg.wait_for_timeout(5000)
            row = pg.get_by_test_id('check-row')
            if await row.count() == 0:
                await pg.get_by_text('eBay deals', exact=False).first.click(); await pg.wait_for_timeout(2500)
            check(await row.count() > 0, 'Market, eBay deals: the "Found a listing?" row shows')
            if await row.count(): await row.first.click(); await pg.wait_for_timeout(1500); check('/check' in pg.url, 'Market: the row opens the checker')
            await pg.goto('http://localhost:8765/card/t:530122'); await pg.wait_for_timeout(6000)
            link = pg.get_by_text('Found one? Check the price', exact=True)
            check(await link.count() > 0, 'card page: the Buy box has "Found one? Check the price"')
            if await link.count():
                await link.first.click(); await pg.wait_for_timeout(2000)
                # 1 Jan 2027: it opens on the picker with this exact card chosen (was: its name typed into the title box)
                v = await pg.get_by_test_id('pick-chosen').inner_text() if await pg.get_by_test_id('pick-chosen').count() else ''
                check('/check' in pg.url and 'OP05-119' in v and 'Luffy' in v and await pg.get_by_test_id('check-price').count() == 1, f'card page: the checker opens with the card picked, only the price to type ({v!r})')
            await pg.goto('http://localhost:8765/search'); await pg.wait_for_timeout(4000)
            await pg.get_by_role('textbox').first.fill('https://www.ebay.com.au/itm/999999999999'); await pg.wait_for_timeout(1200)
            t = await txt(); check('Check this eBay listing' in t, 'Search: a pasted eBay link offers the checker')
            n = len(calls)
            await pg.goto('http://localhost:8765/check?q=' + 'https%3A%2F%2Fwww.ebay.com.au%2Fitm%2F999999999999' + '&go=1'); await pg.wait_for_timeout(6000)
            v = await pg.get_by_test_id('verdict').inner_text() if await pg.get_by_test_id('verdict').count() else ''
            check('Is this the card?' in v and len(calls) == n + 1, 'opened with a link from search: checks it straight away, once')
        check(not errs, f'no page errors {errs[:1]}')
        await pg.screenshot(path=f'{OUT}/check-{case}.png', full_page=True)
        await b.close()

async def main():
    await run('member'); await run('member-wide', wide=True)
    await run('free', member=False)
    await run('not-set-up', fn='missing'); await run('limit', fn='limit'); await run('options', fn='options')
    nami = lambda which, **more: dict({'title': 'Nami OP01-016 Rare One Piece English', 'aspects': [{'name': 'Language', 'value': 'English'}], 'price': 2, 'post': 0, 'country': 'AU', 'image': f'https://i.ebayimg.com/images/g/PHOTO_{which}/s-l1600.jpg'}, **more)
    for which in 'BAX':
        await run('photo-' + which, fn=nami(which))
    await run('photo-slow', fn=nami('B'), slow=3); await run('photo-left', fn=nami('B'), slow=4, leave=True); await run('photo-failed', fn=nami('B', nophoto=True))
    await run('graded', fn={'title': 'One Piece Luffy OP05-119 SEC Parallel Japanese PSA 10'}); await run('weak-seller', fn={'seller': ['97.5', 40]})
    await run('old-table', fn={'offers': False}, schema=None)
    await run('auction', fn={'auction': True}); await run('no-postage', fn={'post': None}); await run('ended', fn={'ended': True})
    await run('mixed-language', fn={'title': 'One Piece Luffy OP05-119 SEC Parallel Japanese English'})
    print('\nFAILED: %d' % len(fails) if fails else '\nALL OK'); sys.exit(1 if fails else 0)
asyncio.run(main())
