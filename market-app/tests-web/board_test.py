# The deals board (15 Dec 2026): one ranked list of up to 10 eBay listings in place of the single top pick.
# Pro sees every row (rank, kind tag, the first open to its checks); a free account sees rows 1-7 locked (how good, not
# which card) and rows 8-10 in full, and can't find the locked ones in Market > eBay deals; with a top pick the board
# sits under its card and starts at number 2; a file from before the board shows the pick and solid value rows.
# Serve web-dist with spa.py first. RAW: folder with ebay_value.json (10 rows, no pick), ebay_value_short.json (3 rows),
# ebay_value_pick.json (a pick + 9), ebay_value_empty.json (none) and ebay_value_old.json (no "board", 2 solid).
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
# 20 Dec 2026: the fixtures are made by `python tests-web/board_fixtures.py /tmp/raw/` (they used to be hand-made files
# in /tmp that no longer exist). And since 17 Dec the board is TESTERS ONLY (src/toppick.jsx: `locked = false`, a
# non-tester sees no board at all), so the rows-1-7-locked checks for a free account had been failing ever since.
# LOCK_LIVE = False checks what the app does today (a tester who isn't a Pro member sees every row and no upgrade
# button; an account that isn't a tester sees nothing); set it True again when the free lock comes back.
LOCK_LIVE = False
RAW = os.environ.get('RAW', '/tmp/raw/')
UID = '11111111-1111-1111-1111-111111111111'

