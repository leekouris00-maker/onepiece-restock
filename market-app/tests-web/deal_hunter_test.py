# Browser check (20 Dec 2026): the Deal Hunter panel on the watchlist (src/DealHunter.jsx, src/hunterview.js).
# Supabase is faked in memory (profiles, recommendations, coverage, feedback, saved, purchases); nothing real is touched.
#   outsider   hunt_access says not allowed: no panel, and none of the hunt tables are read
#   no-sql     the SQL hasn't been run: nothing for a member; the owner sees the one-step note
#   free       a tester on a free account: makes a hunt from a template, is stopped at the plan's limit, sees the preview note
#   pro        a tester with Pro: deals and matches kept apart, reasons, save, dismiss, restore, hide seller, purchase, reset
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/deal_hunter_test.py OUTDIR
import asyncio, json, os, sys, urllib.parse
from playwright.async_api import async_playwright
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
CAT = json.load(open(REPO + 'market_catalog.json'))
CARD = next(c for c in CAT['cards'] if c[5] == 'card' and c[3] == 'Trafalgar Law (Alternate Art)')
K = 't:' + CARD[0]

def snap(n, kind='deal', total=110.0, seller='goodshop', name='Trafalgar Law (Alternate Art)'):
    money = {'price': total - 10, 'post': 10.0, 'gst': 0.0, 'total': total, 'budget_left': 150 - total}
    if kind == 'deal':
        money.update(value=150.0, low=135.0, high=165.0, save=150 - total, pct=round((150 - total) / 150 * 100, 1), sales=6, conf=70, band='moderate',
                     last_sale='2026-12-10', resale={'proceeds': 118.05, 'profit': round(118.05 - total, 2), 'break_even': 118.05, 'roi': 7.3})
    return {'listing_id': f'v1|{n}|0', 'printing_key': K, 'kind': kind, 'score': 60.0, 'cheapest_seen': kind == 'deal', 'have': 0,
            'why_personal': ['Matches your Trafalgar Law hunt.', f'A${150 - total:,.2f} under your maximum price (your budget, not a market saving).'],
            'why_financial': ['27% below the market estimate (A$150.00 from 6 confirmed sales of this exact printing).'] if kind == 'deal' else ['No market value yet: not enough confirmed sales of this exact printing. This is a match, not a verified deal.'],
            'money': money, 'card': {'num': CARD[2], 'name': name, 'lang': 'en', 'set': 'OP05', 'rarity': 'SR'},
            'listing': {'title': f'TESTROW {n} Trafalgar Law Alt Art English NM', 'url': f'https://www.ebay.com.au/itm/{n}', 'image': None, 'where': 'Australia',
                        'seller_id': seller, 'seller': ['99.8', 1500], 'offers': False, 'listed': 1797700000, 'seen': 1797730000, 'nm': True}}
def rec(pid, n, **kw):
    s = snap(n, **kw)
    return {'user_id': UID, 'profile_id': pid, 'listing_id': s['listing_id'], 'printing_key': K, 'kind': s['kind'], 'score': s['score'], 'total': s['money']['total'],
            'snapshot': s, 'status': 'live', 'first_seen': '2026-12-20T01:00:00Z', 'last_checked': '2026-12-20T02:11:00Z'}

