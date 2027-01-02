# Browser check (20 Dec 2026): Market intelligence on a card page, the buying guide (card page and Deal Checker)
# and the owner's Top Pick accuracy page (src/marketintel.jsx, app/picks.jsx).
#   free / pro        not testers: no panel, and the market_intel file is not downloaded for them (INTEL_LIVE is false)
#   tester, free      value, sales, confidence word, last sale, the essential warnings; Pro rows named in one Pro note
#   tester, Pro       every row, the evidence, the buying guide; assumptions can be changed; bad input gives a warning
#   also              a card with too few sales, a card with none, a slow download, a missing file, no fee presets
#   /picks            a member is refused and no table is asked for; the owner sees counts with their denominators,
#                     unresolved kept apart, can flag (the record itself isn't touched), export a CSV, review a rejection;
#                     and "One step first" before the SQL has been run
# Uses the real market_intel/ files from the repo. Usage: python tests-web/spa.py web-dist &  then
#   python tests-web/market_intel_test.py OUTDIR
import asyncio, glob, json, os, sys, time
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
CFG = json.load(open(REPO + 'market_config.json'))

# real cards: the best-supported value, one with a non-essential warning, one with sales but no value
found = {}
KIND = {'t:' + str(c[0]): c[5] for c in json.load(open(REPO + 'market_catalog.json'))['cards']}
for f in sorted(glob.glob(REPO + 'market_intel/[0-9]*.json')):
    j = json.load(open(f))
    for k, v in j['items'].items():
        if '|' in k or KIND.get(k) != 'card': continue      # raw single cards only (the panel is for cards and DON!!)
        n = v['n']['confirmed']['90']
        if v.get('ok') and v['w']['90']['range_kind'] == 'quartiles' and v['w']['90']['estimate'] * j['fx'] >= 60 and n > found.get('rich', (0,))[0]: found['rich'] = (n, k, v, j['fx'])
        if v.get('ok') and v['sc']['optimistic'] * j['fx'] < 10 and 'cheap' not in found: found['cheap'] = (n, k, v, j['fx'])
        if v.get('ok') and any(w[0] == 'ask_low' for w in v['warn']) and any(w[0] == 'few' for w in v['warn']) and 'mixed' not in found: found['mixed'] = (n, k, v, j['fx'])
        if not v.get('ok') and n and 'thin' not in found: found['thin'] = (n, k, v, j['fx'])
RICH, MIXED, THIN, CHEAP = found['rich'], found['mixed'], found['thin'], found['cheap']
CAT = json.load(open(REPO + 'market_catalog.json'))
ids = {k for f in glob.glob(REPO + 'market_intel/[0-9]*.json') for k in json.load(open(f))['items']}
NONE = next('t:' + str(c[0]) for c in CAT['cards'] if c[5] == 'card' and 't:' + str(c[0]) not in ids)

def aud(v):
    big = abs(v) >= 100
    s = f'{abs(v):,.0f}' if big else f'{abs(v):,.2f}'
    return ('−' if v < 0 else '') + 'A$' + s

# Deal Checker fixture (same shape as deal_check_test.py): sells for A$100, most between A$90 and A$110
RULES = json.load(open(REPO + 'deal_check.json'))['rules']
CARDS = {'ja|OP05-119|aa': ['j:OP05-119_p1', 'Monkey.D.Luffy', 105, [100, 9, 90, 110], [[98, 'shopa', '111111111111'], [104, 'shopb', '222222222222']]]}
LISTING = {'id': '999999999999', 'title': 'One Piece Luffy OP05-119 SEC Parallel Japanese', 'url': 'https://www.ebay.com.au/itm/999999999999', 'image': None, 'price': 70, 'currency': 'AUD', 'post': 5,
           'country': 'AU', 'aspects': [{'name': 'Language', 'value': 'Japanese'}], 'offers': False, 'auction': False, 'seller': ['99.8', 2500], 'sellerId': 'tokyo_cards', 'ended': False, 'group': False}

