import asyncio, json, os, re, sys
sys.path.insert(0,'/tmp'); 
from playwright.async_api import async_playwright
REPO=os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/'; UID='11111111-1111-1111-1111-111111111111'
# 20 Dec 2026 (printing safety): with "Match the picture" a card only goes in when its picture was matched. Here no
# picture can be read (they are blocked), so that mode stops and asks; "Add the regular one" stacks as before.
async def main(how='regular'):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-video-capture=/tmp/cam/cards.y4m'])
        ctx = await b.new_context(viewport={'width':390,'height':844})
        sess={'access_token':'x','token_type':'bearer','expires_in':999999,'expires_at':4102444800,'refresh_token':'r','user':{'id':UID,'email':'t@x','aud':'authenticated','role':'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))}); window.__scanDebug={{reads:[],texts:[]}};")
        writes=[]; owned=[]
        async def sb(route):
            r=route.request; u=r.url
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=[{'key':'pro_live','value':True},{'key':'pro_link','value':'https://buy.stripe.com/m'}])
            if '/rest/v1/owned' in u:
                if r.method=='GET': return await route.fulfill(json=owned)
                body=r.post_data or ''
                writes.append((r.method, u.split('?')[1] if '?' in u else '', body[:400]))
                return await route.fulfill(status=201 if r.method=='POST' else 204, body='')
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live':True,'owner':False,'member':True})
            if '/rpc/my_scans' in u or '/rpc/use_scan' in u: return await route.fulfill(json={'ok':True,'unlimited':True,'limit':30,'used':1,'left':None,'resets':'2027-01-01'})
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path=route.request.url.split('/master/',1)[1].split('?')[0]; f=REPO+path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        def h(r):
            u=r.request.url
            if 'localhost' in u: return asyncio.ensure_future(r.continue_())
            if 'supabase.co' in u: return asyncio.ensure_future(sb(r))
            if 'raw.githubusercontent.com' in u: return asyncio.ensure_future(raw(r))
            return asyncio.ensure_future(r.abort())
        await ctx.route('**/*', h)
        pg = await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        out=[]
        def chk(n, ok): print(('PASS' if ok is True else 'FAIL')+' · '+n+('' if ok is True else ' '+str(ok)[:400]), flush=True); out.append(('PASS' if ok is True else 'FAIL')+' · '+n+('' if ok is True else ' '+str(ok)[:300]))
        await pg.goto('http://localhost:8765/scan'); await pg.wait_for_timeout(3000)
        t=await pg.evaluate('document.body.innerText'); print('BEFORE:', t[:500].replace(chr(10),' | '))
        if 'Skip' in t: await pg.get_by_text('Skip', exact=True).click(); await pg.wait_for_timeout(500)
        await pg.get_by_label('Stack mode: scan many cards in a row').click(timeout=8000); await pg.wait_for_timeout(1000)
        t=await pg.evaluate('document.body.innerText'); chk('picker shows', 'Where should the cards go?' in t or t[:300])
        t=await pg.evaluate('document.body.innerText'); (lambda *a: None)('PICKER:', t[-700:].replace(chr(10),' | '))
        await pg.get_by_placeholder('Scanned').fill('Scanned'); 
        chk('Match the picture is the default, and says an unclear picture asks', 'If the picture is unclear, you choose the printing' in t or t[-500:])
        if how == 'regular': await pg.get_by_text('Add the regular one', exact=True).click(); await pg.wait_for_timeout(300)
        await pg.get_by_text('Start scanning', exact=True).click(); await pg.wait_for_timeout(500)
        t=await pg.evaluate('document.body.innerText'); chk('title', 'Adding to Scanned' in t or t[:300])
        # wait for reads (reader load + two cards)
        for i in range(40):
            await pg.wait_for_timeout(1000)
            t=await pg.evaluate('document.body.innerText')
            if re.search(r'\b2 added', t): break
            if how == 'match' and i >= 22: break
        dbg=await pg.evaluate('JSON.stringify((window.__scanDebug||{}).reads||[]).slice(-600)'); print('READS', dbg); print('TEXT', (await pg.evaluate('document.body.innerText'))[:600].replace(chr(10),' | '))
        if how == 'match':
            chk('match: the card is read, then shown for the member to add (not added by itself)', ('OP10-004' in t and '1 version' in t and not re.search(r'\b[12] added', t)) or t[:400])
            chk('match: nothing was saved', not [w for w in writes if w[0]=='POST'] or writes)
            chk('no page errors', not errs or errs[:2])
            print('\n'.join(out)); await b.close(); return [o for o in out if o.startswith('FAIL')]
        chk('two added', bool(re.search(r'\b2 added', t)) or t[:400])
        posts=[w for w in writes if w[0]=='POST']
        chk('saved rows', len(posts)>=2 or writes)
        cards=[json.loads(w[2]).get('card') if w[2].startswith('{') else json.loads(w[2])[0].get('card') for w in posts]
        chk('cards are OP10-004 and Chopper regular', cards == ['t:617036', 't:617044'] or cards)
        await pg.get_by_label(re.compile('added to Scanned. Finish')).click(); await pg.wait_for_timeout(800)
        t=await pg.evaluate('document.body.innerText'); chk('finish list', ('added to Scanned' in t and 'Change version' in t) or t[:500])
        n_before=len(writes)
        await pg.get_by_text(re.compile('^Undo all')).click(); await pg.wait_for_timeout(1500)
        dels=[w for w in writes[n_before:] if w[0]=='DELETE']
        chk('undo all deletes', len(dels)>=1 or writes[n_before:])
        t=await pg.evaluate('document.body.innerText'); chk('toast', 'Put back' in t or t[-300:])
        chk('no page errors', not errs or errs[:2])
        print('\n'.join(out))
        await b.close(); return [o for o in out if o.startswith('FAIL')]
async def both():
    bad = (await main('regular')) + (await main('match'))
    print('\nFAILED: %d' % len(bad) if bad else '\nALL OK'); sys.exit(1 if bad else 0)
asyncio.run(both())
