# Cards sliding between binder pockets (src/binderfx.js): the built site in Chrome with a stand-in database.
# RAW = the repo root, SHOTS = where pictures go. Serve web-dist first: python tests-web/spa.py web-dist
import asyncio, json, os, re
from playwright.async_api import async_playwright
RAW=os.environ.get('RAW', os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..')))+'/'
SHOTS=os.environ.get('SHOTS','/tmp/binder_motion/'); os.makedirs(SHOTS, exist_ok=True)
UID='11111111-1111-1111-1111-111111111111'
COL=['#b8433a','#3a6fb8','#3aa06a','#c9a03a','#8a4fb0','#d0703a','#3aa9b8','#b83a7c','#6d7f3a','#4a4f9a','#996644','#558877']
# our own flat pictures, so each card can be told apart
def pic(i):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 63 88"><rect width="63" height="88" fill="#e9e2d0"/><rect x="3" y="3" width="57" height="82" rx="2" fill="{COL[i%12]}"/><text x="31" y="56" font-size="34" text-anchor="middle" fill="#fff" font-family="sans-serif">{i+1}</text></svg>')
def owned():
    b=dict(qty=1,kind='Card',notes='',status='owned',added='2026-11-20',grp='Binder',paid=None,value=5,sold_for=None,num=None,updated_at='2026-11-20T00:00:00Z',lang='EN',cond='Raw',card=None)
    return [dict(b,id=f'o{i+1}',name=f'Card {i+1}',photo=f'p{i}.png') for i in range(12)]
def binders(): return [dict(id='b1',name='Motion',color='oxblood',grid='3x3',sort='number',show_prices=True,created_at='2026-12-01',position=0,source={'kind':'pick'},slots=[f'o:o{i}' for i in range(1,8)]+[None,None]+[f'o:o{i}' for i in range(8,13)])]
fails=0
def ok(name, got, want=True):
    global fails
    good = got==want; fails+=not good
    print('PASS' if good else 'FAIL', name, '' if good else f'got {got!r} want {want!r}', flush=True)
ORDER='()=>Array.from({length:9},(_,i)=>{const e=document.querySelector("#pk-"+i+" [data-bcard]");return e?e.dataset.bcard.slice(3):null})'
# nothing left over: no copies, nothing hidden
CLEAN='()=>!document.querySelector("[data-binderfx] > *") && ![...document.querySelectorAll("#binder-area [data-bcard],#binder-area [data-bfilm],#binder-area [data-bwith]")].some(e=>e.style.visibility)'
async def session(p, name, vw, vh, touch=False, calm=False, video=False):
    br=await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    kw=dict(viewport={'width':vw,'height':vh}, has_touch=touch, is_mobile=touch, reduced_motion='reduce' if calm else 'no-preference')
    if video: kw.update(record_video_dir=SHOTS+name, record_video_size={'width':vw,'height':vh})
    ctx=await br.new_context(**kw)
    sess={'access_token':'x','token_type':'bearer','expires_in':999999,'expires_at':4102444800,'refresh_token':'r','user':{'id':UID,'email':'t@x','aud':'authenticated','role':'authenticated'}}
    await ctx.add_init_script(f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token', {json.dumps(json.dumps(sess))});")
    saved=[]
    async def route(r):
        u=r.request.url; m=r.request.method
        if 'localhost' in u or u.startswith('data:'): return await r.continue_()
        if 'supabase.co' in u:
            if '/object/sign/' in u and m=='POST':
                ps=json.loads(r.request.post_data).get('paths') or []
                return await r.fulfill(json=[{'path':x,'error':None,'signedURL':f'/object/sign/photos/{x}?token=t'} for x in ps])
            if '/object/sign/' in u: return await r.fulfill(body=pic(int(re.search(r'p(\d+)\.png',u).group(1))), content_type='image/svg+xml')
            if '/rest/v1/owned' in u and m=='GET': return await r.fulfill(json=owned())
            if '/rest/v1/binders' in u:
                if m=='GET': return await r.fulfill(json=binders())
                saved.append(json.loads(r.request.post_data)); return await r.fulfill(status=201,json=[])
            if '/rest/v1/app_settings' in u: return await r.fulfill(json=[])
            if '/auth/v1/user' in u: return await r.fulfill(json=sess['user'])
            return await r.fulfill(json=None if '/rpc/' in u else [])
        if 'raw.githubusercontent.com' in u:
            f=RAW+u.split('/master/',1)[1].split('?')[0]
            if os.path.isfile(f): return await r.fulfill(path=f, content_type='application/json')
            return await r.fulfill(status=404, body='')
        await r.abort()
    await ctx.route('**/*', route)
    pg=await ctx.new_page(); pg.errs=[]; pg.on('pageerror', lambda e: pg.errs.append(str(e))); pg.saved=saved; pg.br=br; pg.ctx=ctx
    await pg.goto('http://localhost:8765/binder/b1'); await pg.wait_for_selector('#pk-0 [data-bcard]', timeout=30000); await pg.wait_for_timeout(1500)
    await pg.get_by_label('Arrange', exact=False).first.click(); await pg.wait_for_timeout(400)
    return pg
async def mid(pg,i):
    b=await pg.locator(f'#pk-{i}').bounding_box(); return b['x']+b['width']*.6, b['y']+b['height']*.28     # high on the card: the "Moved" message covers the lower part of a phone's bottom row
async def grab(pg, a, z, release=True):
    x,y=await mid(pg,a); X,Y=await mid(pg,z)
    await pg.mouse.move(x,y); await pg.mouse.down()
    for k in range(1,19):
        t=k/18; await pg.mouse.move(x+(X-x)*t, y+(Y-y)*t); await pg.wait_for_timeout(16)
    if release: await pg.wait_for_timeout(180); await pg.mouse.up()
    return X,Y
async def flow(pg, tag):
    start=['1','2','3','4','5','6','7',None,None]
    ok(tag+' start', await pg.evaluate(ORDER), start)
    await grab(pg,0,7,release=False)
    ok(tag+' held: old pocket empty', await pg.evaluate('getComputedStyle(document.querySelector("#pk-0 [data-bcard]")).opacity'), '0')
    await pg.wait_for_timeout(200); await pg.mouse.up(); await pg.wait_for_timeout(1300)
    ok(tag+' drag to an empty pocket', await pg.evaluate(ORDER), [None,'2','3','4','5','6','7','1',None]); ok(tag+' clean', await pg.evaluate(CLEAN))
    await grab(pg,7,1); await pg.wait_for_timeout(1300)
    ok(tag+' drag onto a card: the rest shift', await pg.evaluate(ORDER), [None,'1','2','3','4','5','6','7',None]); ok(tag+' clean', await pg.evaluate(CLEAN))
    await pg.get_by_text('Undo').last.click(); await pg.wait_for_timeout(1300)
    ok(tag+' undo', await pg.evaluate(ORDER), [None,'2','3','4','5','6','7','1',None]); ok(tag+' clean', await pg.evaluate(CLEAN))
    async def tap(i): x,y=await mid(pg,i); await pg.mouse.click(x,y)
    await pg.wait_for_timeout(300); await tap(2); await pg.wait_for_timeout(350)
    up=await pg.evaluate('new DOMMatrix(getComputedStyle(document.querySelector("#pk-2 [data-bcard]")).transform).m42')
    ok(tag+' picked card stands out of its pocket', up < -8); await pg.screenshot(path=SHOTS+tag+'-picked.png')
    await tap(6); await pg.wait_for_timeout(1500)
    ok(tag+' tap to swap', await pg.evaluate(ORDER), [None,'2','7','4','5','6','3','1',None]); ok(tag+' clean', await pg.evaluate(CLEAN))
    # quick hands: grab the next card while the last is still landing
    await grab(pg,1,0); await pg.wait_for_timeout(60); await grab(pg,2,1); await pg.wait_for_timeout(1300)
    ok(tag+' two quick moves', await pg.evaluate(ORDER), ['2','7',None,'4','5','6','3','1',None]); ok(tag+' clean', await pg.evaluate(CLEAN))
    # dropped off the binder: it goes home
    x,y=await mid(pg,3); await pg.mouse.move(x,y); await pg.mouse.down(); await pg.mouse.move(x+30,y-30,steps=4)
    await pg.mouse.move(pg.viewport_size['width']/2,20,steps=8); await pg.wait_for_timeout(200); await pg.mouse.up(); await pg.wait_for_timeout(1000)
    ok(tag+' dropped outside: back home', await pg.evaluate(ORDER), ['2','7',None,'4','5','6','3','1',None]); ok(tag+' clean', await pg.evaluate(CLEAN))
    await pg.get_by_label('Take 4', exact=False).first.click() if await pg.get_by_label('Take 4', exact=False).count() else await pg.locator('#pk-3 [aria-label^="Take "]').click()
    await pg.wait_for_timeout(1200)
    ok(tag+' taken out', '4' not in await pg.evaluate(ORDER)); ok(tag+' clean', await pg.evaluate(CLEAN))
    ok(tag+' saved each time', len(pg.saved) >= 7); ok(tag+' no page errors', pg.errs, [])
async def main():
    async with async_playwright() as p:
        for tag,vw,vh,kw in [('phone',390,844,{}),('wide',1440,900,{}),('calm',390,844,{'calm':True})]:
            pg=await session(p,tag,vw,vh,video=tag!='calm',**kw)
            if tag=='calm':
                await grab(pg,0,7); await pg.wait_for_timeout(300)
                ok('calm: moved at once', await pg.evaluate(ORDER), [None,'2','3','4','5','6','7','1',None]); ok('calm: clean', await pg.evaluate(CLEAN)); ok('calm: no page errors', pg.errs, [])
            else: await flow(pg,tag)
            await pg.ctx.close(); await pg.br.close()
        # a real finger, over to the next page
        pg=await session(p,'touch',390,844,touch=True); c=await pg.ctx.new_cdp_session(pg)
        async def t(kind,x=0,y=0): await c.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if kind=='touchEnd' else [{'x':x,'y':y}]})
        x,y=await mid(pg,3); await t('touchStart',x,y)
        for k in range(1,16): await t('touchMove',x+(376-x)*k/15,y); await pg.wait_for_timeout(16)
        await pg.wait_for_timeout(950); X,Y=await mid(pg,16)
        for k in range(1,16): await t('touchMove',376+(X-376)*k/15,y+(Y-y)*k/15); await pg.wait_for_timeout(16)
        await pg.wait_for_timeout(200); await pg.screenshot(path=SHOTS+'touch-held.png'); await t('touchEnd'); await pg.wait_for_timeout(1300)
        ok('touch: onto page 2', await pg.evaluate('document.querySelector("#pk-16 [data-bcard]")?.dataset.bcard'), 'o:o4'); ok('touch: clean', await pg.evaluate(CLEAN)); ok('touch: no page errors', pg.errs, [])
        await pg.br.close()
    print('FAILED' if fails else 'ALL OK', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
