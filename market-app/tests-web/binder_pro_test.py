import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
REPO='/home/claude/onepiece-restock/'
UID='11111111-1111-1111-1111-111111111111'
SHOTS='/tmp/binder_shots/'; os.makedirs(SHOTS, exist_ok=True)
def owned_rows():
    base=dict(qty=1, kind='Card', notes='', status='owned', added='2026-11-20', grp='Binder', paid=None, value=None, sold_for=None, num=None, photo=None, updated_at='2026-11-20T00:00:00Z', lang='EN', cond='Raw')
    return [dict(base, id='o1', card='t:527035', name='Nami (SP)', paid=300),
            dict(base, id='o2', card='t:527036', name='Yamato (SP)', paid=150),
            dict(base, id='o3', card='t:527041', name='Kaido (044) (SP)'),
            dict(base, id='o4', card='t:415183', name='Eustass Kid', cond='PSA 10'),
            dict(base, id='o5', card='t:527007', name='Sabo (001) (Alternate Art)')]
def binders():
    b=dict(color='oxblood', grid='3x3', sort='number', show_prices=True, created_at='2026-12-01')
    return [dict(b, id='b1', name='Chase cards', position=0, slots=['o:o1','o:o2','o:o3','o:o4','o:o5'],
                 source={'kind':'pick','pages':{'0':'Leaders'},'tags':{'o:o1':{'tag':'sale','ask':85},'o:o2':{'tag':'trade'}}}),
            dict(b, id='b2', name='OP05 master', position=1, color='navy', slots=[], source={'kind':'set','set':'23213','master':True}),
            dict(b, id='b3', name='Spare', position=2, color='carbon', slots=[], source={'kind':'pick'})]
async def run(case, member, vw, checks):
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await br.new_context(viewport={'width':vw,'height':900 if vw>800 else 844}, accept_downloads=True)
        sess={'access_token':'x','token_type':'bearer','expires_in':999999,'expires_at':4102444800,'refresh_token':'r','user':{'id':UID,'email':'t@x','aud':'authenticated','role':'authenticated'}}
        await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
        settings=[{'key':'pro_live','value':True},{'key':'pro_link','value':'https://buy.stripe.com/m'},{'key':'pro_price','value':'A$4.99 a month'}]
        saved=[]
        async def sb(route):
            u=route.request.url; m=route.request.method
            if '/rest/v1/app_settings' in u: return await route.fulfill(json=settings)
            if '/rest/v1/owned' in u and m=='GET': return await route.fulfill(json=owned_rows())
            if '/rest/v1/binders' in u:
                if m=='GET': return await route.fulfill(json=binders())
                saved.append(route.request.post_data); return await route.fulfill(status=201, json=[])
            if '/rpc/my_plan' in u: return await route.fulfill(json={'live':True,'owner':False,'member':member})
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
        pg.saved=saved
        res=[]
        for name, fn in checks:
            try: ok = await fn(pg); res.append((name, ok))
            except Exception as e: res.append((name, 'EXC '+str(e)[:200]))
        res.append(('no page errors', not errs or errs[:2]))
        await br.close()
        for n,ok in res: print(('PASS' if ok is True else 'FAIL'), case, '·', n, '' if ok is True else ok)
async def goto(pg, path, wait=4500):
    await pg.goto('http://localhost:8765'+path); await pg.wait_for_timeout(wait); return True
async def text(pg): return await pg.evaluate('document.body.innerText')
def has(*ss):
    async def f(pg):
        t=await text(pg); miss=[s for s in ss if s not in t]; return True if not miss else 'missing '+repr(miss)+' in '+t[:500].replace('\n',' | ')
    return f
def lacks(*ss):
    async def f(pg):
        t=await text(pg); bad=[s for s in ss if s in t]; return True if not bad else 'found '+repr(bad)
    return f
def shot(n):
    async def f(pg): await pg.screenshot(path=SHOTS+n+'.png'); return True
    return f
