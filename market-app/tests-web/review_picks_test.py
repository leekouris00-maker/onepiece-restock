# Review list + suggested pick (14 Dec 2026). Serve web-dist with spa.py first. RAW: folder with the repo's raw files;
# OWNER_FILE / MEMBER_FILE: ebay_value.json variants (owner: a deal + a suggestion waiting; member: a posted suggestion,
# no deal pick).
#   owner: Home tile "2 picks to review" -> /pick: Post sends approved with no seller; Skip sends rejected with no
#          seller; "Skip and ban this seller" only on the deal.
#   Pro member: Home tile "Our suggested pick", /pick shows the suggested card with Open on eBay; no review list.
#   free (Pro on): locked teaser.
import asyncio, json, os, sys
from playwright.async_api import async_playwright
RAW = os.environ.get('RAW', '/tmp/raw/')
FILES = {'owner': os.environ.get('OWNER_FILE', '/tmp/raw_owner.json'), 'member': os.environ.get('MEMBER_FILE', '/tmp/raw_member.json')}
UID = '11111111-1111-1111-1111-111111111111'


async def run(case, owner, member, data, width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': width, 'height': 900})
        sess = {'access_token': 'x', 'token_type': 'bearer', 'expires_in': 999999, 'expires_at': 4102444800, 'refresh_token': 'r',
                'user': {'id': UID, 'email': 't@x', 'aud': 'authenticated', 'role': 'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); localStorage.setItem('pref:toured', '1');")
        rpcs = []

        async def sb(route):
            u = route.request.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key': 'pro_live', 'value': True}])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live': True, 'owner': owner, 'member': member})
            if '/rpc/review_pick' in u:
                rpcs.append(json.loads(route.request.post_data or '{}')); return await route.fulfill(json=True)
            if '/rpc/am_tester' in u: return await route.fulfill(json=True)   # 17 Dec 2026: these tools are testers-only now (src/beta.jsx); the account here is a tester
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')

        async def raw(route):
            name = route.request.url.split('/master/', 1)[1].split('?')[0]
            f = FILES[data] if name == 'ebay_value.json' else RAW + name
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url
                        else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url
                        else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url
                        else r.abort())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        res = []
        await pg.goto('http://localhost:8765/'); await pg.wait_for_timeout(6000)
        home = await pg.evaluate('document.body.innerText')
        await pg.screenshot(path=f'/tmp/review-{case}-home.png')
        await pg.goto('http://localhost:8765/pick'); await pg.wait_for_timeout(5000)
        t = await pg.evaluate('document.body.innerText')
        await pg.screenshot(path=f'/tmp/review-{case}-pick.png', full_page=True)
        if owner:
            res.append(('Home tile: 2 picks to review', '2 picks to review' in home.lower() or home[:300].replace('\n', ' | ')))
            res.append(('pick page lists both with Post / Skip', ('PICKS TO REVIEW · 2' in t and t.count('Post') >= 2 and 'SUGGESTED PICK' in t
                                                                    and t.count('Skip and ban this seller') == 1) or t[:600].replace('\n', ' | ')))
            await pg.get_by_text('Post', exact=True).first.click(); await pg.wait_for_timeout(2000)
            await pg.get_by_text('Skip', exact=True).last.click(); await pg.wait_for_timeout(2000)
            ok = (len(rpcs) == 2 and rpcs[0].get('p_decision') == 'approved' and rpcs[0].get('p_seller') is None
                  and rpcs[1].get('p_decision') == 'rejected' and rpcs[1].get('p_seller') is None and rpcs[1].get('p_id') == 's:t:999')
            res.append(('Post = approved, Skip = rejected, nobody banned', ok or rpcs))
            t2 = await pg.evaluate('document.body.innerText')
            res.append(('shows Posted / Skipped', ('Posted.' in t2 and 'Skipped.' in t2) or t2[:400]))
            await pg.screenshot(path=f'/tmp/review-{case}-after.png', full_page=True)
            # 28 Dec 2026: the file still lists both (the eBay job hasn't run yet), but they must not come back
            await pg.goto('http://localhost:8765/pick'); await pg.wait_for_timeout(5000)
            t3 = await pg.evaluate('document.body.innerText')
            res.append(('reopened: neither pick comes back', ('Skip and ban this seller' not in t3 and 'PICKS TO REVIEW' in t3 and 'PICKS TO REVIEW ·' not in t3) or t3[:500]))
            await pg.goto('http://localhost:8765/'); await pg.wait_for_timeout(5000)
            h2 = await pg.evaluate('document.body.innerText')
            res.append(('Home: no review tile either', 'to review' not in h2.lower() or h2[:400]))
        elif member:
            res.append(('Home tile: Our suggested pick', 'our suggested pick' in home.lower() or home[:300].replace('\n', ' | ')))
            res.append(('pick page shows the suggestion', ('OUR SUGGESTED PICK' in t and 'cheapest clean copy' in t and 'Open on eBay' in t
                                                           and 'PICKS TO REVIEW' not in t and 'Trafalgar Law' in t) or t[:600].replace('\n', ' | ')))
            res.append(('rules explained', ('Down from its high, no longer falling' in t) or 'missing rules'))
        else:
            res.append(('free: locked teaser', ('See our suggested pick with Pro' in t and 'Trafalgar Law' not in t) or t[:600].replace('\n', ' | ')))
        res.append(('no page errors', not errs or errs[:2]))
        await b.close()
        for n, ok in res: print('PASS' if ok is True else 'FAIL', case, '·', n, '' if ok is True else ok)
        return all(ok is True for _, ok in res)


async def main():
    ok = [await run('owner', True, True, 'owner'), await run('owner-computer', True, True, 'owner', 1280),
          await run('member', False, True, 'member'), await run('member-computer', False, True, 'member', 1280),
          await run('free', False, False, 'member')]
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
