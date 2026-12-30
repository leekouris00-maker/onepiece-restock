# The iPhone app's picture check (30 Dec 2026): the exact web-view file the app ships (src/MatchDom.jsx) in Chrome, with
# the app's side of the bridge played by this script, on simulated phone photos of real card pictures. The pictures are
# downloaded from img.onemate.au to /tmp and never go in the repository.
#   npx expo export --platform ios --no-bytecode --output-dir /tmp/iosx
#   python3 tests-web/app_picture_test.py 70 40 [cpu slowdown, e.g. 5]      (numbers to try: English, Japanese)
# First run, 70 40: 220 photos, exact version 200, a right shortlist 19, wrong 1; 20 misread numbers all put right.
# These photos are easier than the 17 Dec bench's: don't compare the two. Not a phone.
import asyncio, base64, json, os, random, sys, time, urllib.request, glob
import cv2, numpy as np
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from playwright.async_api import async_playwright
R=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))+'/'; P='/tmp/bench/pics/'; os.makedirs(P,exist_ok=True); rnd=random.Random(3012)
miss=set(json.load(open(R+'card_images.json'))['miss'])
en=defaultdict(list); jp=defaultdict(list)
for c in json.load(open(R+'market_catalog.json'))['cards']:
    if c[5]=='card' and c[2] and 'en/'+c[0] not in miss: en[c[2]].append('t:'+c[0])
for c in json.load(open(R+'jp_catalog.json'))['cards']:
    if 'jp/'+c[0] not in miss: jp[c[2]].append('j:'+c[0])
def pick(d,n): return rnd.sample(sorted(k for k,v in d.items() if 2<=len(v)<=24),n)
NE,NJ=int(sys.argv[1]),int(sys.argv[2])
nums=[('en',n,en[n]) for n in pick(en,NE)]+[('jp',n,jp[n]) for n in pick(jp,NJ)]
def path(k): return P+k.replace(':','_')+'.webp'
def get(k):
    f=path(k)
    if not os.path.exists(f):
        u='https://img.onemate.au/%s/%s-l.webp'%('en' if k[0]=='t' else 'jp',k[2:])
        try: open(f,'wb').write(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'onemate-bench'}),timeout=25).read())
        except Exception as e: print('no picture',k,e); return False
    return True
with ThreadPoolExecutor(8) as ex: list(ex.map(get,{k for _,_,v in nums for k in v}))
npr=np.random.RandomState(7)
def photo(k):
    im=cv2.imread(path(k)); 
    if im is None: return None
    h,w=im.shape[:2]; W=900; H=int(W*h/w); im=cv2.resize(im,(W,H),interpolation=cv2.INTER_CUBIC)
    m=int(W*.07); cw,ch=W+2*m,H+2*m
    bg=np.full((ch,cw,3),npr.randint(30,200,3),np.float32)+npr.normal(0,9,(ch,cw,1))
    j=lambda: npr.uniform(-.028,.028)*W
    src=np.float32([[0,0],[W,0],[W,H],[0,H]]); dst=np.float32([[m+j(),m+j()],[m+W+j(),m+j()],[m+W+j(),m+H+j()],[m+j(),m+H+j()]])
    M=cv2.getPerspectiveTransform(src,dst); a=cv2.warpPerspective(im.astype(np.float32),M,(cw,ch)); mk=cv2.warpPerspective(np.ones((H,W),np.float32),M,(cw,ch))[...,None]
    o=a*mk+bg*(1-mk)
    o=o*npr.uniform(.72,1.12)*npr.uniform(.93,1.07,3)+npr.uniform(-8,12)
    gx,gy,gr=npr.uniform(0,cw),npr.uniform(0,ch),npr.uniform(.12,.3)*cw; yy,xx=np.mgrid[0:ch,0:cw]
    o+=(np.exp(-((xx-gx)**2+(yy-gy)**2)/(2*gr**2))*npr.uniform(0,95))[...,None]
    o=cv2.GaussianBlur(o,(0,0),npr.uniform(.5,1.7))+npr.normal(0,npr.uniform(2,7),(ch,cw,3))
    s=min(1,1100/max(cw,ch)); o=cv2.resize(np.clip(o,0,255).astype(np.uint8),None,fx=s,fy=s,interpolation=cv2.INTER_AREA)
    return 'data:image/jpeg;base64,'+base64.b64encode(cv2.imencode('.jpg',o,[1,90])[1]).decode()