# owner page fixture: six Top Picks; at 30 days one each of supported / break-even / below / too few sales,
# one old enough with nothing written yet, one published yesterday
DAY = 86400
def iso(ago): return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - ago * DAY))
def rec(i, ago, **m):
    return dict({'id': f'00000000-0000-0000-0000-00000000000{i}', 'rec_key': f'v1|{i}|0|1', 'kind': 'top', 'listing_id': f'v1|{i}|0', 'printing_key': 't:1', 'num': 'OP01-001', 'lang': 'en',
                 'condition': 'New', 'published_at': iso(ago), 'title': f'RECORD{i} Zoro OP01-001', 'url': f'https://www.ebay.com.au/itm/{i}', 'price': 70, 'post': 5, 'gst': 5, 'total': 80, 'worth': 100,
                 'savings': 20, 'pct_under': 20, 'resale_profit': None, 'resale_claimed': False, 'confidence': 78, 'confidence_band': 'high', 'sold_n': 6, 'algo': 'top-pick-e2', 'tier': 1, 'rarity': 'SR', 'liquidity': 'active'}, **m)
def fu(i, outcome, median, **m):
    return dict({'id': f'f{i}', 'record_id': f'00000000-0000-0000-0000-00000000000{i}', 'horizon_days': 30, 'n_sales': 5 if median else 1, 'median_aud': median,
                 'change_vs_cost_pct': round((median - 80) / 80 * 100, 1) if median else None, 'change_vs_worth_pct': None, 'net_outcome_aud': round(median * 0.866 - 11.85 - 80, 2) if median else None,
                 'discount_supported': (median >= 90) if median else None, 'valuation_error_pct': round((100 - median) / median * 100, 1) if median else None, 'outcome': outcome}, **m)
RECS = [rec(1, 40), rec(2, 41, lang='ja', confidence=62), rec(3, 42), rec(4, 43), rec(5, 44), rec(6, 1)]
FUS = [fu(1, 'supported_value', 96), fu(2, 'break_even', 80), fu(3, 'below_cost', 60), fu(4, 'insufficient_evidence', None)]
FUNNEL = [{'day': time.strftime('%Y-%m-%d', time.gmtime()), 'runs': 4, 'updated_at': iso(0),
           'intake': {'stages': {'retrieved': 200, 'parsed': 120, 'numbered': 100, 'printing': 60, 'kept': 4}, 'first': {'seller': 80, 'artwork': 40, 'savings': 56, 'grading': 20},
                      'all': {'seller': 90, 'artwork': 40, 'savings': 70, 'grading': 20}, 'words': {'seller': {'seller feedback': 80}},
                      'examples': {'seller': [{'id': 'v1|777777777777|0', 'title': 'EXAMPLE Nami OP01-016 alt art', 'total': 55.5, 'why': 'seller feedback'}],
                                   'artwork': [{'id': 'v1|888888888888|0', 'title': 'EXAMPLE Luffy parallel', 'total': 120, 'why': 'photo shows another version'}]}},
           'feed': {'stages': {'feed': 50}, 'first': {'stale': 30, 'savings': 14}, 'all': {'stale': 30, 'savings': 40}, 'accepted': {'solid': 4, 'board': 2}, 'examples': {}, 'words': {}}}]
MISSING = {'code': 'PGRST205', 'message': "Could not find the table 'public.pick_records' in the schema cache"}

