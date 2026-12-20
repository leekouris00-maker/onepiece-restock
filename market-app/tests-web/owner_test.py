# Browser check (20 Dec 2026): the owner dashboard (app/owner.jsx, upgrade 6B).
#   member / signed-in non-owner   refused, and none of the owner tables is even asked for
#   owner, desktop and phone       overview, Top Pick performance (denominators, small-sample warning), deal rejections
#                                  (four populations kept apart, examples expand), pricing accuracy, printing conflicts
#                                  (expand, record a resolution through resolve_conflict(); the row itself isn't written),
#                                  API usage (budget warning), history, the period filter (custom range, bad dates)
#   owner, SQL not run             "One step first"
#   owner, nothing recorded        every section says so; no figure is made up
# Fixtures only (below); no real database. Usage: python tests-web/spa.py web-dist &  then  python tests-web/owner_test.py OUTDIR
import asyncio, json, os, sys, time
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
CHROME = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
DAY = 86400
def iso(ago): return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - ago * DAY))
def rec(i, ago, **m):
    return dict({'id': f'00000000-0000-0000-0000-00000000000{i}', 'kind': 'top', 'listing_id': f'v1|{i}|0', 'printing_key': 't:1', 'num': 'OP01-001', 'lang': 'en', 'published_at': iso(ago),
                 'title': f'RECORD{i} Zoro OP01-001', 'url': f'https://www.ebay.com.au/itm/{i}', 'total': 80, 'worth': 100, 'savings': 20, 'confidence': 78, 'algo': 'top-pick-evidence-v2',
                 'algo_versions': {'valuation_engine': 'v1', 'printing_matcher': 'v3', 'image_matcher': 'v2'}, 'approval': 'owner_approved', 'card_name': 'Roronoa Zoro', 'set_code': 'OP01', 'conflict_keys': None}, **m)
def fu(i, outcome, median, h=30):
    return {'id': f'f{i}{h}', 'record_id': f'00000000-0000-0000-0000-00000000000{i}', 'horizon_days': h, 'n_sales': 5 if median else 1, 'median_aud': median, 'outcome': outcome,
            'net_outcome_aud': round(median * 0.866 - 11.85 - 80, 2) if median else None, 'valuation_error_pct': round((100 - median) / median * 100, 1) if median else None,
            'outcome_confidence': 70 if median else None, 'discount_supported': (median >= 90) if median else None, 'engine_version': 'v1'}