async def tap_label(pg, l): await pg.get_by_label(l, exact=False).first.click(); await pg.wait_for_timeout(1200); return True
async def tap_text(pg, t): await pg.get_by_text(t, exact=True).first.click(); await pg.wait_for_timeout(1200); return True
async def url_has(pg, s): return True if s in pg.url else pg.url
async def main():
    which=os.environ.get('ONLY','')
    if which in ('','pro'):
      await run('pro-phone', True, 390, [
        ('shelf', lambda pg: goto(pg,'/binders')), ('no limit note', lacks('Free accounts keep')), ('shot shelf-phone', shot('shelf-phone')),
        ('binder', lambda pg: goto(pg,'/binder/b1',6000)), ('ribbons + divider + gain', has('SALE A$85', 'TRADE', 'LEADERS', 'paid')), ('shot b1-phone', shot('b1-phone')),
        ('menu', lambda pg: tap_label(pg,'Binder options')), ('menu items', has('Pages and dividers','Picture of this page')),
        ('pages', lambda pg: tap_text(pg,'Pages and dividers')), ('shot pages-sheet', shot('pages-sheet')),
        ('blank page before 1', lambda pg: tap_label(pg,'Blank page before page 1')),
        ('saved with blank page', lambda pg: chk_saved(pg, '"slots":[null,null,null,null,null,null,null,null,null,"o:o1"')),
        ('set binder', lambda pg: goto(pg,'/binder/b2',7000)), ('deal strip', has('under market in the eBay deals feed')), ('shot b2-phone', shot('b2-phone')),
        ('menu2', lambda pg: tap_label(pg,'Binder options')), ('print item', has('Print the missing cards')),
      ])
      await run('pro-wide', True, 1440, [
        ('binder', lambda pg: goto(pg,'/binder/b1',6000)), ('shot b1-wide', shot('b1-wide')),
        ('menu', lambda pg: tap_label(pg,'Binder options')), ('picture', picture),
        ('arrange', lambda pg: goto(pg,'/binder/b1',5000)), ('arr', lambda pg: tap_label(pg,'Arrange')), ('edge pill', edge_drag), 
      ])
    if which in ('','free'):
      await run('free-phone', False, 390, [
        ('shelf', lambda pg: goto(pg,'/binders')), ('limit note', has('Free accounts keep 3 binders')), ('shot shelf-free', shot('shelf-free')),
        ('binder', lambda pg: goto(pg,'/binder/b1',6000)), ('no ribbons, teaser', has('Gain on what you paid')), ('no ribbons', lacks('SALE A$85')), ('divider still shown', has('LEADERS')),
        ('menu', lambda pg: tap_label(pg,'Binder options')), ('pages locked', lambda pg: tap_text(pg,'Pages and dividers')), ('to pro', lambda pg: url_has(pg,'why=binderpages')),
        ('why', has('Page dividers and moving whole pages are part of Pro','Unlimited binders')),
        ('customise', lambda pg: goto(pg,'/binder/b1?edit=1',6000)), ('12 locked', lambda pg: tap_text(pg,'12 (playsets) · Pro')), ('to pro grid', lambda pg: url_has(pg,'why=bindergrid')),
      ])
async def chk_saved(pg, s):
    await pg.wait_for_timeout(800)
    return True if any(x and s in x for x in pg.saved) else 'saved: '+repr([x[:200] for x in pg.saved if x][-2:])
async def picture(pg):
    async with pg.expect_download(timeout=20000) as dl:
        await pg.get_by_text('Picture of these pages', exact=True).first.click()
    d=await dl.value; path=SHOTS+'export.png'; await d.save_as(path)
    return True if os.path.getsize(path)>20000 else 'small file'
async def edge_drag(pg):
    box=await pg.locator('#pk-1').bounding_box(); area=await pg.locator('#binder-area').bounding_box()
    await pg.mouse.move(box['x']+40, box['y']+60); await pg.mouse.down()
    await pg.mouse.move(box['x']+60, box['y']+90, steps=5)
    # over pocket 0 (filled): insert bar, then to the right edge
    b0=await pg.locator('#pk-0').bounding_box(); await pg.mouse.move(b0['x']+30, b0['y']+50, steps=5); await pg.wait_for_timeout(300)
    await pg.screenshot(path=SHOTS+'drag-insert.png')
    await pg.mouse.move(area['x']+area['width']-15, area['y']+area['height']/2, steps=8); await pg.wait_for_timeout(250)
    t=await text(pg); await pg.screenshot(path=SHOTS+'drag-edge.png')
    await pg.mouse.up()
    return True if 'Next page ›' in t else 'no pill'
asyncio.run(main())