fails = []
async def run(case, steps, member=False, tester=False, owner=False, intel='ok', cfg='ok', tables='ok', width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 1400}, device_scale_factor=1, accept_downloads=True)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        seen = {'intel': 0, 'tables': 0, 'rpc': [], 'writes': []}
        flags, reviews = [], []
        async def sb(route):
            u, m = route.request.url, route.request.method
            if m == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': member or owner, 'source': 'stripe' if member else None})
            if '/rpc/am_tester' in u: return await route.fulfill(json=tester or owner)
            if '/rpc/am_owner' in u: return await route.fulfill(json={'owner': owner, 'claimable': False})
            if '/functions/v1/check-deal' in u or '/functions/v1/smooth-task' in u: return await route.fulfill(json={'ok': True, 'id': 7, 'left': 29, 'listing': LISTING})
            if '/rpc/deal_check_start' in u: return await route.fulfill(json={'ok': True, 'id': 8, 'left': 28})
            if '/rpc/flag_pick' in u:
                body = json.loads(route.request.post_data or '{}'); seen['rpc'].append(('flag_pick', body))
                flags.append({'id': f'fl{len(flags)}', 'record_id': body['p_record'], 'reason': body['p_reason'], 'note': body.get('p_note'), 'evidence_url': body.get('p_evidence'), 'flagged_at': iso(0)})
                return await route.fulfill(json='00000000-0000-0000-0000-0000000000ff')
            if '/rpc/review_rejection' in u:
                body = json.loads(route.request.post_data or '{}'); seen['rpc'].append(('review_rejection', body))
                reviews.append({'listing_id': body['p_listing'], 'reason': body['p_reason'], 'verdict': body['p_verdict'], 'reviewed_at': iso(0)})
                return await route.fulfill(json='00000000-0000-0000-0000-0000000000fe')
            for t, rows in (('pick_records', RECS), ('pick_followups', FUS), ('pick_flags', flags), ('deal_funnel_days', FUNNEL), ('deal_funnel_reviews', reviews)):
                if f'/rest/v1/{t}' in u:
                    seen['tables'] += 1
                    if m != 'GET': seen['writes'].append((m, t))
                    if tables == 'missing': return await route.fulfill(status=404, json=MISSING)
                    return await route.fulfill(json=rows if tables == 'ok' else [])
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path = route.request.url.split('/master/', 1)[1].split('?')[0]
            if path.startswith('market_intel/'):
                seen['intel'] += 1
                if intel == 'gone': return await route.fulfill(status=404, body='')
                if intel == 'slow': await asyncio.sleep(12)
            if path == 'market_config.json' and cfg == 'gone': return await route.fulfill(status=404, body='')
            # 1 Jan 2027: this file checks the section on its own, as it is on a page with no OneMate price (Japanese
            # cards, DON!!, cards the price engine leaves out). Under a OneMate price it gives no value of its own:
            # that is tests-web/onemate_price_test.py.
            if path.startswith('onemate_price/'): return await route.fulfill(status=404, body='')
            if path == 'deal_check.json': return await route.fulfill(json={'updated': 1, 'printingSchema': 2, 'rules': RULES, 'cards': CARDS})
            f = REPO + path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        def handle(r):
            u = r.request.url
            if 'localhost' in u: return asyncio.ensure_future(r.continue_())
            if 'supabase.co' in u: return asyncio.ensure_future(sb(r))
            if 'raw.githubusercontent.com' in u: return asyncio.ensure_future(raw(r))
            return asyncio.ensure_future(r.abort())
        await ctx.route('**/*', handle)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        async def txt(): return await pg.evaluate('document.body.innerText')
        def check(ok, what):
            print(('  ok   ' if ok else '  FAIL ') + f'{case}: {what}')
            if not ok: fails.append(f'{case}: {what}')
        async def go(path, wait=6500, shot=None):
            await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait)
            if shot: await pg.screenshot(path=f'{OUT}/intel-{case}-{shot}.png', full_page=True)
            return await txt()
        async def tap(label, wait=900, exact=False):
            await pg.get_by_text(label, exact=exact).first.click(); await pg.wait_for_timeout(wait); return await txt()
        async def fits(): return await pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
        async def shot(name, target=None):
            el = pg.get_by_test_id(target).first if target else None
            if el: await el.scroll_into_view_if_needed()
            await pg.screenshot(path=f'{OUT}/intel-{case}-{name}.png', full_page=not target)
        await steps(dict(go=go, tap=tap, txt=txt, check=check, seen=seen, pg=pg, fits=fits, shot=shot, flags=flags))
        check(not errs, 'no page errors' + (': ' + '; '.join(errs)[:300] if errs else ''))
        await b.close()

async def hidden(t):
    w = await t['go']('/card/' + RICH[1])
    t['check']('Market intelligence' not in w and 'Estimated market value' not in w and 'Buying guide' not in w, 'no panel, no lock, no Pro tag for it')
    t['check'](t['seen']['intel'] == 0, 'the market intelligence file is not downloaded')
    w = await t['go']('/picks', 4000)
    t['check']('Only the owner can see this page' in w and 'RECORD1' not in w, '/picks: refused')
    t['check'](t['seen']['tables'] == 0, '/picks: no owner table is even asked for')

