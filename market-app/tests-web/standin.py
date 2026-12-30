# A stand-in signed-in account (30 Dec 2026): 14 real cards, real prices, real pictures from img.onemate.au, no real database.
import asyncio, datetime, hashlib, json, os, random, subprocess, sys, urllib.request
from playwright.async_api import async_playwright
RAW=os.environ.get('RAW','/home/claude/or/')
UID='11111111-1111-1111-1111-111111111111'
CAT=json.load(open(RAW+'market_catalog.json'))
ago=lambda h:(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(hours=h)).isoformat()
day=lambda n:(datetime.date.today()-datetime.timedelta(days=n)).isoformat()
random.seed(4)
cards=[c for c in CAT['cards'] if c[5]=='card' and c[2] and c[6]]
CACHE='/tmp/standin-pictures/'; os.makedirs(CACHE,exist_ok=True)
def price(c): return c[6] or 0
def img(u):
    f=CACHE+hashlib.md5(u.encode()).hexdigest()
    if os.path.exists(f): return f if os.path.getsize(f) else None
    subprocess.run(['curl','-sfL','-m','20','-A','Mozilla/5.0','-o',f,u])
    if not os.path.exists(f): open(f,'w').close()
    return f if os.path.getsize(f) else None
def owned():
    imgs=json.load(open(RAW+'card_images.json')) if os.path.exists(RAW+'card_images.json') else {}
    pool=sorted([c for c in cards if price(c)>4],key=price,reverse=True)
    pick=[pool[i] for i in (6,14,25,40,60,85,110,150,190,240,300,380,460,540)]
    out=[]
    for i,c in enumerate(pick):
        out.append(dict(id=f'o{i}',card='t:'+str(c[0]),name=c[3],qty=2 if i%5==3 else 1,kind='Card',notes='',status='owned',added=day(40-i),grp=['Binder','For trade','Deck'][i%3],paid=round(price(c)*1.35,2) if i%2==0 else None,value=None,sold_for=None,num=None,photo=None,updated_at=ago(50),cond='PSA 10' if i==2 else 'Raw',lang='EN'))
    return out
OWN=None
async def ctx(p,width=390,height=844,signed=True,member=False,scale=2,touch=None,owner=False,extra='',items=True):
    global OWN
    OWN=OWN or owned()
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    touch=width<700 if touch is None else touch
    cx=await b.new_context(viewport={'width':width,'height':height},device_scale_factor=scale,has_touch=touch,is_mobile=touch,service_workers='block',timezone_id='Australia/Melbourne',locale='en-AU')
    sess={'access_token':'x','token_type':'bearer','expires_in':999999,'expires_at':4102444800,'refresh_token':'r','user':{'id':UID,'email':'sam@example.com','aud':'authenticated','role':'authenticated','created_at':'2026-11-20T00:00:00Z'}}
    init="localStorage.setItem('pref:toured','1');"+extra
    if signed: init+=f"localStorage.setItem('sb-drcrswtieglukyfgotgj-auth-token',{json.dumps(json.dumps(sess))});"
    await cx.add_init_script(init)
    o=OWN if items else []
    settings=[{'key':'pro_live','value':True},{'key':'pro_link','value':'https://buy.stripe.com/m'},{'key':'pro_price','value':'A$4.99 a month'},{'key':'pro_link_year','value':'https://buy.stripe.com/y'},{'key':'pro_price_year','value':'A$39.99 a year'}]
    async def sb(r):
        u=r.request.url; m=r.request.method
        if m=='OPTIONS': return await r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'},body='ok')
        if '/app_settings' in u: return await r.fulfill(json=settings)
        if '/rest/v1/owned' in u and m=='GET': return await r.fulfill(json=o)
        if '/rpc/my_plan' in u: return await r.fulfill(json={'live':True,'owner':owner,'member':member,'source':'stripe' if member else None})
        if '/rpc/my_scans' in u: return await r.fulfill(json={'unlimited':member,'limit':30,'used':18,'left':None if member else 12,'resets':'2027-01-01'})
        if '/rpc/am_tester' in u: return await r.fulfill(json=False)
        if '/rpc/am_owner' in u: return await r.fulfill(json={'owner':owner,'claimable':False})
        if '/rest/v1/watchlist' in u and m=='GET': return await r.fulfill(json=[{'user_id':UID,'card':x['card'],'below':None,'above':None,'created_at':ago(100)} for x in o[3:7]])
        if '/rest/v1/binders' in u and m=='GET': return await r.fulfill(json=[])
        if '/rpc/' in u: return await r.fulfill(json=None)
        if '/auth/v1/user' in u: return await r.fulfill(json=sess['user'])
        if '/rest/v1/' in u: return await r.fulfill(json=[])
        return await r.fulfill(status=404,body='')
    async def route(r):
        u=r.request.url
        if 'localhost' in u: return await r.continue_()
        if 'supabase.co' in u: return await sb(r)
        if 'raw.githubusercontent.com' in u:
            f=RAW+u.split('/master/',1)[1].split('?')[0]
            return await r.fulfill(path=f,content_type='application/json') if os.path.isfile(f) else await r.fulfill(status=404,body='')
        if 'img.onemate.au' in u and '/data/' not in u:
            f=await asyncio.get_event_loop().run_in_executor(None,img,u)
            if f: return await r.fulfill(path=f,content_type='image/webp',headers={'Access-Control-Allow-Origin':'*'})
        return await r.fulfill(status=404,body='')
    await cx.route('**/*',route)
    pg=await cx.new_page(); pg.errs=[]; pg.on('pageerror',lambda e:pg.errs.append(str(e)))
    return b,pg
PORT=os.environ.get('PORT','8765')
async def go(pg,path,wait=3500):
    await pg.goto(f'http://localhost:{PORT}'+path); await pg.wait_for_timeout(wait)
