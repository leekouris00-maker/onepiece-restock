# Renders the wanted posters' plates (3 Jan 2027): every rank and every shop design is a whole poster, not a border.
# Shapes -> height map -> light, at twice the size it's used. Everything here is our own drawing.
# Needs numpy, opencv-python-headless, cairosvg and the fonts in public/fonts installed (as .ttf).
# What the app draws on top: the card, the name, the bounty, the small print, the rank's medal and name plate.
import numpy as np, cv2, cairosvg, math, os
W,H,K=1080,1560,int(os.environ.get('K','2'))
WW,HH=W*K,H*K
yy,xx=np.mgrid[0:HH,0:WW].astype(np.float32); X=xx/K; Y=yy/K
WIN=(150,350,780,616)          # the opening the card sits in: x, y, w, h
def svg(s,w=WW,h=HH,vb=f'0 0 {W} {H}'):
    png=cairosvg.svg2png(bytestring=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{w}" height="{h}">{s}</svg>'.encode(),output_width=w,output_height=h)
    return cv2.imdecode(np.frombuffer(png,np.uint8),cv2.IMREAD_UNCHANGED)[:,:,3].astype(np.float32)/255
def mask(s): return svg(s)>.5
def dt(m): return cv2.distanceTransform(m.astype(np.uint8),cv2.DIST_L2,cv2.DIST_MASK_PRECISE)/K
def blur(a,s): return cv2.GaussianBlur(a,(0,0),s*K) if s*K<12 else cv2.resize(cv2.GaussianBlur(cv2.resize(a,(a.shape[1]//4,a.shape[0]//4),interpolation=cv2.INTER_AREA),(0,0),s*K/4),(a.shape[1],a.shape[0]),interpolation=cv2.INTER_LINEAR)
ss=lambda a,b,v:(lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1))
def noise(seed,cell,sx=1,sy=1):
    r=np.random.default_rng(seed); h=max(2,int(HH/(cell*K*sy))+2); w=max(2,int(WW/(cell*K*sx))+2)
    return cv2.resize(r.standard_normal((h,w)).astype(np.float32),(WW,HH),interpolation=cv2.INTER_CUBIC)
def fbm(seed,cell,oct=5,sx=1,sy=1,g=.5):
    a=0;k=1;t=0
    for i in range(oct): a=a+noise(seed+i*17,max(cell/2**i,.6),sx,sy)*k; t+=k; k*=g
    return a/t
hexc=lambda h:tuple(int(h[i:i+2],16)/255 for i in (1,3,5))
lin=lambda c:np.array(c,np.float32)**1.3
# metal: what it reflects, and what gathers in its low places
METAL=dict(gold=((1.0,.69,.26),(.20,.085,.015)),pale=((1.0,.85,.55),(.30,.16,.04)),rose=((1.0,.60,.42),(.22,.08,.05)),brass=((.95,.66,.32),(.18,.085,.02)),bronze=((.72,.43,.23),(.10,.05,.025)),copper=((1.0,.58,.38),(.18,.08,.05)),
  iron=((.42,.45,.50),(.035,.04,.05)),steel=((.86,.90,.96),(.09,.115,.15)),gun=((.30,.34,.40),(.03,.035,.045)),silver=((.95,.97,1.0),(.16,.18,.22)),black=((.16,.155,.17),(.012,.012,.016)),pearl=((.98,.96,1.0),(.45,.45,.55)))
class Plate:
    def __init__(s):
        s.H=np.zeros((HH,WW),np.float32); s.F=np.zeros((HH,WW,3),np.float32); s.P=np.zeros((HH,WW,3),np.float32)
        s.M=np.zeros((HH,WW),np.float32)      # 1 metal, 0 paint / lacquer / paper
        s.G=np.ones((HH,WW),np.float32)       # gloss
        s.T=np.zeros((HH,WW),np.float32)      # dirt
        s.R=np.zeros((HH,WW),np.float32)      # rainbow foil
        s.L=np.zeros((HH,WW,3),np.float32)    # light it gives off itself
    def mat(s,m,mat,gloss=None,alpha=None):
        a=(m.astype(np.float32) if alpha is None else alpha)[...,None]
        if isinstance(mat,str): f,p=METAL[mat]; met=1
        else: f=mat; p=tuple(np.array(mat)*.3); met=0
        s.F=s.F*(1-a)+np.array(f,np.float32)*a; s.P=s.P*(1-a)+np.array(p,np.float32)*a; s.M=s.M*(1-a[...,0])+met*a[...,0]
        if gloss is not None: s.G=s.G*(1-a[...,0])+gloss*a[...,0]
    def put(s,m,z,mat=None,gloss=None,over=False):
        z=np.broadcast_to(np.asarray(z,np.float32),s.H.shape); m=m&(over|(z>s.H)); s.H=np.where(m,z,s.H); 
        if mat is not None: s.mat(m,mat,gloss)
        return m
    def add(s,m,z,h,bevel,mat=None,prof='round',gloss=None,over=False):
        d=dt(m); t=np.clip(d/bevel,0,1); p=np.sqrt(np.clip(1-(1-t)**2,0,1)) if prof=='round' else t*(1.42-.42*t) if prof=='ridge' else ss(0,1,t)
        return s.put(m,z+h*p,mat,gloss,over)
    def cut(s,m,h,bevel=2.,dirt=.6):
        d=dt(m); s.H=s.H-np.where(m,h*np.clip(d/bevel,0,1),0).astype(np.float32); s.T=np.maximum(s.T,blur(m.astype(np.float32),.8)*dirt)
    def shade(s,seed=1,light=1.,rough=None,sheen=(.30,.12),warm=(1.,.97,.92),lump=1.):
        for q in 'H F P M G T R L'.split(): setattr(s,q,getattr(s,q).astype(np.float32))
        H_=s.H; n1=noise(seed,3.5); n2=noise(seed+5,1.0)
        Hs=blur(H_+(n1*.05+n2*.05)*s.M*(1.2-s.G*.9)+(noise(seed+9,26)*.55*lump+noise(seed+11,9)*.10)*s.M,.55)*K
        gx=cv2.Sobel(Hs,cv2.CV_32F,1,0,ksize=3)/8; gy=cv2.Sobel(Hs,cv2.CV_32F,0,1,ksize=3)/8
        u=X/W*2-1; v=Y/H*2-1
        nx=-gx+u*.10; ny=-gy+v*.13; l=1/np.sqrt(nx*nx+ny*ny+1); nx*=l; ny*=l; nz=l
        rx=2*nz*nx; ry=2*nz*ny; rz=2*nz*nz-1
        up=-(ry*.82+rx*.57)
        env=.19+.52*ss(-.45,.5,up)+.95*ss(.42,.9,up)*(1-.45*ss(.92,1.,up))+.34*ss(.38,.95,-up)+.10*ss(.2,.7,rx-ry*.2)-.11*np.exp(-((up+.2)/.12)**2)
        # a soft window's light falling across the whole sheet
        band=np.exp(-(((X*.78+Y*.62)-560)/330)**2)*sheen[0]+np.exp(-(((X*.78+Y*.62)-1260)/190)**2)*sheen[1]
        env=env*(1+band*1.0)
        key=np.clip(rx*-.45+ry*-.62+rz*.64,0,1); spec=key**np.where(s.M>.5,44,70)
        sh=np.zeros_like(H_); st=1.6
        for i in range(1,15):
            o=i*st*K; q=cv2.warpAffine(H_,np.float32([[1,0,o*.60],[0,1,o*.80]]),(WW,HH),borderMode=cv2.BORDER_REPLICATE); sh=np.maximum(sh,np.clip((q-H_-i*st*.62)/3.2,0,1))
        sh=blur(sh,1.0)
        ao=np.clip((blur(H_,9)-H_)/13,0,1); fine=np.clip((blur(H_,1.7)-H_)/2.4,0,1); wear=np.clip((H_-blur(H_,1.7))/2.2,0,1)
        pat=np.clip(fine*.85+ao*.55+s.T,0,.95)[...,None]
        met=s.F*env[...,None]*1.22*(1-pat)+s.P*(.45+env[...,None]*.5)*pat+((spec*.85+wear*.20*env)[...,None])*(s.F*.45+.55)
        dif=np.clip(nx*-.42+ny*-.56+nz*.72,0,1)
        pnt=s.F*(.20+.86*dif**1.6)[...,None]*(1+band[...,None]*.55)*(1-ao*.55-fine*.35)[...,None]*(1-s.T*.7)[...,None]+((spec*.55+band*.05*ss(.3,.9,up+.5))*s.G)[...,None]
        m=s.M[...,None]; c=met*m+pnt*(1-m)
        if s.R.max()>0:
            hue=(up*1.15+X/W*.9+Y/H*1.3)%1; rb=np.stack([.5+.5*np.cos(6.283*(hue-o)) for o in (0,.33,.66)],-1).astype(np.float32)
            c=c*(1-s.R[...,None]*.75)+ (rb*.9+.25)*(.25+env[...,None]*.85)*s.R[...,None]*.75
        vg=1-.30*np.clip((np.abs(u)**2.4+np.abs(v)**2.8)*.62,0,1); top=1.08-.16*(Y/H)
        c=c*(1-.55*sh)[...,None]*(vg*top)[...,None]*np.array(warm,np.float32)*light+s.L
        c=np.clip(c,0,None); c=c*(1+c*.10)/(1+c*.34); return np.clip(c*1.2,0,1)**(1/1.10)
def save(c,path,q=88,size=(W,H)):
    f=cv2.resize(c.astype(np.float32),size,interpolation=cv2.INTER_AREA); f=f+np.random.default_rng(3).normal(0,.0035,f.shape[:2]).astype(np.float32)[...,None]
    cv2.imwrite(path,(np.clip(f,0,1)[...,::-1]*255+.5).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,q])
# ---------- shapes ----------
TX=lambda s,x,y,fs,font='PosterHead',sp=0,an='middle',ex='':f'<text x="{x}" y="{y}" font-family="{FONT[font]}" font-weight="{900 if font in ("PosterHead","PosterNum") else 400}" font-size="{fs}" letter-spacing="{sp}" text-anchor="{an}" {ex}>{s}</text>'
FONT=dict(PosterHead='Playfair Display',PosterSC='IM FELL English SC',PosterItalic='IM FELL English',PosterNum='Bodoni Moda')
# WANTED, set to fill x1..x2 with its feet on y
def wanted(y,h,x1,x2): 
    fs=300; w=measure('WANTED','PosterHead',fs,6); cap=.708*fs; return f'<g transform="translate({(x1+x2)/2} {y}) scale({(x2-x1)/w} {h/cap})">{TX("WANTED",3,0,fs,"PosterHead",6)}</g>'
_m={}
def measure(t,font,fs,sp):
    from fontTools.ttLib import TTFont
    f=_m.get(font) or _m.setdefault(font,TTFont(os.path.expanduser('~/.fonts/'+dict(PosterHead='poster-head',PosterSC='poster-sc',PosterItalic='poster-italic',PosterNum='poster-num')[font]+'.ttf')))
    c=f.getBestCmap(); return sum(f['hmtx'][c[ord(ch)]][0] for ch in t)*fs/f['head'].unitsPerEm+sp*(len(t)-1)
def rr(x,y,w,h,r=0): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"/>'
def notch(x,y,w,h,r): return f'<path d="M{x+r} {y}H{x+w-r}A{r} {r} 0 0 0 {x+w} {y+r}V{y+h-r}A{r} {r} 0 0 0 {x+w-r} {y+h}H{x+r}A{r} {r} 0 0 0 {x} {y+h-r}V{y+r}A{r} {r} 0 0 0 {x+r} {y}Z"/>'
def star(x,y,r,r2=None,n=5,rot=-90):
    r2=r2 or r*.42; return '<path d="M'+'L'.join(f'{x+(r if i%2==0 else r2)*math.cos(math.radians(rot+i*180/n)):.2f} {y+(r if i%2==0 else r2)*math.sin(math.radians(rot+i*180/n)):.2f}' for i in range(2*n))+'Z"/>'
# a tapering scroll: a stem that swells and curls in on itself, with a round eye
def scroll(x,y,a,L,curl,w0,w1,turns=1.35,flip=1,eye=1.5):
    pts=[]; n=90; px,py,th=x,y,math.radians(a); tot=turns*2*math.pi
    for i in range(n+1):
        t=i/n; pts.append((px,py,th,w0*(1-t)**.8*(.35+.65*math.sin(min(1,t*3+.25)*math.pi/2))+w1*t))
        k=(t**2.1)*3.1*tot/1.0; step=L/n*(1-.62*t); th+=flip*k/n*curl; px+=math.cos(th)*step; py+=math.sin(th)*step
    l=[(p[0]-math.sin(p[2])*p[3]/2,p[1]+math.cos(p[2])*p[3]/2) for p in pts]; r=[(p[0]+math.sin(p[2])*p[3]/2,p[1]-math.cos(p[2])*p[3]/2) for p in pts]
    e=pts[-1]; return '<path d="M'+'L'.join(f'{a:.2f} {b:.2f}' for a,b in l+r[::-1])+f'Z"/><circle cx="{e[0]:.2f}" cy="{e[1]:.2f}" r="{w1*eye:.2f}"/>'
def leaf(x,y,a,L,wd): return f'<g transform="translate({x} {y}) rotate({a})"><path d="M0 0C{L*.18} {-wd} {L*.62} {-wd*.95} {L} 0C{L*.62} {wd*.95} {L*.18} {wd} 0 0Z"/></g>'
# repeat something drawn for the top left corner in all four
def four(s,x1=0,y1=0,x2=W,y2=H): return ''.join(f'<g transform="translate({a} {b}) scale({c} {d})">{s}</g>' for a,b,c,d in ((x1,y1,1,1),(x2,y1,-1,1),(x1,y2,1,-1),(x2,y2,-1,-1)))
def mirror(s,cx=W/2): return s+f'<g transform="translate({2*cx} 0) scale(-1 1)">{s}</g>'
# distance in from the edge of a box, and how far along its edge (for ropes and beads)
def box(x,y,w,h):
    dx=np.minimum(X-x,x+w-X); dy=np.minimum(Y-y,y+h-Y); d=np.minimum(dx,dy); along=np.where(dy<dx,X-(x+w/2),Y-(y+h/2)); return d,along
def rope(P,d,al,c,w,z,h,mat,pitch=11,skew=.42):
    v=(d-c)/(w/2); u=(al/pitch+v*skew)%1; P.put(np.abs(v)<1,z+h*np.sqrt(np.clip(1-v*v,0,1))*(.42+.58*np.abs(np.sin(np.pi*u))**.55),mat)
def beads(P,d,al,c,r,pitch,z,h,mat): q=(al/pitch-np.round(al/pitch))*pitch; e=np.hypot(d-c,q); P.put(e<r,z+h*np.sqrt(np.clip(1-(e/r)**2,0,1)),mat)
def bar(P,d,c,w,z,h,mat,prof='round'): v=np.abs(d-c)/(w/2); p=np.sqrt(np.clip(1-v*v,0,1)) if prof=='round' else np.clip((1-v)*2.4,0,1); P.put(v<1,z+h*p,mat)
# engine turning: fine waves cut round a point, which is what makes enamel glow in rays
def guilloche(cx,cy,n=120,amp=1.,wave=9.,rings=30,tw=.0):
    r=np.hypot(X-cx,Y-cy); t=np.arctan2(Y-cy,X-cx); return amp*(np.abs(np.sin(t*n/2+np.sin(r/rings)*wave/10+r*tw))*2-1)

# ---------- running scrollwork (a stem that waves along a line, a tendril curling into every bay) ----------
def ribbon(p,w):
    o=[];l=[];n=len(p)
    for i,(a,b) in enumerate(p):
        c=p[min(i+1,n-1)];d=p[max(i-1,0)];t=math.atan2(c[1]-d[1],c[0]-d[0]); q=w[i]/2; l.append((a-math.sin(t)*q,b+math.cos(t)*q)); o.append((a+math.sin(t)*q,b-math.cos(t)*q))
    return '<path d="M'+'L'.join(f'{a:.2f} {b:.2f}' for a,b in l+o[::-1])+'Z"/>'
def plume(x,y,a,L,bend=1): return f'<g transform="translate({x:.2f} {y:.2f}) rotate({a:.1f}) scale({L/50:.3f} {bend*L/50:.3f})"><path d="M0 2C6 -13 27 -21 50 -13C41 -10 37 -6 35 -2C29 -4 25 -2 22 3C14 1 6 5 0 2Z"/></g>'
# radii: the size of each bay, first to last; runs from (x,y) along angle a
def vine(x,y,a,radii,w=5,side=1,leaves=True):
    o='';cx=0
    for i,R in enumerate(radii):
        c=cx+R; s=side*(1 if i%2==0 else -1); wd=w*(R/radii[0])**.5
        pts=[];ws=[]; n=70; tot=math.pi*(1+2.55)           # over the bay, then in on itself
        for k in range(n+1):
            t=k/n; th=math.pi-tot*t; r=R if t<.28 else R*(1-.80*((t-.28)/.72)**.82); pts.append((c+math.cos(th)*r,-s*math.sin(th)*r)); ws.append(wd*(1-.55*max(0,(t-.28)/.72)) if i or t>.12 else wd*(.3+.7*t/.12))
        o+=ribbon(pts,ws); e=pts[-1]; o+=f'<circle cx="{e[0]:.2f}" cy="{e[1]:.2f}" r="{wd*.95:.2f}"/>'
        if leaves:
            o+=plume(c+R*.62,-s*R*.80,-s*24,R*1.02,s)+plume(c-R*.05,s*R*.96,s*168,R*.8,-s) if R>11 else ''
            o+=plume(c+math.cos(2.2)*R,-s*math.sin(2.2)*R,-s*118,R*.66,s)
        cx+=2*R
    return f'<g transform="translate({x} {y}) rotate({a})">{o}</g>'
def palmette(x,y,a,s=1.): return f'<g transform="translate({x} {y}) rotate({a}) scale({s})">'+''.join(f'<g transform="rotate({r}) translate(0 -7) scale({k})"><path d="M-3 0C-13 -16 -12 -36 0 -42C12 -36 13 -16 3 0Z"/></g>' for r,k in ((0,1.1),(-44,.86),(44,.86),(-86,.6),(86,.6)))+'<circle r="9"/></g>'
def cornervine(x,y,s=1.,w=5): return f'<circle cx="{x+14*s}" cy="{y+14*s}" r="{10*s}"/>'+plume(x+22*s,y+22*s,45,30*s)+plume(x+22*s,y+22*s,45,30*s,-1)+vine(x+34*s,y+15*s,0,[17*s,13*s,9.5*s,6.5*s],w*s,1)+f'<g transform="translate({x} {y}) matrix(0 1 1 0 0 0) translate({-x} {-y})">'+vine(x+34*s,y+15*s,0,[17*s,13*s,9.5*s,6.5*s],w*s,1)+'</g>'

def paint(P,m,col,gloss=1.,a=1.):
    a=(m.astype(np.float32)*a)[...,None]; P.F=P.F*(1-a)+col*a; P.P=P.P*(1-a)+col*.2*a; P.M=P.M*(1-a[...,0]); P.G=P.G*(1-a[...,0])+gloss*a[...,0]
flat=lambda h:np.ones((1,1,1),np.float32)*lin(hexc(h))
# ---------- wood, paper, cloth ----------
# boards: planks of wood, across (rows) or up (columns)
def boards(P,m,z,n,tone,seed=1,up=False,gap=3.,grain=1.):
    A,B,S=(X,Y,W) if up else (Y,X,H); pw=S/n; i=np.floor(A/pw); f=A-i*pw; rg=np.random.default_rng(seed); t=rg.uniform(.78,1.16,n+2)[np.clip(i,0,n).astype(int)]; of=rg.uniform(0,900,n+2)[np.clip(i,0,n).astype(int)]
    sx,sy=(1,14) if up else (14,1); w=fbm(seed+3,7,4,sx,sy); big=fbm(seed+8,60,3,1 if up else 4,4 if up else 1)
    ring=np.sin((f*.34+of+big*9+w*1.4)); fine=fbm(seed+21,2.0,2,1 if up else 30,30 if up else 1)
    g=ring*.5+w*.5+fine*.5; col=lin(hexc(tone))*(1+.20*g[...,None])*t[...,None]*(1-.20*np.clip(w,0,1))[...,None]
    edge=np.minimum(f,pw-f); ht=z+2.2*ss(0,gap*1.6,edge)-2+(g*.55)*grain
    P.H=np.where(m,ht,P.H); paint(P,m,col,.18); P.T=np.where(m,np.maximum(P.T,.85*(edge<gap*.45)),P.T)
def nail(P,x,y,r,z,mat='iron'):
    e=np.hypot(X-x,Y-y)/r; P.put(e<1,z+r*.55*np.sqrt(np.clip(1-e*e,0,1)),mat); P.T=np.maximum(P.T,.5*np.exp(-((e-1.15)/.35)**2))
# a sheet of old paper; returns where it is and how far in from its edge
def sheet(P,x,y,w,h,tone,dark,z=4,seed=4,rag=7,curl=7,fold=True,spots=14,stain='#6b4218'):
    dx=np.minimum(X-x,x+w-X); dy=np.minimum(Y-y,y+h-Y); n=fbm(seed,38,5,g=.62)*rag*1.5; d=np.minimum(dx,dy)+n-rag*.5; 
    q=8; cr=np.where((dx<60)&(dy<60),60-np.hypot(60-dx,60-dy),1e3); d=np.minimum(d,cr+n+16); m=d>0
    c=ss(190,0,dx)*ss(190,0,dy)                                # corners lift off the board
    wav=fbm(seed+30,150,2)*2.2; fib=fbm(seed+40,5,3); ht=z+wav+c*curl+fib*.16-ss(5,0,d)*1.2
    if fold:
        for A,p in ((X,x+w*.5),(Y,y+h*.5)): ht=ht-1.6*np.exp(-np.abs(A-p-noise(seed+2,120)*1.0)/1.6)+.7*np.exp(-np.abs(A-p)/9)
    P.H=np.where(m,ht,P.H)
    r=np.clip(np.hypot((X-W/2)/(W*.62),(Y-H/2)/(H*.60)),0,1)**2.2; bl=np.clip(fbm(seed+50,170,4)*.55+.15,0,1)
    k=np.clip(r*.75+bl*.38+ss(46,0,d)*.55,0,1)[...,None]; col=lin(hexc(tone))*(1-k)+lin(hexc(dark))*k; col=col*(1+.055*fib+.03*noise(seed+61,1.1))[...,None]
    g=np.random.default_rng(seed)
    for _ in range(spots):
        a,b,rr_=g.uniform(x,x+w),g.uniform(y,y+h),g.uniform(8,46); e=np.exp(-(np.hypot(X-a,Y-b)/rr_)**2)*g.uniform(.05,.22); col=col*(1-e[...,None])+lin(hexc(stain))*e[...,None]
    paint(P,m,col,.05); P.T=np.where(m,0,P.T); return m,np.where(m,d,0)
# printed with a worn press: colour, and a slight bite into the paper
def ink(P,a,col,seed=5,wear=.5,bite=.9):
    w=np.clip(1.12-wear*ss(.35,1.5,noise(seed,2.0)+fbm(seed+3,26,3)*.9)-wear*.35*(noise(seed+7,.9)>1.5),0,1); a=a*w*.93
    P.F=P.F*(1-a[...,None])+lin(hexc(col))*a[...,None]; P.H=P.H-blur(a,.5)*bite
# hammered, or brushed, metal for a field
def hammered(seed=3,cell=15,amp=1.6):
    g=np.random.default_rng(seed); n=int(W*H/(cell*cell)*1.3); m=np.zeros((HH,WW),np.float32); pts=np.stack([g.uniform(0,WW,n),g.uniform(0,HH,n)],1).astype(np.int32); im=np.full((HH,WW),255,np.uint8)
    for a,b in pts: cv2.circle(im,(int(a),int(b)),0,0,-1)
    d=cv2.distanceTransform(im,cv2.DIST_L2,5)/K; return amp*np.clip(d/(cell*.62),0,1)**2
def brushed(seed=3,along='x',amp=.5): return amp*(fbm(seed,1.2,2,160,1) if along=='x' else fbm(seed,1.2,2,1,160))
ANCHOR='<path d="M0 -62A15 15 0 1 1 -.1 -62ZM0 -54A7 7 0 1 0 .1 -54Z" fill-rule="evenodd"/><path d="M-5 -36H5V44H-5Z"/><path d="M-26 -27H26V-18H-26Z"/><path d="M-50 6L-36 30C-26 44 -14 48 0 48C14 48 26 44 36 30L50 6L56 32L46 28C34 54 18 62 0 66C-18 62 -34 54 -46 28L-56 32Z"/>'