async def tester_free(t):
    n, k, v, fx = MIXED
    w = await t['go']('/card/' + k, shot='card')
    t['check']('Market intelligence' in w and 'Estimated market value' in w and aud(v['w']['90']['estimate'] * fx) in w, f'value shown in A$ ({aud(v["w"]["90"]["estimate"] * fx)})')
    t['check']('Verified sales' in w and 'Last confirmed sale' in w and v['conf']['label'] in w, 'sales, last sale and the confidence word')
    t['check'](f'{v["conf"]["score"]}/100' not in w and 'See the evidence' not in w and 'Buying guide' not in w, 'no score, no evidence, no buying guide on a free account')
    t['check']('Pro adds' in w and 'typical selling range' in w.lower() or 'observed range' in w.lower(), 'one Pro note names what Pro adds')
    few = next(x[1] for x in v['warn'] if x[0] == 'few'); ask = next(x[1] for x in v['warn'] if x[0] == 'ask_low')
    t['check'](few in w, 'essential warning (few sales) is shown to a free account')
    t['check'](ask not in w, 'the asking-vs-sold extra is Pro')
    t['check']('is being tested' in w, 'marked as being tested')
    t['check'](await t['fits'](), 'fits a 390px phone')

async def tester_pro(t):
    n, k, v, fx = RICH
    w = await t['go']('/card/' + k, shot='card')
    est = aud(v['w']['90']['estimate'] * fx)
    t['check'](est in w and f'{aud(v["w"]["90"]["low"] * fx)}–{aud(v["w"]["90"]["high"] * fx)}' in w, f'value {est} and the typical selling range')
    t['check'](f'{v["conf"]["label"]} · {v["conf"]["score"]}/100' in w and 'Sales activity' in w and '30-day movement' in w, 'confidence score, activity and movement')
    t['check']('Buying guide' in w and 'Conservative purchase' in w and 'Typical purchase' in w and 'Break-even purchase' in w, 'buying guide with its three lines')
    t['check']('Pro adds' not in w, 'no Pro note for a member')
    await t['shot']('panel', 'intel')
    w = await t['tap']('See the evidence')
    t['check']('Value by period' in w and 'Why the confidence is' in w and 'Newest sales on record' in w and v['conf']['why'][0][3] in w, 'evidence: periods, the reasons for the score, the sales')
    t['check']('not a forecast' in w, 'sales frequency is labelled as history, not time to sell')
    await t['shot']('evidence')
    w = await t['tap']('Change fees, postage and margin')
    t['check']('Margin is profit as a share of the sale price; ROI is profit as a share of what you paid' in w, 'margin and ROI are told apart')
    t['check']('eBay Pro Starter' in w and CFG['checked'] in w, 'fee preset comes from market_config.json with its checked date')
    typical = round(v['sc']['typical'] * fx, 2)
    keep = typical - (typical * 13.4 / 100 + 0.3) - 10.55 - 1.0
    t['check'](aud(keep) in w and aud(keep - 0.2 * typical) in w, f'typical: keep {aud(keep)}, pay up to {aud(keep - 0.2 * typical)} for a 20% margin')
    box = t['pg'].get_by_label('Profit margin you want (%)')
    await box.fill('0'); await t['pg'].wait_for_timeout(700); w = await t['txt']()
    t['check'](w.count(aud(keep)) >= 3, 'margin 0: the most to pay equals break-even')
    await box.fill('abc'); await t['pg'].wait_for_timeout(700); w = await t['txt']()
    t['check']('Profit margin must be between 0 and 99%' in w and 'Typical purchase' not in w, 'a margin that is not a number: a warning and no price')
    await box.fill('20'); await t['pg'].wait_for_timeout(500)
    await t['pg'].get_by_test_id('buying-guide').get_by_role('button', name='Other', exact=True).click(); await t['pg'].wait_for_timeout(600); await t['pg'].get_by_label('Selling fee (% of the sale)').fill('10'); await t['pg'].wait_for_timeout(700); w = await t['txt']()
    keep10 = typical - typical * 0.10 - 10.55 - 1.0
    t['check'](aud(keep10) in w, f'own fee of 10%: keep {aud(keep10)}')
    await t['shot']('guide', 'buying-guide')
    t['check'](await t['fits'](), 'fits the screen')
    # a card that sells for less than it costs to post: no buying price is invented
    w = await t['go']('/card/' + CHEAP[1], shot='cheap')
    t['check'](w.count('No price works') == 2 and 'Break-even purchase' in w, 'a card under A$10: "No price works" for both purchases')
    # too few sales, and no sales at all
    n2, k2, v2, _ = THIN
    w = await t['go']('/card/' + k2, shot='thin')
    t['check']('Insufficient market data' in w and 'Estimated market value' not in w and 'Buying guide' not in w, f'{n2} sale(s): "Insufficient market data", no value and no guide')
    w = await t['go']('/card/' + NONE)
    t['check']('Insufficient market data' in w and 'No completed sales of this exact printing' in w, 'a card with no sales on record says so')