fails = []
async def run(case, allowed=True, pro=False, owner=False, sql=True, limit=1, seed=False, width=390, steps=None):
    db = {'hunting_profiles': [], 'hunt_recommendations': [], 'hunt_coverage': [], 'hunt_feedback': [], 'hunt_saved': [], 'hunt_purchases': []}
    if seed:
        db['hunting_profiles'].append({'id': 'p1', 'user_id': UID, 'name': 'Law hunt', 'enabled': True, 'template': 'character', 'created_at': '2026-12-20T00:00:00Z',
                                       'filters': {'targets': {'characters': ['Law']}, 'lang': 'en', 'owned': 'exclude', 'budget': {'max': 150}, 'ui': {'scope': 'character', 'query': 'Law'}}})
        db['hunt_recommendations'] += [rec('p1', 111111111111), rec('p1', 222222222222, total=120.0, seller='otherShop'), rec('p1', 333333333333, kind='match', total=90.0)]
        db['hunt_coverage'].append({'profile_id': 'p1', 'user_id': UID, 'ran_at': '2026-12-20T02:11:00Z', 'ok': True,
                                    'counts': {'checked': 1437, 'deals': 2, 'held_back': 0, 'note': 'We checked 1,437 listings from the latest completed search. 2 passed every check and your deal requirements.'}})
    seen = {t: 0 for t in db}; seen['writes'] = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 3200}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1'); window.open = u => {{ (window.__opened = window.__opened || []).push(String(u)); return null; }};")
        async def sb(route):
            r, u = route.request, route.request.url
            cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
            if r.method == 'OPTIONS': return await route.fulfill(status=200, headers=cors, body='ok')
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}, {'key': 'pro_link', 'value': 'https://buy.stripe.com/m'}, {'key': 'pro_price', 'value': 'A$4.99 a month'}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': pro or owner, 'source': 'stripe' if pro else None})
            if '/rpc/am_tester' in u: return await route.fulfill(json=allowed or owner)
            if '/rpc/am_owner' in u: return await route.fulfill(json={'owner': owner, 'claimable': False})
            if '/rpc/hunt_access' in u:
                if not sql: return await route.fulfill(status=404, headers=cors, json={'code': 'PGRST202', 'message': 'Could not find the function public.hunt_access'})
                return await route.fulfill(headers=cors, json={'allowed': allowed, 'pro': pro, 'limit': limit, 'used': len(db['hunting_profiles'])})
            if '/rpc/hunt_reset_learning' in u:
                n = len(db['hunt_feedback']); db['hunt_feedback'].clear(); seen['writes'].append(('rpc', 'reset', None)); return await route.fulfill(headers=cors, json=n)
            path = urllib.parse.urlsplit(u); table = path.path.rsplit('/', 1)[1]; q = urllib.parse.parse_qs(path.query)
            if table in db:
                rows = db[table]
                if r.method == 'GET':
                    seen[table] += 1
                    return await route.fulfill(headers=cors, json=[x for x in rows if table != 'hunt_recommendations' or x['status'] == 'live'])
                body = json.loads(r.post_data) if r.post_data else None
                seen['writes'].append((r.method, table, body))
                def match(x):
                    for k, v in q.items():
                        if k in ('select', 'on_conflict', 'order', 'limit', 'columns'): continue
                        op, val = v[0].split('.', 1)
                        if op == 'eq' and str(x.get(k)) != val and not (isinstance(x.get(k), bool) and str(x.get(k)).lower() == val): return False
                        if op == 'neq' and str(x.get(k)) == val: return False
                    return True
                if r.method == 'POST':
                    for row in (body if isinstance(body, list) else [body]):
                        if table == 'hunting_profiles':
                            if len(rows) >= limit: return await route.fulfill(status=400, headers=cors, json={'code': 'P0001', 'message': f'Hunting profile limit reached for this plan ({limit})'})
                            row = dict(row, id=f'p{len(rows) + 1}', user_id=UID, enabled=True, created_at='2026-12-20T03:00:00Z')
                        elif any(x.get('listing_id') == row.get('listing_id') and x.get('action') == row.get('action') for x in rows): continue
                        else: row = dict(row, id=f'{table}-{len(rows) + 1}', user_id=UID, expires_at=None, bought_on='2026-12-20', postage=0, other_costs=0, qty=1, market_value=None)
                        rows.append(row)
                    return await route.fulfill(status=201, headers=cors, body='')
                if r.method == 'PATCH':
                    for x in rows:
                        if match(x): x.update(body)
                    return await route.fulfill(status=204, headers=cors, body='')
                if r.method == 'DELETE':
                    rows[:] = [x for x in rows if not match(x)]
                    return await route.fulfill(status=204, headers=cors, body='')
            if '/rest/v1/watchlist' in u: return await route.fulfill(json=[{'card': K, 'below': None, 'above': None, 'deal_below': None, 'created_at': '2026-12-01T00:00:00Z'}] if r.method == 'GET' else [])
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            f = REPO + route.request.url.split('/master/', 1)[1].split('?')[0]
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
        async def go(wait=6000):
            await pg.goto('http://localhost:8765/watchlist'); await pg.wait_for_timeout(wait); return await txt()
        async def tap(label, wait=1300, nth=0, exact=True):
            await pg.get_by_text(label, exact=exact).nth(nth).click(); await pg.wait_for_timeout(wait); return await txt()
        async def fill(label, value):
            await pg.get_by_label(label, exact=False).first.fill(value); await pg.wait_for_timeout(200)
        async def shot(name): await pg.screenshot(path=f'{OUT}/hunter-{case}-{name}.png', full_page=True)
        await steps(dict(go=go, tap=tap, fill=fill, txt=txt, check=check, seen=seen, db=db, pg=pg, shot=shot))
        check(not errs, 'no page errors' + (': ' + '; '.join(errs)[:300] if errs else ''))
        await b.close()