async def run(case, member, feed='ebay_value.json', owner=False, width=390, path='/pick', tester=True):
    board = json.load(open(RAW + feed)).get('board') or []
    for q in board: q['title'] = ' '.join(q['title'].split())
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 1000})
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        rpcs = []
        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': member})
            if '/rpc/review_pick' in u:
                rpcs.append(json.loads(route.request.post_data or '{}'))
                return await route.fulfill(json=None)
            if '/rpc/am_tester' in u: return await route.fulfill(json=tester)   # 17 Dec 2026: these tools are testers-only now (src/beta.jsx); the account here is a tester
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            name = route.request.url.split('/master/', 1)[1].split('?')[0]
            f = RAW + (feed if name == 'ebay_value.json' else name)
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        # asyncio only keeps a weak reference to a task: without `keep`, a stubbed answer could be thrown away half way
        # and that request never finished (the page then sat on its loading card, or never learned the plan)
        keep = set()
        def later(coro):
            task = asyncio.ensure_future(coro); keep.add(task); task.add_done_callback(keep.discard)
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url
                        else later(sb(r)) if 'supabase.co' in r.request.url
                        else later(raw(r)) if 'raw.githubusercontent.com' in r.request.url
                        else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765' + path)
        # wait for what the case is about (the feed and the plan have both loaded), not a fixed time
        mark = ('No deals on the board' if feed == 'ebay_value_empty.json' and path == '/pick' else 'Newest' if case == 'empty-deals-tab' else 'Home' if case == 'empty-home' else 'with Pro ·' if LOCK_LIVE and not member and not owner and not case.startswith('deals')
                else 'Deals' if not tester else 'Deals board')
        try: await pg.get_by_text(mark, exact=False).first.wait_for(timeout=30000)
        except Exception: pass
        await pg.wait_for_timeout(2500)
        if case.startswith('empty') or not tester: await pg.wait_for_timeout(6000)      # nothing to wait for: these check that a card is absent
        if case.startswith('deals') and tester:          # a 500-row list: wait for the board and the plan, not a fixed time
            await pg.get_by_text('See all 10 on the board').wait_for(timeout=30000); await pg.wait_for_timeout(1500)
        t = await pg.evaluate('document.body.innerText')
        res = []
        def has(label, want, text=None): res.append((label, (want in (text or t)) or (text or t)[:700].replace('\n', ' | ')))
        def hasnt(label, want): res.append((label, want not in t or t[:700].replace('\n', ' | ')))
        if not tester:
            hasnt('not a tester: no board', 'DEALS BOARD'); hasnt('not a tester: no rows', board[0]['title'][:40]); hasnt('not a tester: no eBay button', 'Open on eBay')
        elif case.startswith('deals'):
            has('short board on top', 'DEALS BOARD · 10 WORTH A LOOK'); has('link to the rest', 'See all 10 on the board')
            if not member and LOCK_LIVE: await pg.get_by_text('Join Pro to see the card').first.wait_for(timeout=30000)      # the plan has loaded
            await pg.get_by_text(re.compile(r'^Japanese \d+$')).first.click(); await pg.wait_for_timeout(2500)
            for _ in range(60):          # 30 Dec 2026: the list opens on 10 rows, then 20 more a tap
                m_ = pg.get_by_role('button', name='Show more (')
                if not await m_.count(): break
                await m_.first.click(); await pg.wait_for_timeout(120)
            t = await pg.evaluate('document.body.innerText')
            lst = t.split('See all 10 on the board', 1)[-1]
            for i, q in enumerate(board):
                if q['lang'] != 'ja': continue
                shown = q['title'][:40] in lst
                # (the LIST still keeps the board's first rows from a free account, testers included: src/market parts)
                res.append((f'{"Pro" if member else "free"} deals list: row {i + 1} {"there" if member or i >= 7 else "hidden"}', shown == (member or i >= 7)))
        elif case == 'home':
            has('Home tile names the board', 'DEALS BOARD · CHECKED')
        elif feed == 'ebay_value_empty.json':
            hasnt('no board card', 'DEALS BOARD'); hasnt('no top pick heading', 'OUR TOP PICK')
            if path == '/pick': has('the Deals page says so plainly', 'No deals on the board right now'); has('and that the scanner is running', 'Scanner')
            else: hasnt('no empty card anywhere else', 'No deals on the board'); hasnt('nor the old one', 'Nothing good enough')
        elif feed == 'ebay_value_old.json':
            has('an older file still shows a board', 'DEALS BOARD · 2 WORTH A LOOK'); has('rows are solid value', 'Solid value'); has('first row', board_old[0]['title'][:40])
        elif not member and not owner and not LOCK_LIVE:
            n = len(board)
            has('heading', f'DEALS BOARD · {n} WORTH A LOOK'); hasnt('no upgrade button while it is testers only', 'with Pro ·')
            for i, q in enumerate(board): has(f'tester, not a member: row {i + 1} open', q['title'][:40])
            has('first row is open: eBay button', f'Open on eBay · A${board[0]["total"]:,.2f}'); has('beta tag', 'BETA')
        elif not member and not owner:
            n = len(board); closed = min(n, 7)
            has('heading', f'DEALS BOARD · {n} WORTH A LOOK')
            has('one button for the locked rows', f'See the top {closed} deals with Pro · up to {round(max(q["pct"] for q in board[:closed]))}% under')
            for i, q in enumerate(board): res.append((f'free: row {i + 1} {"locked" if i < 7 else "open"}', (q['title'][:40] in t) == (i >= 7)))
            has('a locked row says how good', f'{round(board[0]["pct"])}% under'); hasnt('free rows have no eBay button', 'Open on eBay')
        else:
            n = len(board)
            has('heading', f'DEALS BOARD · {n} WORTH A LOOK'); has('page title', 'Deals'); hasnt('no upgrade button for Pro', 'with Pro ·')
            for i, q in enumerate(board): has(f'row {i + 1}', q['title'][:40])
            has('kind tags', 'Checked'); has('fair tag', 'Fair price'); has('rules explain it', 'One ranked list')
            if feed == 'ebay_value_pick.json':
                has('top pick card above', 'OUR TOP PICK · BEST RIGHT NOW'); has('solid tag', 'Solid value')
                res.append(('the pick is not repeated in the list', t.count(board[0]['title'][:40]) == 1 or t.count(board[0]['title'][:40])))
            else:
                has('first row is open: eBay button', f'Open on eBay · A${board[0]["total"]:,.2f}'); has('saving shown', 'save A$')
                res.append(('second row is closed', f'Open on eBay · A${board[1]["total"]:,.2f}' not in t))
            if owner:
                await pg.get_by_text('Remove and ban seller').first.click(); await pg.wait_for_timeout(800)
                t3 = await pg.evaluate('document.body.innerText')
                res.append(('owner remove calls review_pick', bool(rpcs) and rpcs[0].get('p_decision') == 'rejected' and rpcs[0].get('p_id') == board[0]['id'] or rpcs))
                has('row says removed', 'Removed, and that seller is out.', t3)
            else:
                hasnt('members get no remove link', 'Remove')
        res.append(('no page errors', not errs or errs[:2]))
        await pg.screenshot(path=f'/tmp/board-{case}.png', full_page=False)
        await b.close()
        for n_, ok in res: print('PASS' if ok is True else 'FAIL', case, '·', n_, '' if ok is True else ok)
        return all(ok is True for _, ok in res)

board_old = json.load(open(RAW + 'ebay_value_old.json'))['solid']

async def main():
    ok = [await run("pro-phone", True), await run('pro-computer', True, width=1280), await run('free', False),
          await run('free-short', False, feed='ebay_value_short.json'), await run('owner', True, owner=True),
          await run('pro-with-pick', True, feed='ebay_value_pick.json'), await run('pro-empty', True, feed='ebay_value_empty.json'),
          await run('empty-deals-tab', True, feed='ebay_value_empty.json', path='/market?tab=restocks&part=deals'), await run('empty-home', True, feed='ebay_value_empty.json', path='/'),
          await run('pro-old-file', True, feed='ebay_value_old.json'), await run('home', True, path='/'),
          await run('deals-free', False, path='/market?tab=restocks&part=deals'), await run('deals-pro', True, path='/market?tab=restocks&part=deals'),
          await run('not-a-tester', False, tester=False), await run('not-a-tester-member', True, tester=False)]
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