async def slow(t):
    await t['pg'].goto('http://localhost:8765/card/' + RICH[1]); await t['pg'].wait_for_timeout(7000)
    t['check'](await t['pg'].get_by_test_id('intel-loading').count() == 1, 'a loading state while the file downloads')
    await t['shot']('loading', 'intel-loading')
    await t['pg'].wait_for_timeout(9000); w = await t['txt']()
    t['check']('Estimated market value' in w and await t['pg'].get_by_test_id('intel-loading').count() == 0, 'then the value')

async def gone(t):
    w = await t['go']('/card/' + RICH[1])
    t['check']('Insufficient market data' in w and 'Estimated market value' not in w, 'file missing: "Insufficient market data", never a made-up value')

async def nocfg(t):
    w = await t['go']('/card/' + RICH[1])
    w = await t['tap']('Change fees, postage and margin')
    t['check']('couldn’t load the fee presets, so no fee is assumed' in w and 'eBay Pro Starter' not in w, 'no presets: no fee is assumed, and it says so')

async def checker(t):
    await t['pg'].goto('http://localhost:8765/check?mode=paste'); await t['pg'].wait_for_timeout(5000)
    await t['pg'].get_by_test_id('check-input').fill('https://www.ebay.com.au/itm/999999999999')
    await t['tap']('Check this deal', 2500, exact=True); w = await t['txt']()
    # printing safety: no photo to compare, so the checker asks first, and there is no guide while it does
    t['check']('If you bought it to resell' not in w and await t['pg'].get_by_test_id('confirm-version').count() == 1, 'Deal Checker: no buying guide until the printing is confirmed')
    await t['pg'].get_by_test_id('confirm-version').click(); await t['pg'].wait_for_timeout(1500); w = await t['txt']()
    t['check']('If you bought it to resell' in w and 'Break-even purchase' in w, 'Deal Checker: the buying guide sits under the verdict')
    t['check']('A$74.75' in w and 'A$54.75' in w, 'sells for A$100: break-even A$74.75, pay up to A$54.75 for 20%')
    t['check']('−A$0.25' in w and 'margin' in w and 'ROI' in w, 'at the listing’s A$75 delivered: a A$0.25 loss, shown with margin and ROI')
    await t['shot']('checker', 'deal-buying-guide')

