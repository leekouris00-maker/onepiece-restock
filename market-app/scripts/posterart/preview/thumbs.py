# the small pictures of every look (assets/looks), drawn by the poster itself with OneMate's own card back
import asyncio,base64,os,cv2,numpy as np
from playwright.async_api import async_playwright
OUT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../../../assets/looks'))+'/'
J=[]
for f in 'flame ice thunder quake magma light dark embers aura'.split(): J.append((f'fx-{f}',dict(fx=f,rankId='supernova'),2400,(0,0,1080)))
for f in 'observe armament conqueror all'.split(): J.append((f'haki-{f}',dict(haki=f,rankId='worstgen'),2400,(250,250,580)))
for f in 'holo gold prism'.split(): J.append((f'border-{f}',dict(border=f,rankId='supernova'),None,(290,297,500)))
J+= [(f'pin-{f}',dict(pin=f,rankId='warlord'),None,(60,806,250)) for f in ('wax','compass','fruit')]+[('pin-dagger',dict(pin='dagger',rankId='warlord'),None,(90,290,250))]
J+= [(f'stamp-{f}',dict(stamp=f,rankId='warlord'),None,(700,740,250)) for f in ('doa','most','seal')]+[('ink-gilt',dict(ink='gilt',rankId='rookie'),None,(290,900,500)),('paper-salt',dict(paper='salt',rankId='rookie'),None,(0,0,1080))]
AT=dict(rookie='฿0',supernova='฿500,000,000',worstgen='฿1,000,000,000',warlord='฿2,000,000,000',emperor='฿5,000,000,000',king='฿10,000,000,000')
DES=[(k,dict(rankId=k,bounty=v),'rank') for k,v in AT.items()]+[(k,dict(frame=k,rankId='supernova'),'') for k in 'sail navy drift map seaking storm'.split()]+[(k,dict(paper=k,rankId='supernova'),'') for k in ('black','scorch')]
async def main():
    for f in os.listdir(OUT): os.remove(OUT+f)
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=await b.new_page(); pg.on('pageerror',lambda e:print('ERR',e)); await pg.goto('http://localhost:8899/scripts/posterart/preview/preview.html')
        await pg.evaluate('back()')
        for n,o,t,(x,y,w) in J:
            u=await pg.evaluate('async([o,t])=>{window.__back=true;return (await draw({name:"ONEMATE",bounty:"฿1,000,000,000",stats:"",cardName:"",cardValue:"",...o,card:"back"},t)).toDataURL()}',[o,t]); i=cv2.imdecode(np.frombuffer(base64.b64decode(u.split(',')[1]),np.uint8),1); h=round(w*1560/1080)
            cv2.imwrite(OUT+n+'.webp',cv2.resize(i[y:y+h,x:x+w],(360,520),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_WEBP_QUALITY,80])
        for n,o,_ in DES:
            u=await pg.evaluate('async o=>(await draw({name:"ONEMATE",bounty:"฿1,000,000,000",stats:"",cardName:"",cardValue:"",date:"",...o,card:"back"},null)).toDataURL()',o); i=cv2.imdecode(np.frombuffer(base64.b64decode(u.split(',')[1]),np.uint8),1)
            cv2.imwrite(OUT+'../poster/thumb_'+n+'.webp',cv2.resize(i,(360,520),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_WEBP_QUALITY,82])
        await b.close()
asyncio.run(main())