async def outsider(t):
    w = await t['go']()
    t['check']('Watchlist' in w or 'watchlist' in w, 'the watchlist itself is there')
    t['check']('Deal Hunter' not in w, 'no panel, no lock, no "coming soon"')
    t['check'](all(t['seen'][k] == 0 for k in t['db']), 'none of the hunt tables are read')

async def no_sql_member(t):
    w = await t['go']()
    t['check']('Deal Hunter' not in w, 'nothing shown while the SQL has not been run')

async def no_sql_owner(t):
    w = await t['go']()
    t['check']('Deal Hunter' in w and '2026-12-20b-deal-hunter.sql' in w, 'the owner sees the one step that is missing')
    t['check']('Find deals for me' not in w, 'and nothing that would fail')

async def free(t):
    w = await t['go']()
    t['check']('Deal Hunter' in w and 'Find deals for me' in w, 'the panel shows, closed')
    t['check'](t['seen']['hunting_profiles'] == 0, 'nothing is loaded until it is opened')
    w = await t['tap']('Find deals for me')
    t['check']('Start with a template' in w, 'an empty account is told how to start')
    w = await t['tap']('New hunt')
    t['check']('Hunt settings' in w and 'Graded cards, DON!! cards and auctions are not searched yet' in w, 'the editor opens and says what is not searched')
    w = await t['tap']('Character')
    t['check']('Enter a character' in w, 'a character hunt needs a name before it can be saved')
    await t['fill']('Character name', 'Law'); await t['fill']('Maximum delivered price', '150')
    await t['tap']('English')
    await t['shot']('editor')
    w = await t['tap']('Save hunt', 2500)
    posts = [b for m, tb, b in t['seen']['writes'] if m == 'POST' and tb == 'hunting_profiles']
    t['check'](len(posts) == 1 and posts[0]['filters']['targets'] == {'characters': ['Law']} and posts[0]['filters']['budget'] == {'max': 150}
               and posts[0]['filters']['lang'] == 'en' and posts[0]['template'] == 'character' and 'user_id' not in posts[0], 'the hunt is saved to the account in the shape the server reads, without an account id from the app')
    t['check']('Law · English · up to A$150' in w and 'Not searched yet' in w, 'the saved hunt is listed, and says it has not been searched yet')
    t['check']('Free accounts have 1 hunt' in w, 'at the limit: says so, with the way to Pro')
    disabled = await t['pg'].get_by_role('button', name='New hunt').is_disabled()
    t['check'](disabled, 'New hunt is off at the limit')
    t['check']('No results for your hunts yet' in w, 'an honest empty inbox')
    w = await t['tap']('Pause', 2000)
    t['check']('paused' in w and 'Paused: not being searched' in w, 'pause')
    w = await t['tap']('Remove', 2000)
    t['check'](not t['db']['hunting_profiles'] and 'Start with a template' in w, 'remove')
    await t['shot']('end')