async def owner(t):
    w = await t['go']('/stats', 4000)
    t['check']('Top Pick accuracy and rejected deals' in w, 'Owner stats links to it')
    w = await t['go']('/picks', 5000, shot='picks')
    t['check']('Top Pick accuracy' in w and 'RECORD1' in w, 'the owner sees the record')
    head = await t['pg'].get_by_test_id('picks-headline').inner_text()
    t['check']('5 old enough to assess at 30 days' in head and '2 awaiting evidence · 1 with too few later sales' in head, 'published 6: 5 eligible, 2 awaiting, 1 too few sales')
    t['check'](w.count('1 of 3') >= 3 and '33.3%' in w, 'each outcome is a share of the 3 assessed, with the count beside it')
    t['check']('0 of 6' in w, 'printing errors are a share of all 6 published')
    t['check']('Unresolved (3)' in w and 'Assessed (3)' in w, 'unresolved recommendations are listed apart')
    t['check']('English' in w and 'Japanese' in w and 'High (75–89)' in w and 'Moderate (60–74)' in w and 'top-pick-e2' in w, 'breakdowns by language, confidence band and algorithm')
    # flag the below-cost one as an incorrect printing
    await t['pg'].get_by_text('Flag as incorrect', exact=True).nth(3).click(); await t['pg'].wait_for_timeout(700)
    await t['tap']('Save the flag', exact=True); w = await t['txt']()
    t['check']('Give a reason or a link as evidence' in w and not t['seen']['rpc'], 'a flag needs a reason or evidence')
    await t['pg'].get_by_label('Reason').fill('photo shows the alt art'); await t['tap']('Save the flag', 1800, exact=True); w = await t['txt']()
    call = t['seen']['rpc'][0] if t['seen']['rpc'] else (None, {})
    t['check'](call[0] == 'flag_pick' and call[1].get('p_reason') == 'incorrect_printing' and call[1].get('p_note') == 'photo shows the alt art', 'the flag goes through flag_pick()')
    t['check'](not t['seen']['writes'], 'nothing writes to the record tables directly')
    t['check']('Incorrect printing' in w and '1 of 6' in w and 'Flagged: Incorrect printing: photo shows the alt art' in w, 'the flagged pick counts as a printing error (1 of 6)')
    async with t['pg'].expect_download() as dl:
        await t['pg'].get_by_text('Export CSV', exact=True).click()
    path = await (await dl.value).path(); csv = open(path, encoding='utf-8', newline='').read().split('\r\n')
    t['check'](csv[0].startswith('recommendation,kind,published_at') and len(csv) == 7 and 'pending' in csv[5], f'CSV: a header and 6 rows, pending where nothing is measured ({len(csv) - 1} rows)')
    w = await t['tap']('Last 7 days', 900, exact=True)
    t['check']('1 old enough' not in w and 'Unresolved (1)' in w, 'Last 7 days: only the newest, unresolved')
    await t['tap']('All time', 600, exact=True)
    # funnel
    w = await t['txt']()
    t['check']('200 new listings from 4 runs' in w and '120 of 200' in w and '4 of 200' in w, 'funnel stages with counts of the 200 retrieved')
    t['check']('first reason for 80 of 200 · applies to 90' in w, 'first reason and every listing it applies to')
    t['check']('Printing safety check: kept strict whatever the count.' in w, 'printing checks are marked as never to be loosened')
    await t['pg'].get_by_test_id('funnel-seller').get_by_text('Rejected for seller requirements').click(); await t['pg'].wait_for_timeout(600)
    w = await t['txt']()
    t['check']('EXAMPLE Nami OP01-016 alt art' in w and 'seller feedback' in w, 'an example listing with the pipeline’s own words')
    await t['tap']('Too strict', 1800, exact=True)
    rv = [c for c in t['seen']['rpc'] if c[0] == 'review_rejection']
    t['check'](len(rv) == 1 and rv[0][1]['p_verdict'] == 'too_strict' and rv[0][1]['p_reason'] == 'seller', 'the review goes through review_rejection()')
    await t['shot']('funnel')
    w = await t['tap']('The saved feed now', 900)
    t['check']('50 listings in the feed' in w and '4 of 50' in w and 'Rejected for stale data' in w, 'the feed view: accepted and rejected of 50')
    t['check'](await t['fits'](), 'fits the screen')

async def owner_missing(t):
    w = await t['go']('/picks', 4500)
    t['check']('One step first' in w and '2026-12-20b-owner-intelligence.sql' in w, 'before the SQL is run: says which file to run')
async def owner_empty(t):
    w = await t['go']('/picks', 4500)
    t['check']('No recommendations recorded in this period' in w and 'Nothing saved for this period yet' in w, 'nothing recorded yet: says so, no zeros dressed as results')

async def main():
    await run('free', hidden)
    await run('pro-not-tester', hidden, member=True)
    await run('tester-free', tester_free, tester=True)
    await run('tester-pro', tester_pro, tester=True, member=True)
    await run('tester-pro-wide', tester_pro, tester=True, member=True, width=1280)
    await run('tester-pro-360', tester_free, tester=True, width=360)
    await run('slow', slow, tester=True, member=True, intel='slow')
    await run('file-missing', gone, tester=True, member=True, intel='gone')
    await run('no-presets', nocfg, tester=True, member=True, cfg='gone')
    await run('checker', checker, tester=True, member=True)
    await run('owner', owner, owner=True, width=1280)
    await run('owner-phone', owner, owner=True)
    await run('owner-sql-not-run', owner_missing, owner=True, tables='missing')
    await run('owner-empty', owner_empty, owner=True, tables='empty')
    print('\nFAILED:\n  ' + '\n  '.join(fails) if fails else '\nall passed')
    sys.exit(1 if fails else 0)
asyncio.run(main())