jobs=[]
for lang,n,v in nums:
    v=[k for k in v if os.path.exists(path(k))]
    for k in rnd.sample(v,min(2,len(v))): jobs.append(dict(lang=lang,n=n,k=k,cards=v,others=[],kind='version'))
D={'en':en,'jp':jp}
for x in rnd.sample(jobs,min(20,len(jobs))):            # number misread one off: the right number is among the mix-ups
    a=[y for y in nums if y[0]==x['lang'] and y[1]!=x['n']]; w=rnd.choice(a)
    jobs.append(dict(x,kind='misread',n=w[1],cards=[k for k in w[2] if os.path.exists(path(k))],others=[[x['n'],x['cards']]],right=x['n']))
html=[f for f in glob.glob('/tmp/iosx/www.bundle/*.html') if 'PosterDom' not in open(f.rsplit('/',1)[0]+'/'+open(f).read().split('src="./')[1].split('"')[0]).read()]
html=[f for f in html if 'picture match' in open(f.rsplit('/',1)[0]+'/'+open(f).read().split('src="./')[1].split('"')[0]).read()][0]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--allow-file-access-from-files']); pg=await b.new_page(viewport={'width':320,'height':200}); errs=[]
        pg.on('pageerror',lambda e: errs.append(str(e))); done={}; asked=[0]
        props=lambda job: {'props':{'job':job},'names':['getPicture','onDone']}
        async def send(d): await pg.evaluate("d=>window.dispatchEvent(new CustomEvent('$$dom_event',{detail:d}))",d)
        async def recv(s):
            m=json.loads(s)
            if m['type']!='$$native_action': return
            a=m['data']; res=None
            if a['actionId']=='getPicture':
                asked[0]+=1; f=path(a['args'][0]); res='data:image/webp;base64,'+base64.b64encode(open(f,'rb').read()).decode() if os.path.exists(f) else None
            else: done[a['args'][0]].set_result(a['args'][1])
            await send({'type':'$$native_action_result','data':{'uid':a['uid'],'actionId':a['actionId'],'result':res}})
        await pg.expose_function('__recv',recv)
        await pg.add_init_script("window.$$EXPO_DOM_HOST_OS='ios';window.$$EXPO_INITIAL_PROPS=%s;window.ReactNativeWebView={postMessage:m=>{window.__recv(m)},injectedObjectJson:()=>JSON.stringify({EXPO_DOM_HOST_OS:'ios',initialProps:%s})};"%((json.dumps(props(None)),)*2))
        await pg.goto('file://'+html); await pg.wait_for_timeout(700)
        if len(sys.argv)>3: c=await pg.context.new_cdp_session(pg); await c.send('Emulation.setCPUThrottlingRate',{'rate':float(sys.argv[3])})
        out=[]
        for i,x in enumerate(jobs,1):
            ph=photo(x['k'])
            if not ph: continue
            f=done[i]=asyncio.get_running_loop().create_future(); t=time.time()
            await send({'type':'$$props','data':props({'id':i,'kind':'number','photo':ph,'number':x['n'],'cards':x['cards'],'others':x['others']})})
            try: r=await asyncio.wait_for(f,60)
            except asyncio.TimeoutError: r={'status':'TIMEOUT','group':[],'ms':0}
            out.append((x,r,time.time()-t))
        json.dump(out,open('/tmp/bench/out.json','w'))
        for kind in ('version','misread'):
            for L in ('en','jp'):
                o=[z for z in out if z[0]['kind']==kind and z[0]['lang']==L]
                if not o: continue
                ok=lambda x,r: r['status']=='match' and x['k'] in r['group'] and (kind=='version' and not r.get('other') or r.get('other')==x.get('right'))
                ex=sum(ok(x,r) and len(r['group'])==1 for x,r,_ in o); gr=sum(ok(x,r) and len(r['group'])>1 for x,r,_ in o); wr=[(x['n'],x['k'],r['group'],r.get('other'),r.get('by'),r.get('sure')) for x,r,_ in o if r['status']=='match' and not ok(x,r)]
                ms=sorted(r['ms'] for _,r,_ in o)
                print(f"{kind} {L}: {len(o)} photos | exact {ex} ({100*ex/len(o):.0f}%) | right group {gr} | wrong {len(wr)} | not sure {len(o)-ex-gr-len(wr)} | time median {ms[len(ms)//2]} ms, slowest {ms[-1]} ms"); [print('   WRONG',w) for w in wr]
        print('why off/none:',{(r['status'],r.get('why')) for _,r,_ in out if r['status']!='match'}); print('pictures asked',asked[0],'page errors',errs[:3]); await b.close()
asyncio.run(main())
