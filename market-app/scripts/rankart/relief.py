# Draws the bounty ranks' medals and name plates (27 Dec 2026) as struck metal: shapes -> height map -> light.
# Our own designs. relief.py = the engine, crests.py = the six medals, plates.py = the six name plates (needs the
# IM FELL English SC font installed: public/fonts/poster-sc.woff2). Needs numpy, opencv-python-headless and cairosvg.
# python crests.py; python plates.py  -> <rank>.webp and plate_<rank>.webp here; the app's sizes are in assets/ranks.
import numpy as np, cv2, cairosvg, math
S=1800; K=S/1000
yy,xx=np.mgrid[0:S,0:S].astype(np.float32); X=xx/K-500; Y=yy/K-500
RR=np.hypot(X,Y); TH=np.arctan2(Y,X)
def mask(svg,w=S,h=S,vb='0 0 1000 1000'):
    png=cairosvg.svg2png(bytestring=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{w}" height="{h}">{svg}</svg>'.encode(),output_width=w,output_height=h)
    return cv2.imdecode(np.frombuffer(png,np.uint8),cv2.IMREAD_UNCHANGED)[:,:,3]>127
def dt(m,k=K): return cv2.distanceTransform(m.astype(np.uint8),cv2.DIST_L2,5)/k
METAL=dict(copper=((1.0,.60,.40),(.20,.09,.05)),iron=((.70,.74,.80),(.07,.08,.10)),steel=((.93,.96,1.0),(.10,.13,.17)),gold=((1.0,.70,.27),(.30,.13,.02)),brass=((1.0,.70,.36),(.26,.11,.02)),pale=((1.0,.86,.56),(.34,.19,.05)))
class Relief:
    def __init__(s,w=S,h=S,k=K):
        s.k=k; s.H=np.full((h,w),-60,np.float32); s.A=np.zeros((h,w),bool); s.F=np.zeros((h,w,3),np.float32); s.P=np.zeros((h,w,3),np.float32); s.E=np.zeros((h,w),np.float32); s.T=np.zeros((h,w),np.float32)
    def put(s,m,Hn,mat,replace=False):
        m=m&(replace|(Hn>s.H)); s.H[m]=Hn[m]; s.A|=m
        if mat in METAL: s.F[m]=METAL[mat][0]; s.P[m]=METAL[mat][1]; s.E[m]=0
        elif mat is not None: s.F[m]=mat; s.P[m]=np.array(mat)*.25; s.E[m]=1
    def add(s,m,z,h,bevel,mat,prof='round',replace=False):
        d=dt(m,s.k); t=np.clip(d/bevel,0,1)
        p=np.sqrt(np.clip(1-(1-t)**2,0,1)) if prof=='round' else t
        s.put(m,(z+h*p).astype(np.float32),mat,replace)
    def cut(s,m,h,bevel=8):
        d=dt(m,s.k); s.H-=np.where(m,h*np.clip(d/bevel,0,1),0).astype(np.float32); s.T=np.maximum(s.T,cv2.GaussianBlur(m.astype(np.float32),(0,0),2)*.75)
    def shade(s,seed=1,dome=.16):
        k=s.k; h,w=s.H.shape; rng=np.random.default_rng(seed)
        no=cv2.resize(rng.standard_normal((h//7,w//7)).astype(np.float32),(w,h),interpolation=cv2.INTER_CUBIC)
        no2=cv2.GaussianBlur(rng.standard_normal((h,w)).astype(np.float32),(0,0),1.6)
        H=s.H.copy(); H[~s.A]=H[s.A].min()
        Hs=cv2.GaussianBlur(H+(no*.045+no2*.12)*(1-s.E),(0,0),1.5)*k
        gx=cv2.Sobel(Hs,cv2.CV_32F,1,0,ksize=3)/8; gy=cv2.Sobel(Hs,cv2.CV_32F,0,1,ksize=3)/8
        xs=np.linspace(-1,1,w,dtype=np.float32)[None,:]; ys=np.linspace(-1,1,h,dtype=np.float32)[:,None]
        nx=-gx*1.05+xs*dome; ny=-gy*1.05+ys*dome; nz=np.ones_like(nx); l=np.sqrt(nx*nx+ny*ny+1); nx/=l;ny/=l;nz/=l
        rx=2*nz*nx; ry=2*nz*ny; rz=2*nz*nz-1
        ss=lambda a,b,v:(lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1))
        up=-(ry*.80+rx*.60)                       # towards the top left light
        env=.24+.46*ss(-.35,.55,up)+.75*ss(.45,.9,up)*(1-.4*ss(.93,1.,up))+.34*ss(.40,.95,-up)+.10*ss(.2,.7,rx-ry*.2)
        env-= .10*np.exp(-((up+.22)/.13)**2)
        key=np.clip(rx*-.45+ry*-.62+rz*.64,0,1); spec=key**42
        # soft cast shadow
        sh=np.zeros_like(H); st=3.0
        for i in range(1,17):
            o=i*st*k; M=np.float32([[1,0,o*.62],[0,1,o*.78]]); q=cv2.warpAffine(H,M,(w,h),borderMode=cv2.BORDER_REPLICATE); sh=np.maximum(sh,np.clip((q-H-i*st*.62)/9,0,1))
        sh=cv2.GaussianBlur(sh,(0,0),1.6*k)
        def bl(sig):
            f=4; q=cv2.resize(H,(w//f,h//f),interpolation=cv2.INTER_AREA); return cv2.resize(cv2.GaussianBlur(q,(0,0),sig*k/f),(w,h))
        ao=np.clip((bl(16)-H)/34,0,1); fine=np.clip((cv2.GaussianBlur(H,(0,0),3.2*k)-H)/6,0,1); wear=np.clip((H-cv2.GaussianBlur(H,(0,0),3*k))/5,0,1)
        pat=np.clip(fine*.85+ao*.55+s.T+np.clip(no*.02,0,.04),0,.93)[...,None]
        met=s.F*env[...,None]*1.18; met=met*(1-pat)+s.P*(.45+env[...,None]*.4)*pat
        met+= (spec*.75+wear*.16*env)[...,None]*(s.F*.45+.55)
        dif=np.clip(nx*-.4+ny*-.55+nz*.73,0,1)
        gl=ss(.30,.36,-(ys*.9+xs*.5))*0; ena=s.F*(.42+.8*dif**2)[...,None]*(1-ao*.6)[...,None]+(spec*.35)[...,None]
        grad=(1.12-.42*(ys*.8+xs*.35+.2))[...,None] if h==w else 1.0
        ena=ena*grad
        E=s.E[...,None]; c=met*(1-E)+ena*E; c*=(1-.50*sh)[...,None]
        c=np.clip(c,0,None); c=c*(1+c*.12)/(1+c*.32); c=np.clip(c*1.2,0,1)**(1/1.12)
        a=s.A.astype(np.float32)
        return np.dstack([c[...,::-1]*a[...,None],a])
def save(img,path,out,q=92):
    f=cv2.resize(img,out,interpolation=cv2.INTER_AREA); a=f[...,3:]; f=np.dstack([np.where(a>1e-3,f[...,:3]/np.maximum(a,1e-3),0),a])
    cv2.imwrite(path,(np.clip(f,0,1)*255+.5).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,q])
# ---- shapes
T=lambda s,t:f'<g transform="{t}">{s}</g>'
circ=lambda r,x=500,y=500:f'<circle cx="{x}" cy="{y}" r="{r}"/>'
def poly(n,r,r2=None,rot=-90,x=500,y=500):
    m=n*2 if r2 else n; return '<path d="M'+'L'.join(f'{x+(r2 if r2 and i%2 else r)*math.cos(math.radians(rot+i*360/m)):.1f} {y+(r2 if r2 and i%2 else r)*math.sin(math.radians(rot+i*360/m)):.1f}' for i in range(m))+'Z"/>'
def rope(R,r0,w,z,h,mat,n):
    v=(RR-r0)/(w/2); m=np.abs(v)<1; u=(TH*n/(2*np.pi)+v*.42)%1
    b=np.sqrt(np.clip(1-v*v,0,1)); st=np.abs(np.sin(np.pi*u))**.55
    R.put(m,(z+h*b*(.45+.55*st)).astype(np.float32),mat)
def ring(R,r,w,z,h,mat): R.add((np.abs(RR-r)<w/2),z,h,w/2,mat)
def beads(R,r,n,s,z,h,mat): 
    a=(np.round(TH*n/(2*np.pi)))*2*np.pi/n; d=np.hypot(X-r*np.cos(a),Y-r*np.sin(a)); m=d<s; R.put(m,(z+h*np.sqrt(np.clip(1-(d/s)**2,0,1))).astype(np.float32),mat)
BLADE='<path d="M-17 0C-24 -170 -6 -350 62 -470C50 -320 42 -160 27 0Z"/>'
HILT='<path d="M-62 14C-30 -10 40 -14 74 -4C92 40 70 112 14 132" fill="none" stroke="#000" stroke-width="17" stroke-linecap="round"/>'
GRIP='<path d="M-13 8H25L19 118H-3Z"/><circle cx="9" cy="132" r="22"/>'
def cutlass(R,x,y,rot,sc,z,mb,mh,flip=1,L=2.1):
    t=f'translate({x} {y}) rotate({rot}) scale({sc*flip} {sc})'; tb=f'translate({x} {y}) rotate({rot}) scale({sc*flip*1.25} {sc*L})'
    bm=mask(T(BLADE,tb)); R.add(bm,z,24,26*sc,mb,'ridge')
    R.add(mask(T(GRIP,t)),z+6,22,16*sc,mh); 
    for i in range(6): R.cut(mask(T(f'<path d="M-16 {24+i*15}L28 {16+i*15}" fill="none" stroke="#000" stroke-width="4"/>',t)),5,2)
    R.add(mask(T(HILT,t)),z+12,20,9*sc,mh)
LEAF='<path d="M0 0C-24 -26 -24 -66 0 -104C24 -66 24 -26 0 0Z"/>'
def laurel(R,r,a0,a1,n,sc,z,mat,cy=500):
    a=np.degrees(np.arctan2(np.abs(X),Y+500-cy)); R.add((np.abs(np.hypot(X,Y+500-cy)-r)<5*sc+2)&(a>a0-6)&(a<a1),z,10,5,mat)
    for side in (1,-1):
        for i in range(n):
            for j,off in enumerate((40,-40,0)):
                a=a0+(a1-a0)*(i+(.35 if off==0 else 0))/(n-1); th=math.radians(90-side*a); s_=sc*(1-.25*i/(n-1))*(1 if off else .85)
                x=500+r*math.cos(th); y=cy+r*math.sin(th); rot=math.degrees(th)+(0 if side==1 else -180)+side*off
                m=mask(T(LEAF,f'translate({x:.1f} {y:.1f}) rotate({rot:.1f}) scale({s_*1.05} {s_})')); R.add(m,z+3+i*1.2+j,20,17*s_,mat,'ridge')
def crown(R,x,y,s,z,mat,gem):
    t=f'translate({x} {y}) scale({s})'
    R.add(mask(T('<path d="M-150 40L-186 -92L-98 -28L-84 -118L-34 -46L0 -160L34 -46L84 -118L98 -28L186 -92L150 40Z"/>',t)),z,20,26*s,mat,'ridge')
    R.add(mask(T('<path d="M-158 34Q0 74 158 34L150 92Q0 132 -150 92Z"/>',t)),z+10,20,14*s,mat)
    for a,b,r in ((-188,-98,17),(-85,-126,15),(0,-172,21),(85,-126,15),(188,-98,17)): R.add(mask(T(circ(r,a,b),t)),z+8,20,r*s,mat)
    for a,b in ((-104,74),(-52,84),(0,88),(52,84),(104,74)): R.add(mask(T(circ(13,a,b),t)),z+30,9,13*s,gem)
def waves(R,y0,n,z,mat,r,step=46,w=11):
    s=''.join(f'<path d="M80 {y0+i*step}'+''.join(f'q35 {-26 if (j+i)%2 else 26} 70 0' for j in range(12))+f'" fill="none" stroke="#000" stroke-width="{w}"/>' for i in range(n)); R.add(mask(s)&(RR<r),z,10,w/2,mat)