async def pro(t):
    await t['go']()
    w = await t['tap']('Open my hunts', 2500)
    await t['shot']('inbox')
    t['check']('Law hunt' in w and 'We checked 1,437 listings' in w, 'the hunt with its coverage sentence')
    t['check'](w.count('TESTROW') == 1 and 'TESTROW 111111111111' in w, 'For you: one row per printing, the better one')
    t['check']('A$40.00 below the A$150.00 market estimate (27%)' in w and '6 confirmed sales of this exact printing' in w, 'the saving, its evidence and confidence')
    t['check']('A$100.00 + A$10.00 postage + A$0.00 estimated GST' in w and 'A$110.00' in w, 'the delivered price and its parts')
    t['check']('your budget, not a market saving' in w, 'budget headroom is worded as the budget')
    w = await t['tap']('Why this?')
    t['check']('an ordering aid, not a probability' in w and 'Found by: Law hunt' in w and 'cheapest verified listing of this printing in the latest search' in w, 'the reasons, the hunt and what the score is')
    w = await t['tap']('Matches')
    t['check']('TESTROW 333333333333' in w and 'Match only. No verified market saving' in w and 'below the A$' not in w.split('TESTROW 333333333333')[0].split('Inbox')[-1], 'matches are kept apart and claim no saving')
    w = await t['tap']('Watchlist', nth=-1)
    t['check'](w.count('TESTROW') == 3, 'Watchlist tab: every listing of the watched printing')
    await t['tap']('For you')
    w = await t['tap']('Save', 2000)
    t['check'](len(t['db']['hunt_saved']) == 1 and 'Unsave' in w, 'save')
    w = await t['tap']('Saved', 1500)
    t['check']('TESTROW 111111111111' in w, 'Saved tab')
    await t['tap']('For you')
    w = await t['tap']('Not interested', 2000)
    t['check']('TESTROW 222222222222' in w and 'TESTROW 111111111111' not in w, 'dismissed: gone, and the next listing of that printing takes its place')
    w = await t['tap']('Dismissed', 1500)
    t['check']('TESTROW 111111111111' in w and 'Restore' in w, 'Dismissed tab')
    w = await t['tap']('Restore', 2000)
    t['check'](not [f for f in t['db']['hunt_feedback'] if f['action'] == 'not_interested'], 'restore removes the dismissal')
    await t['tap']('For you')
    await t['tap']('Why this?')
    w = await t['tap']('Hide seller', 2000)
    t['check']('Unhide goodshop' in w and 'TESTROW 222222222222' in w and 'TESTROW 111111111111' not in w, 'hide seller: their listings go, and it can be undone')
    w = await t['tap']('Unhide goodshop', 2000)
    await t['tap']('Bought this')
    await t['fill']('What you paid in total', '108.50')
    w = await t['tap']('Record purchase', 2500)
    buys = t['db']['hunt_purchases']
    t['check'](len(buys) == 1 and buys[0]['amount'] == 108.5 and 'market_value' not in [k for m, tb, b in t['seen']['writes'] if tb == 'hunt_purchases' for k in b], 'purchase recorded once; the app sends no market value')
    w = await t['tap']('Purchased', 1500)
    t['check']('Self-reported: 1 purchase, A$108.50 paid.' in w and 'Against the market value' not in w, 'Purchased: self-reported total, no saving claimed without a value on file')
    await t['tap']('For you')
    await t['tap']('Why this?'); await t['tap']('Wrong printing', 2000)
    w = await t['tap']('Reset my feedback')
    w = await t['tap']('Delete everything I dismissed, reported or hid', 2500)
    t['check'](not t['db']['hunt_feedback'] and ('rpc', 'reset', None) in t['seen']['writes'], 'reset clears the feedback')
    t['check']('No alerts are sent yet' in w and 'not every listing on eBay' in w and 'only testers can see it' in w, 'the limits are stated on the panel')
    t['check']('saving' not in ' '.join(json.dumps(b) for m, tb, b in t['seen']['writes'] if tb == 'hunt_feedback') and all('user_id' not in (b or {}) for m, tb, b in t['seen']['writes'] if isinstance(b, dict)), 'no write carries an account id from the app')
    await t['shot']('end')

async def wide(t):
    await t['go']()
    w = await t['tap']('Open my hunts', 2500)
    await t['shot']('inbox')
    t['check']('TESTROW 111111111111' in w, 'computer width: the inbox draws')
    over = await t['pg'].evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth + 2')
    t['check'](not over, 'nothing runs off the side')

async def main():
    await run('outsider', allowed=False, pro=True, steps=outsider)
    await run('no-sql-member', pro=True, sql=False, steps=no_sql_member)
    await run('no-sql-owner', owner=True, sql=False, steps=no_sql_owner)
    await run('free', steps=free)
    await run('pro', pro=True, limit=10, seed=True, steps=pro)
    await run('pro-360', pro=True, limit=10, seed=True, width=360, steps=wide)
    await run('pro-1280', pro=True, limit=10, seed=True, width=1280, steps=wide)
    print('\nALL PASSED' if not fails else f'\n{len(fails)} FAILED:\n  ' + '\n  '.join(fails))
    sys.exit(1 if fails else 0)
asyncio.run(main())