RECS = [rec(1, 40), rec(2, 41), rec(3, 42), rec(4, 43), rec(5, 44, kind='solid'), rec(6, 1), rec(7, 200)]
FUS = [fu(1, 'supported_value', 120), fu(2, 'break_even', 80), fu(3, 'below_cost', 50), fu(4, 'insufficient_evidence', None), fu(5, 'supported_value', 110), fu(1, 'below_cost', 60, 7)]
def run_row(ago_h, new, **u):
    return {'run_at': iso(ago_h / 24), 'seconds': 60, 'stages': {'retrieved': 800, 'kept': 3},
            'populations': {'results': 900, 'duplicates': 100, 'unique': 800, 'new': new, 'seen_before': None if new is None else 800 - new, 'feed': 1400, 'feed_new': 3, 'feed_retained': 1397,
                            'first_new': None if new is None else {'seller': new // 2, 'stale': new // 4}},
            'first_stop': {'seller': 300, 'stale': 400}, 'accepted': {'solid': 6, 'board': 4},
            'usage': dict({'ebay_calls': 20, 'sold_calls': 2, 'sold_day_used': 30, 'sold_day_cap': 60, 'photo_checks': 10, 'photo_cap': 60, 'language_reads': 1}, **u)}
RUNS = [run_row(0.2, 40, sold_day_used=53), run_row(0.7, 20), run_row(1.2, None)]
EXAMPLES = [{'run_at': iso(0.01), 'examples': {'seller': [{'id': 'v1|777777777777|0', 'title': 'EXAMPLE Nami OP01-016 alt art', 'total': 55.5, 'why': 'seller feedback under 99%'}]}}]
CONFLICTS = [
    {'conflict_key': 'comps:don:t:x-a+u:b', 'pipeline': 'comps', 'kind': 'don', 'printing_keys': ['t:x-a', 'u:b'], 'cards': [{'key': 't:x-a', 'num': '', 'name': 'CONFLICTA Gomu Gomu DON!!', 'set': 'P Promo', 'rarity': 'DON!!', 'lang': 'en'}, {'key': 'u:b', 'num': '', 'name': 'DON Nike', 'set': '', 'rarity': '', 'lang': None}],
     'sale_ids': ['366683562606', '178466209809'], 'sale_count': 2, 'sale_sig': 's1', 'impact': {'t:x-a': {'with': 110, 'without': 105.4, 'n_with': 8, 'n_without': 6, 'pct': 4.4}, 'u:b': {'with': 120, 'without': 124, 'n_with': 10, 'n_without': 8, 'pct': -3.2}},
     'quarantined': False, 'recommended': 'DON!! cards share names across sets.', 'first_seen': '2026-12-19', 'last_seen': '2026-12-20', 'status': 'open', 'note': None, 'resolved_at': None},
    {'conflict_key': 'ledger:jp_parallel:j:A+j:A_p1', 'pipeline': 'ledger', 'kind': 'jp_parallel', 'printing_keys': ['j:A', 'j:A_p1'], 'cards': [{'key': 'j:A', 'num': 'OP01-016', 'name': 'CONFLICTB Nami', 'set': 'OP01', 'rarity': 'R', 'lang': 'ja'}, {'key': 'j:A_p1', 'num': 'OP01-016', 'name': 'Nami (Parallel)', 'set': 'OP01', 'rarity': 'R', 'lang': 'ja'}],
     'sale_ids': ['111111111111'], 'sale_count': 1, 'sale_sig': 's2', 'impact': {'j:A': {'with': None, 'without': None, 'n_with': 0, 'n_without': 0, 'pct': None}}, 'quarantined': True, 'recommended': 'Keep on hold.',
     'first_seen': '2026-12-18', 'last_seen': '2026-12-20', 'status': 'open', 'note': None, 'resolved_at': None},
    {'conflict_key': 'comps:alt_art:t:1+t:2', 'pipeline': 'comps', 'kind': 'alt_art', 'printing_keys': ['t:1', 't:2'], 'cards': [{'key': 't:1', 'num': 'OP01-001', 'name': 'CONFLICTC Zoro', 'set': 'OP01', 'rarity': 'L', 'lang': 'en'}],
     'sale_ids': ['222222222222'], 'sale_count': 1, 'sale_sig': 's3', 'impact': {}, 'quarantined': False, 'recommended': 'x', 'first_seen': '2026-12-10', 'last_seen': '2026-12-12', 'status': 'resolved', 'note': 'both alt art', 'resolved_at': iso(3)}]
VERSIONS = [{'component': 'top_pick', 'version': 'v2', 'label': 'Top Pick scoring and evidence check', 'first_seen': iso(1)}, {'component': 'valuation_engine', 'version': 'v1', 'label': 'Valuation engine (market_value.py)', 'first_seen': iso(1)}]
COUNTS = {'first_seen_in_period': 3210, 'seen_in_period': 4000, 'rechecked': 2900, 'checks': 61000, 'remembered': 4100, 'keep_days': 60}
MISSING = {'code': '42703', 'message': 'column pick_records.algo_versions does not exist'}
OWNER_TABLES = {'pick_records': RECS, 'pick_followups': FUS, 'pick_flags': [], 'printing_conflicts': CONFLICTS, 'algorithm_versions': VERSIONS}

fails = []
async def run(case, steps, owner=False, tables='ok', width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'], **({'executable_path': CHROME} if CHROME else {}))
        ctx = await b.new_context(viewport={'width': width, 'height': 1400}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        seen = {'tables': 0, 'rpc': [], 'writes': [], 'runs_q': []}
        conflicts = [dict(c) for c in CONFLICTS]
        async def sb(route):
            u, m = route.request.url, route.request.method
            if m == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': True, 'source': None})
            if '/rpc/am_tester' in u: return await route.fulfill(json=owner)
            if '/rpc/am_owner' in u: return await route.fulfill(json={'owner': owner, 'claimable': False})
            if '/rpc/owner_listing_counts' in u:
                seen['tables'] += 1; seen['rpc'].append(('owner_listing_counts', json.loads(route.request.post_data or '{}')))
                if tables == 'missing': return await route.fulfill(status=404, json={'code': 'PGRST202', 'message': 'Could not find the function'})
                return await route.fulfill(json=COUNTS if tables == 'ok' else dict(COUNTS, first_seen_in_period=0, seen_in_period=0, rechecked=0, checks=0, remembered=0))
            if '/rpc/resolve_conflict' in u:
                body = json.loads(route.request.post_data or '{}'); seen['rpc'].append(('resolve_conflict', body))
                for c in conflicts:
                    if c['conflict_key'] == body['p_key']: c.update(status=body['p_status'], note=body.get('p_note'), resolved_at=iso(0))
                return await route.fulfill(json=True)
            if '/rest/v1/pipeline_runs' in u:
                seen['tables'] += 1; seen['runs_q'].append(u)
                if m != 'GET': seen['writes'].append((m, 'pipeline_runs'))
                if tables == 'missing': return await route.fulfill(status=404, json={'code': 'PGRST205', 'message': 'Could not find the table'})
                if tables != 'ok': return await route.fulfill(json=[])
                return await route.fulfill(json=EXAMPLES if 'examples' in u else RUNS)
            for t, rows in OWNER_TABLES.items():
                if f'/rest/v1/{t}' in u:
                    seen['tables'] += 1
                    if m != 'GET': seen['writes'].append((m, t))
                    if tables == 'missing': return await route.fulfill(status=400, json=MISSING)
                    data = (conflicts if t == 'printing_conflicts' else rows) if tables == 'ok' else []
                    return await route.fulfill(json=data, headers={'Content-Range': f'0-{max(len(data) - 1, 0)}/{len(data)}', 'Access-Control-Expose-Headers': 'Content-Range', 'Access-Control-Allow-Origin': '*'})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        def handle(r):
            u = r.request.url
            if 'localhost' in u: return asyncio.ensure_future(r.continue_())
            if 'supabase.co' in u: return asyncio.ensure_future(sb(r))
            return asyncio.ensure_future(r.abort())
        await ctx.route('**/*', handle)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        async def txt(): return await pg.evaluate('document.body.innerText')
        def check(ok, what):
            print(('  ok   ' if ok else '  FAIL ') + f'{case}: {what}')
            if not ok: fails.append(f'{case}: {what}')
        async def go(path, wait=6000):
            await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait); return await txt()
        async def tap(label, wait=900, exact=True):
            await pg.get_by_text(label, exact=exact).locator('visible=true').first.click(); await pg.wait_for_timeout(wait); return await txt()
        async def fits(): return await pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
        async def shot(name): await pg.screenshot(path=f'{OUT}/owner-{case}-{name}.png', full_page=True)
        async def tid(i): return await pg.get_by_test_id(i).first.inner_text()
        await steps(dict(go=go, tap=tap, txt=txt, check=check, seen=seen, pg=pg, fits=fits, shot=shot, tid=tid))
        check(not errs, 'no page errors' + (': ' + '; '.join(errs)[:300] if errs else ''))
        await b.close()

async def refused(t):
    w = await t['go']('/owner', 4000)
    t['check']('Only the owner can see this page' in w and 'RECORD1' not in w and 'CONFLICTA' not in w, 'refused')
    t['check'](t['seen']['tables'] == 0, 'no owner table or owner function is even asked for')

async def owner(t):
    c = t['check']
    w = await t['go']('/owner', 6000)
    c('Owner dashboard' in w and await t['fits'](), 'page loads and fits the width')
    # overview: last 30 days = records 6 (1 day old) only... RECS 1-5 are 40+ days old, so widen to all time first
    c('Recommendations published' in w and (await t['tid']('ov-published')).split('\n')[1] == '1', 'last 30 days: only the one recommendation published in the period is counted')
    w = await t['tap']('All time'); await t['pg'].wait_for_timeout(2500); w = await t['txt']()
    pub = await t['tid']('ov-published')
    c(pub.split('\n')[1] == '7' and '6 Top Pick · 1 Solid value' in pub, 'all time: 7 published, Top Pick and Solid value counted apart')
    ass = await t['tid']('ov-assessed')
    c(ass.split('\n')[1] == '4' and 'of 7 published' in ass and '1 too few later sales' in ass, 'assessed shown with the number published beside it; too-few-sales kept apart')
    c('60' in (await t['tid']('ov-new')) and 'from 2 runs' in (await t['tid']('ov-new')), 'new listings: 60 from the 2 runs that could say (the third run is not counted as zero)')
    cf = await t['tid']('ov-conflicts')
    c(cf.split('\n')[1] == '2' and '1 still counted in a card page price · 1 already on hold' in cf, 'open conflicts: 2, live and on-hold told apart')
    await t['shot']('overview')
    # Top Pick performance
    w = await t['tap']('Top Pick performance')
    c('Small sample: only 3 assessed' in w, 'small-sample warning beside a rate from 3 results')
    c('33.3%' in w and '1 of 3' in w, 'above cost 33.3% with its denominator (1 of 3)')
    c('Too few later sales to say' in w and 'Pending assessment' in w, 'unresolved kept out of the rates and counted separately')
    c('RECORD1' in w and 'RECORD3' in w, 'best (RECORD1) and worst (RECORD3) named; the failed pick is not dropped')
    w = await t['tap']('7 days')
    c('100%' in w and '1 of 1' in w and 'Small sample: only 1 assessed' in w, '7-day view: below cost 1 of 1, flagged as a small sample')
    w = await t['tap']('24 hours')
    c('24 hours' in w and 'Small sample' not in w, '24-hour view: nothing assessed, no rate shown as if it were a result')
    await t['tap']('30 days'); await t['shot']('picks')
    # deal rejections
    w = await t['tap']('Deal rejections')
    c('2,700' in w and '300' in w and '2,400' in w, 'search results 2,700, repeats 300, looks 2,400: three separate numbers')
    c('New listings (never returned before)' in w and '60' in w and '3,210' in w, 'new listings 60; different listings in the period 3,210 from the database')
    row = await t['tid']('owner-funnel-seller')
    c('30 of 60 new listings' in row and '50%' in row, 'seller stop: 30 of 60 NEW listings = 50% (not of 2,700 results)')
    await t['pg'].get_by_test_id('owner-funnel-seller').get_by_role('button').first.click(); await t['pg'].wait_for_timeout(600); w = await t['txt']()
    c('EXAMPLE Nami OP01-016 alt art' in w and 'seller feedback under 99%' in w, 'a reason expands to an example listing with the exact words that stopped it')
    await t['shot']('funnel')
    # pricing accuracy
    w = await t['tap']('Pricing accuracy')
    c('Largest overvaluation' in w and '+100%' in w and 'RECORD3' in w, 'largest overvaluation: RECORD3 at +100%')
    c('Largest undervaluation' in w and 'RECORD1' in w, 'largest undervaluation: RECORD1')
    c('Valuation engine (market_value.py)' in w and 'v1' in w, 'versions in force listed')
    # printing conflicts
    w = await t['tap']('Printing conflicts')
    c('CONFLICTA' in w and 'CONFLICTB' in w and 'CONFLICTC' not in w, 'open conflicts listed; the settled one is not in the open list')
    c(w.index('CONFLICTA') < w.index('CONFLICTB'), 'the one still counted in a price comes before the one already on hold')
    await t['pg'].get_by_test_id('conflict-comps:don:t:x-a+u:b').click(); await t['pg'].wait_for_timeout(600); w = await t['txt']()
    c('Sale 366683562606' in w and '+4.4%' in w and 'Suggested: DON!! cards share names across sets.' in w, 'expanded: shared sale ids, the size of the effect, a suggested resolution')
    await t['shot']('conflicts')
    await t['tap']('Record what you found'); w = await t['tap']('Save', exact=True)
    c(not [r for r in t['seen']['rpc'] if r[0] == 'resolve_conflict'], 'a resolution without a note is not sent')
    await t['pg'].get_by_label('What you found').fill('both sales are the Nike card'); await t['tap']('Save', 2500)
    sent = [r[1] for r in t['seen']['rpc'] if r[0] == 'resolve_conflict']
    c(sent == [{'p_key': 'comps:don:t:x-a+u:b', 'p_status': 'resolved', 'p_note': 'both sales are the Nike card'}], 'the resolution goes through resolve_conflict() with the note')
    c(not t['seen']['writes'], 'the page never writes to an owner table directly')
    w = await t['txt']()
    c('CONFLICTA' not in w, 'once settled it leaves the open list')
    w = await t['tap']('Settled')
    c('CONFLICTA' in w and 'CONFLICTC' in w, 'and shows under Settled')
    # API usage
    w = await t['tap']('API usage')
    c('eBay API requests' in w and '60' in w and '88.3%' in w and '53 of 60' in w, 'usage added over the runs; the day’s sold searches 53 of 60')
    c('Past 85% of the day’s allowance' in (await t['tid']('owner-budget-warning')), '85% budget warning shown')
    c('Nothing here is an estimate' in w, 'measured figures are labelled as such')
    await t['shot']('usage')
    # history, and "not built yet"
    w = await t['tap']('History')
    c(w.count('Published') >= 1 and len(await t['pg'].locator('[data-testid^="owner-history-"]').all()) >= 2, 'history: one line per month, more than one month')
    w = await t['tap']('Not built yet')
    c('Missing price recovery centre' in w and 'Filter impact simulator' in w, 'unbuilt parts are named, not faked')
    # period filter
    await t['tap']('Overview'); await t['tap']('Custom'); w = await t['txt']()
    c('Dates as YYYY-MM-DD' in w, 'custom range asks for dates before using them')
    await t['pg'].get_by_label('From (YYYY-MM-DD)').fill('2026-12-25'); await t['pg'].get_by_label('To (YYYY-MM-DD)').fill('2026-12-01'); await t['pg'].wait_for_timeout(600)
    c('The first day is after the last day' in await t['txt'](), 'a backwards range is refused')
    before = len(t['seen']['runs_q'])
    old = time.strftime('%Y-%m-%d', time.gmtime(time.time() - 45 * DAY)); new = time.strftime('%Y-%m-%d', time.gmtime(time.time() - 39 * DAY))
    await t['pg'].get_by_label('From (YYYY-MM-DD)').fill(old); await t['pg'].get_by_label('To (YYYY-MM-DD)').fill(new); await t['pg'].wait_for_timeout(3000)
    c((await t['tid']('ov-published')).split('\n')[1] == '5', 'custom range: the 5 recommendations published inside it')
    q = [u for u in t['seen']['runs_q'][before:] if 'examples' not in u]
    c(bool(q) and 'run_at=gte.' in q[-1] and 'run_at=lt.' in q[-1], 'the runs are asked for by date range, not all downloaded')
    await t['tap']('Today'); await t['pg'].wait_for_timeout(2500)
    c((await t['tid']('ov-published')).split('\n')[1] == '0', 'today: nothing published today, shown as 0')
    c(await t['fits'](), 'still fits the width at the end')

async def missing(t):
    w = await t['go']('/owner', 5000)
    t['check']('One step first' in w and '2026-12-20b-owner-intelligence.sql' in w, 'SQL not run: says which file to run')
    t['check']('Recommendations published' not in w, 'and shows no figures')

async def empty(t):
    c = t['check']
    w = await t['go']('/owner', 5000); await t['tap']('All time', 2500)
    c((await t['tid']('ov-published')).split('\n')[1] == '0' and (await t['tid']('ov-new')).split('\n')[1] == '–', 'nothing recorded: 0 published, new listings a dash (not a made-up number)')
    for label, tid in (('Top Pick performance', 'owner-picks-empty'), ('Deal rejections', 'owner-funnel-empty'), ('Pricing accuracy', 'owner-pricing-empty'), ('Printing conflicts', 'owner-conflicts-empty'),
                       ('API usage', 'owner-usage-empty'), ('History', 'owner-history-empty')):
        await t['tap'](label)
        c(await t['pg'].get_by_test_id(tid).count() == 1, f'{label}: says nothing is recorded')
    w = await t['txt']()
    c('%' not in w.replace('70%, 85%, 95%', ''), 'no percentage anywhere on an empty dashboard')
    await t['shot']('empty')

async def main():
    await run('member', refused)
    await run('owner-desktop', owner, owner=True, width=1280)
    await run('owner-phone', owner, owner=True, width=390)
    await run('owner-360', owner, owner=True, width=360)
    await run('owner-sql-not-run', missing, owner=True, tables='missing')
    await run('owner-empty', empty, owner=True, tables='empty')
    print('\nFAILED:\n  ' + '\n  '.join(fails) if fails else '\nall passed')
    sys.exit(1 if fails else 0)
asyncio.run(main())
