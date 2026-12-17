# Browser check (17 Dec 2026): Owner stats › Trade reports (supabase/2026-12-17b-trade-reports.sql).
#   open reports first with the time left, the note and what was written; Mark dealt with; Stop them trading;
#   Let them trade again; before the SQL it says which file to run; a member never sees Owner stats.
# Usage: python tests-web/spa.py web-dist &  then  python tests-web/trade_reports_test.py OUTDIR
import asyncio, datetime, json, os, sys
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
fails = []
def check(ok, what):
    print('  ok  ' if ok else '  FAIL', what)
    if not ok: fails.append(what)
ago = lambda h: (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=h)).isoformat()

async def run(case, owner=True, sql=True, width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 2600}, device_scale_factor=1)
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 'lee@x', 'aud': 'authenticated', 'role': 'authenticated', 'created_at': '2026-11-20T00:00:00Z'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        reports = [
            {'id': 'r-old', 'reason': 'Scam or fake cards', 'note': 'asked for money first', 'said': {'name': 'Rude Roger', 'place': 'Clayton', 'from_them': True, 'message': 'pay me first mate', 'reply': None},
             'at': ago(20), 'done': False, 'done_at': None, 'name': 'Rude Roger', 'place': 'Clayton', 'reported': 'roger@x', 'reporter': 'sam@x', 'banned': False, 'others': 2},
            {'id': 'r-new', 'reason': 'Rude or abusive', 'note': None, 'said': {'name': 'Bo'}, 'at': ago(1), 'done': False, 'done_at': None, 'name': 'Bo', 'place': None, 'reported': 'bo@x', 'reporter': None, 'banned': False, 'others': 0},
            {'id': 'r-done', 'reason': 'Something else', 'note': 'old one', 'said': {'name': 'Past Pat'}, 'at': ago(90), 'done': True, 'done_at': ago(80), 'name': 'Past Pat', 'place': None, 'reported': 'pat@x', 'reporter': 'sam@x', 'banned': False, 'others': 0}]
        calls = []
        missing = {'code': 'PGRST202', 'message': 'Could not find the function public.owner_reports in the schema cache'}
        async def sb(route):
            u = route.request.url
            body = json.loads(route.request.post_data or '{}') if route.request.method == 'POST' and route.request.post_data else {}
            if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='ok')
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': True, 'source': None})
            if '/rpc/am_tester' in u: return await route.fulfill(json=owner)
            if '/rpc/am_owner' in u: return await route.fulfill(json={'owner': owner, 'claimable': False})
            if '/rpc/owner_stats' in u:
                return await route.fulfill(json={'users': 12, 'new7': 3, 'active_today': 2, 'active7': 6, 'active30': 9, 'today': '2026-12-17', 'points': {'outstanding': 1500, 'holders': 4, 'issued': 3000, 'spent': 1500},
                                                 'retention': {k: [1, 2] for k in ('d1', 'd7', 'd30', 'd7_rewards', 'd7_no_rewards')}, 'checkins14': [{'day': f'2026-12-{d:02d}', 'n': d % 3} for d in range(4, 18)],
                                                 'milestones': {}, 'swaps': [], 'features': []})
            if '/rpc/owner_testers' in u: return await route.fulfill(json=[])
            if '/rpc/owner_reports' in u: calls.append(('list', None)); return await route.fulfill(json=reports) if sql else await route.fulfill(status=404, json=missing)
            if '/rpc/owner_report_done' in u:
                calls.append(('done', body)); r = next(x for x in reports if x['id'] == body['p_id'])
                r['done'] = True; r['done_at'] = ago(0); r['banned'] = r['banned'] or bool(body.get('p_ban'))
                reports.sort(key=lambda x: (x['done'], x['at']))
                return await route.fulfill(json={'ok': True, 'banned': r['banned']})
            if '/rpc/owner_report_unban' in u:
                calls.append(('unban', body)); next(x for x in reports if x['id'] == body['p_id'])['banned'] = False
                return await route.fulfill(json={'ok': True, 'banned': False})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def other(r):
            u = r.request.url
            if 'localhost' in u: return await r.continue_()
            if 'supabase.co' in u: return await sb(r)
            return await r.fulfill(status=404, body='')
        await ctx.route('**/*', other)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        txt = lambda: pg.evaluate('document.body.innerText')
        print(case)
        await pg.goto('http://localhost:8765/stats'); await pg.wait_for_timeout(5000)
        t = await txt(); await pg.screenshot(path=f'{OUT}/reports-{case}.png', full_page=True)
        if not owner:
            check('Trade reports' not in t and 'roger@x' not in t, 'a member sees no reports')
        elif not sql:
            check('Trade reports' in t and '2026-12-17b-trade-reports.sql' in t and 'Rude Roger' not in t, 'before the SQL it says which file to run')
        else:
            check('Trade reports (2 to answer)' in t, 'title counts the open ones')
            check(t.index('Rude Roger: Scam or fake cards') < t.index('Bo: Rude or abusive'), 'oldest open report first')
            check('4 h left' in t and '23 h left' in t, 'time left out of 24 hours')
            check('“asked for money first”' in t and 'They wrote: “pay me first mate”' in t, 'the note and what they wrote')
            check('roger@x · Clayton · reported by sam@x' in t and 'bo@x · reported by a deleted account' in t, 'who and by whom')
            check('2 other reports about this person' in t, 'other reports counted')
            check('Past Pat' not in t and 'Show dealt with (1)' in t, 'dealt-with ones folded away')
            await pg.get_by_test_id('report-r-new').get_by_text('Mark dealt with', exact=True).click(); await pg.wait_for_timeout(1500)
            t = await txt()
            check(('done', {'p_id': 'r-new', 'p_ban': False}) in calls and 'Trade reports (1 to answer)' in t and 'Show dealt with (2)' in t, 'Mark dealt with: sent without a ban, list updates')
            await pg.get_by_test_id('report-r-old').get_by_text('Stop them trading', exact=True).click(); await pg.wait_for_timeout(1500)
            t = await txt()
            check(('done', {'p_id': 'r-old', 'p_ban': True}) in calls and 'No open reports.' in t and 'Rude Roger can no longer trade' in t, 'Stop them trading: sent with a ban, nothing left open')
            await pg.get_by_text('Show dealt with (3)', exact=True).click(); await pg.wait_for_timeout(600)
            t = await txt(); await pg.screenshot(path=f'{OUT}/reports-{case}-done.png', full_page=True)
            check('Stopped from trading' in t and 'Let them trade again' in t and 'Past Pat: Something else' in t, 'dealt-with list shows who is stopped')
            row = pg.get_by_test_id('report-r-old')
            check(await row.get_by_text('Mark dealt with', exact=True).count() == 0 and await row.get_by_text('Stop them trading', exact=True).count() == 0, 'no repeat buttons on a stopped person')
            check(await pg.get_by_test_id('report-r-new').get_by_text('Stop them trading', exact=True).count() == 1, 'a dealt-with person can still be stopped later')
            await row.get_by_text('Let them trade again', exact=True).click(); await pg.wait_for_timeout(1500)
            check(('unban', {'p_id': 'r-old'}) in calls and 'Rude Roger can trade again' in await txt(), 'Let them trade again')
            wide = await pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
            check(not wide, 'nothing wider than the screen')
        check(not errs, f'no page errors {errs[:1]}')
        await b.close()

async def main():
    await run('owner-phone'); await run('owner-computer', width=1300); await run('owner-before-sql', sql=False); await run('member', owner=False)
    print('ALL OK' if not fails else f'{len(fails)} FAILED: {fails}')
    sys.exit(1 if fails else 0)
asyncio.run(main())
