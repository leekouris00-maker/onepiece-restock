import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
REPO='/home/claude/or/'
UID='11111111-1111-1111-1111-111111111111'
def owned_rows():
    base=dict(qty=1, kind='Card', notes='', status='owned', added='2026-11-20', grp='Binder', paid=None, value=None, sold_for=None, num=None, photo=None, updated_at='2026-11-20T00:00:00Z')
    return [dict(base, id='o1', card='t:415183', name='Eustass Kid', cond='Raw', lang='EN', value=50),
            dict(base, id='o2', card='t:415183', name='Eustass Kid graded', cond='PSA 10', lang='EN', value=200),
            dict(base, id='o3', card='t:408197', name='Starter deck', kind='Sealed', cond='Sealed', lang='EN', value=400)]
async def run(case, pro_live, member, scans, checks):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        ctx = await b.new_context(viewport={'width':390,'height':844})
        sess={'access_token':'x','token_type':'bearer','expires_in':999999,'expires_at':4102444800,'refresh_token':'r','user':{'id':UID,'email':'t@x','aud':'authenticated','role':'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        settings=[{'key':'pro_live','value':pro_live},{'key':'pro_link','value':'https://buy.stripe.com/m'},{'key':'pro_price','value':'A$7.99 a month'},
                  {'key':'pro_link_year','value':'https://buy.stripe.com/y'},{'key':'pro_price_year','value':'A$59.99 a year'}]
        calls=[]
        async def sb(route):
            u=route.request.url; calls.append(u)
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rest/v1/owned' in u and route.request.method=='GET': return await route.fulfill(json=owned_rows())
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live':pro_live,'owner':False,'member':member})
            if '/rpc/my_scans' in u: return await route.fulfill(json=scans)
            if '/rpc/' in u: return await route.fulfill(json=None)
            if '/auth/v1/user' in u: return await route.fulfill(json=sess['user'])
            if '/rest/v1/' in u: return await route.fulfill(json=[])
            return await route.fulfill(status=404, body='')
        async def raw(route):
            path=route.request.url.split('/master/',1)[1].split('?')[0]
            f=REPO+path
            if os.path.isfile(f): return await route.fulfill(path=f, content_type='application/json')
            return await route.fulfill(status=404, body='')
        await ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (asyncio.ensure_future(sb(r)) and None) if 'supabase.co' in r.request.url else (asyncio.ensure_future(raw(r)) and None) if 'raw.githubusercontent.com' in r.request.url else r.abort())
        pg = await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        res=[]
        for name, fn in checks:
            try: ok = await fn(pg); res.append((name, ok))
            except Exception as e: res.append((name, 'EXC '+str(e)[:150]))
        res.append(('no page errors', not errs or errs[:2]))
        await b.close()
        for n,ok in res: print(('PASS' if ok is True else 'FAIL'), case, '·', n, '' if ok is True else ok)
async def goto(pg, path, wait=2500):
    await pg.goto('http://localhost:8765'+path); await pg.wait_for_timeout(wait); return True
async def text(pg): return await pg.evaluate('document.body.innerText')
def has(*ss):
    async def f(pg):
        t=await text(pg); miss=[s for s in ss if s not in t]; return True if not miss else 'missing '+repr(miss)+' in '+t[:300].replace('\n',' | ')
    return f
def lacks(*ss):
    async def f(pg):
        t=await text(pg); bad=[s for s in ss if s in t]; return True if not bad else 'found '+repr(bad)
    return f
async def main():
    FREE0={'unlimited':False,'limit':30,'used':30,'left':0,'resets':'2027-01-01'}
    FREE12={'unlimited':False,'limit':30,'used':18,'left':12,'resets':'2027-01-01'}
    UNL={'unlimited':True,'limit':30,'used':3,'left':None,'resets':'2027-01-01'}
    async def scan(pg): await goto(pg,'/scan',4000); return True
    async def tap(pg, label):
        await pg.get_by_label(label, exact=False).first.click(); await pg.wait_for_timeout(1500); return True
    async def tap_text(pg, t):
        await pg.get_by_text(t, exact=True).first.click(); await pg.wait_for_timeout(1500); return True
    async def tap_re(pg, rx):
        await pg.get_by_role('button', name=re.compile(rx)).first.click(); await pg.wait_for_timeout(1500); return True
    async def url_has(pg, s): return True if s in pg.url else pg.url
    # free, none left
    if os.environ.get('ONLY') != 'coll':
      await run('free-out', True, False, FREE0, [
        ('open scanner', scan), ('status says none left', has('No free scans left this month', '0 of 30 free scans left')),
        ('stack locked', lambda pg: tap(pg, 'Stack mode, a Pro feature')), ('went to Pro', lambda pg: url_has(pg, '/pro')),
        ('Pro page why + plans', has('Stack, scanning a pile of cards in a row, is part of Pro', 'Yearly · A$59.99 a year · save 37%', 'Monthly · A$7.99 a month', 'Unlimited scanning', 'Free accounts get 30 scans a month')),
    ])
    await run('free-12', True, False, FREE12, [('open scanner', scan), ('pill', has('12 of 30 free scans left')), ('not out', lacks('No free scans left'))])
    await run('free-collection', True, False, FREE12, [
        ('collection', lambda pg: goto(pg,'/portfolio',4000)), ('3 items', has('Eustass Kid graded', 'Starter deck')),
        ('filters locked', lambda pg: tap(pg, 'Filters, a Pro feature')), ('to Pro', lambda pg: url_has(pg, 'why=filters')), ('why', has('Advanced filters are part of Pro')),
        ('card page', lambda pg: goto(pg,'/card/t:415183',5000)), ('chips', has('1M','3M','6M')),
        ('6M locked', lambda pg: tap_re(pg, r'^6M')), ('to Pro history', lambda pg: url_has(pg, 'why=history')),
        ('collection again', lambda pg: goto(pg,'/portfolio',4000)), ('more', lambda pg: tap(pg, 'More')), ('export sub', has('Pro · opens in Excel')),
        ('export', lambda pg: tap_text(pg, 'Export as CSV')), ('to Pro export', lambda pg: url_has(pg, 'why=export')), ('why export', has('Exporting your collection is part of Pro')),
    ])
    await run('pro-member', True, True, UNL, [
        ('open scanner', scan), ('no pill', lacks('free scans left', 'No free scans')),
        ('collection', lambda pg: goto(pg,'/portfolio',4000)), ('open filters', lambda pg: tap(pg, 'Filters')), ('graded', lambda pg: tap_text(pg, 'Graded')),
        ('close', lambda pg: tap_text(pg, 'Show 1 entry')), ('only graded', has('Eustass Kid graded', 'Filters · 1')), ('others hidden', lacks('Starter deck')),
        ('card page', lambda pg: goto(pg,'/card/t:415183',5000)), ('6M open', lambda pg: tap_text(pg, '6M')), ('stays', lambda pg: url_has(pg, '/card/')),
        ('pro page', lambda pg: goto(pg,'/pro',3000)), ('member', has('You have Pro')),
    ])
    await run('pro-off', False, False, UNL, [('open scanner', scan), ('no pill', lacks('free scans left','No free scans')),
        ('collection', lambda pg: goto(pg,'/portfolio',4000)), ('filters open', lambda pg: tap(pg, 'Filters')), ('sheet', has('Against what you paid')),
        ('pro page', lambda pg: goto(pg,'/pro',3000)), ('coming soon', has('Pro is coming soon'))])

if __name__ == '__main__':
    asyncio.run(main())
