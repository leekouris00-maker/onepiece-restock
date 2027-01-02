import os
from ranks import *
al=np.ones((HH,WW),bool)
inwin=lambda g=0:(X>x0-g)&(X<x0+w0+g)&(Y>y0-g)&(Y<y0+h0+g)
def backing(P,inner,outer,tex=None,gloss=.05,drop=.9,g=None,amt=.16):
    i=inwin(); r_=np.clip(np.hypot((X-CX)/w0*1.5,(Y-CY)/h0*1.3),0,1)[...,None]; c=lin(hexc(inner))*(1-r_)+lin(hexc(outer))*r_
    if g is not None: c=c*(1+amt*g[...,None])
    if tex is not None: c=c*(1+tex[...,None])
    paint(P,i,c,gloss); P.H=np.where(i,P.H-drop,P.H); return i
stroke=lambda s,w:f'<g fill="none" stroke="#000" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round">{s}</g>'
# Sailcloth: canvas hemmed and laced to a spar, lettered in deck paint
def sail():
    P=Plate(); boards(P,al,0,7,'#3b2a1c',seed=31)
    d,a_=box(52,50,W-104,H-100); n=fbm(3,60,3)*3; d=d+n; m=d>0
    sag=fbm(12,210,3)*7+4*np.sin((X*.6+Y)/150); wv=(np.sin(X*K*np.pi/2.6/K*1.)*np.sign(np.sin(Y*np.pi/2.6))); th=np.abs(np.sin(X*np.pi/3.1))*.55+np.abs(np.sin(Y*np.pi/3.1))*.55
    hem=(d>0)&(d<46); z=7+sag+th*.9+3*ss(0,5,d)*hem+1.5*(d<46)
    P.H=np.where(m,z,P.H); c=lin(hexc('#d9c7a0'))*(1+.10*(th-.55)[...,None])*(1+.10*fbm(5,120,3)[...,None])*(1-.13*hem)[...,None]; paint(P,m,c,.04); P.T=np.where(m,0,P.T)
    for c_ in (40,8): q=(a_/15)%1; s=(np.abs(d-c_)<1.5)&(q<.62); P.put(s,P.H+1.3,None); paint(P,s,flat('#7a5a34'),.05)
    ey=[(x,74) for x in np.linspace(100,W-100,7)]+[(x,H-74) for x in np.linspace(100,W-100,7)]+[(76,y) for y in np.linspace(190,H-190,9)]+[(W-76,y) for y in np.linspace(190,H-190,9)]
    for x,y in ey:
        ox,oy=(0,-1) if y==74 else (0,1) if y==H-74 else (-1,0) if x==76 else (1,0); L=70
        for s_ in (-1,1):
            ax,ay=x,y; bx,by=x+ox*L+(s_*16 if ox==0 else 0),y+oy*L+(s_*16 if oy==0 else 0); ux,uy=bx-ax,by-ay; l=math.hypot(ux,uy); t=((X-ax)*ux+(Y-ay)*uy)/l; v=((X-ax)*-uy+(Y-ay)*ux)/l/4.6; on=(np.abs(v)<1)&(t>0)
            P.put(on,24+7*np.sqrt(np.clip(1-v*v,0,1))*(.5+.5*np.abs(np.sin(np.pi*((t/8+v*.4)%1)))),None); paint(P,on,flat('#c9a873')*(1+.1*noise(3,2)[...,None]),.05)
        e=np.hypot(X-x,Y-y); ring=(e<15)&(e>6.5); P.put(ring,27+4*np.sqrt(np.clip(1-((e-10.7)/4.3)**2,0,1)),'brass',over=True); P.T=np.where(e<6.5,np.maximum(P.T,.2),P.T)
    ink(P,svg(wanted(306,160,128,952)+mirror(f'<path d="M{CX-40} 124H150V128H{CX-40}Z"/>')+star(CX,126,15,6)),'#1d2c40',seed=9,wear=.75,bite=.2)
    backing(P,'#47617c','#131d29',th*.16,g=guilloche(CX,CY,64,1.,1,90)); ink(P,svg(stroke(rr(x0-10,y0-10,w0+20,h0+20,3),9)),'#1d2c40',seed=10,wear=.5,bite=.2)
    return P,dict(seed=21,light=1.14,sheen=(.2,.08))
# Navy Notice: an engraved bond, the kind a government prints
def rosette(cx,cy,R,n,k,a,lw=.9): 
    o=''
    for j in range(k):
        o+='<path d="M'+'L'.join(f'{cx+R*(1-a*(.5+.5*math.cos(n*t+j*2*math.pi/k)))*math.cos(t):.2f} {cy+R*(1-a*(.5+.5*math.cos(n*t+j*2*math.pi/k)))*math.sin(t):.2f}' for t in np.linspace(0,2*math.pi,n*26))+'Z"/>'
    return stroke(o,lw)
def lacing(ins,w,n,pitch,lw):   # a border of plaited lines all the way round
    o=''; bx=[(ins,ins,W-ins,ins),(W-ins,ins,W-ins,H-ins),(W-ins,H-ins,ins,H-ins),(ins,H-ins,ins,ins)]
    for a,b,c,d in bx:
        L=math.hypot(c-a,d-b); ux,uy=(c-a)/L,(d-b)/L; N=round(L/pitch); 
        for j in range(n): o+='<path d="M'+'L'.join(f'{a+ux*t-uy*q:.2f} {b+uy*t+ux*q:.2f}' for t in np.linspace(0,L,N*16) for q in (w/2*math.sin(t/L*N*2*math.pi+j*2*math.pi/n)*(.6+.4*math.cos(t/L*N*math.pi)),))+'"/>'
    return stroke(o,lw)
def navy():
    P=Plate(); paint(P,al,flat('#12294a')*(1+.10*fbm(3,2.2,2)[...,None]),.15); P.H+=fbm(4,2.6,2)*.5
    d,a_=box(0,0,W,H); bar(P,d,9,5,1,3,'silver')
    m,_=sheet(P,34,34,W-68,H-68,'#f3ecd9','#d3c29b',z=6,seed=9,rag=.0,curl=3,fold=False,spots=5)
    ink(P,svg(lacing(74,40,9,64,1.0)+stroke(rr(50,50,W-100,H-100)+rr(98,98,W-196,H-196),2.2)),'#1b3f78',seed=3,wear=.12,bite=.5)
    for a,b in ((74,74),(W-74,74),(74,H-74),(W-74,H-74)):
        e=np.hypot(X-a,Y-b); paint(P,e<41,flat('#f3ecd9'),.05); ink(P,svg(rosette(a,b,39,14,7,.55,.8)+rosette(a,b,20,8,4,.5,.8)),'#1b3f78',seed=4,wear=.1,bite=.5)
    bg=svg(rosette(CX,1215,300,26,9,.42,.7)+rosette(CX,1215,170,18,7,.5,.7)); P.F=P.F*(1-bg[...,None]*.42)+lin(hexc('#6f93c6'))*bg[...,None]*.42
    w_=svg(wanted(306,156,122,958)); hat=(np.sin(Y*np.pi*2/3.2)>-.15); dd=dt(w_>.5); ink(P,np.clip(w_*(hat|(dd<3.2)|(X*.0+np.sin((X+Y)/1e9)>1)),0,1),'#10305f',seed=5,wear=.08,bite=1.3)
    ink(P,svg(TX('OneMate  ·  Collectors’ Register',CX,134,25,'PosterSC',3)),'#10305f',seed=6,wear=.15)
    backing(P,'#4b7ab8','#0d1f3d',None,.1,g=guilloche(CX,CY,140,1.,8,26),amt=.24); ink(P,svg(stroke(rr(x0-8,y0-8,w0+16,h0+16),6)+stroke(rr(x0-18,y0-18,w0+36,h0+36),1.6)),'#10305f',seed=7,wear=.1)
    # a blind-embossed seal
    a,b=W-178,y0+h0+6; e=np.hypot(X-a,Y-b); 
    P.add(mask(star(a,b,66,59,36)),14,7,4,'gold'); P.cut((e<50)&(e>46),3,1.5); P.add(mask(f'<g transform="translate({a} {b-1}) scale(.58)">{ANCHOR}</g>'),20,7,5,'gold','ridge')
    return P,dict(seed=22,light=1.12,sheen=(.14,.05),warm=(1,.99,.96))
# Driftwood: carved, burnt in and bound with rope
def drift():
    P=Plate(); boards(P,al,0,5,'#8d7a62',seed=41,up=True,gap=5,grain=2.0); P.F*=np.array((1.,.95,.88),np.float32); sl=np.clip(fbm(6,24,4,.5,5)*.35+.06,0,.34)[...,None]; P.F=P.F*(1-sl)+lin(hexc('#c9c2b0'))*sl
    for y in (56,H-56):        # iron straps
        m=np.abs(Y-y)<30; P.put(m,8+3*ss(30,24,np.abs(Y-y))+hammered(8,15,.9),'iron',.3); 
        for x in np.linspace(60,W-60,6): nail(P,x,y,13,11,'iron')
    def carve(sv,dep=9,bev=9):
        m=svg(sv)>.5; dd=dt(m); P.H=np.where(m,P.H-dep*np.clip(dd/bev,0,1),P.H); b=np.clip(ss(0,4,dd)*.85+.1,0,1)*m; P.F=P.F*(1-b[...,None])+lin(hexc('#20120a'))*b[...,None]; hz=blur(m.astype(np.float32),4)*(~m); P.F*=(1-.55*hz)[...,None]
    carve(wanted(292,160,122,958),11,11)
    d,a_=box(x0-34,y0-34,w0+68,h0+68); m=(d>0)&~inwin(); rope(P,d,a_,15,27,6,15,None,pitch=21); rp=np.abs((d-15)/13.5)<1; paint(P,rp,flat('#c7a36a')*(1+.16*noise(4,1.6)[...,None]),.05)
    P.H=np.where(inwin(),0,P.H); P.T=np.where(inwin(),0,P.T); i=backing(P,'#4f6a63','#111a18',None,.1,4,g=guilloche(CX,CY,70,1.,3,80)); 
    for a,b in ((x0-19,y0-19),(x0+w0+19,y0-19),(x0-19,y0+h0+19),(x0+w0+19,y0+h0+19)):
        for k in range(4):
            v=((X-a)*.707*(1 if (a<CX)==(b<CY) else -1)+(Y-b)*.707-(k-1.5)*11)/6; t=(X-a)*-.707*(1 if (a<CX)==(b<CY) else -1)+(Y-b)*.707; on=(np.abs(v)<1)&(np.abs(t)<30); P.put(on,20+8*np.sqrt(np.clip(1-v*v,0,1))*(.55+.45*np.abs(np.sin(np.pi*((t/9+v*.4)%1))))-np.abs(t)*.1,None); paint(P,on,flat('#d3b27b')*(1+.16*noise(6,1.6)[...,None]),.05)
    return P,dict(seed=23,light=1.20,sheen=(.18,.06))
# Treasure Map: an old chart, its coasts, soundings and a marked route
def compass(cx,cy,R):
    o='';o2=''
    for i in range(16):
        a=i*22.5; L=R*(1 if i%4==0 else .74 if i%2==0 else .5); w=R*(.13 if i%4==0 else .1 if i%2==0 else .06)
        o+=f'<g transform="translate({cx} {cy}) rotate({a})"><path d="M0 {-L}L{w} {-w*1.2}L0 0Z"/></g>'; o2+=f'<g transform="translate({cx} {cy}) rotate({a})"><path d="M0 {-L}L{-w} {-w*1.2}L0 0Z"/></g>'
    return o+stroke(o2+f'<circle cx="{cx}" cy="{cy}" r="{R*.58}"/><circle cx="{cx}" cy="{cy}" r="{R*.64}"/><circle cx="{cx}" cy="{cy}" r="{R*1.06}"/>',1.1)
def chart():
    P=Plate(); boards(P,al,0,6,'#3a2415',seed=51); d,a_=box(0,0,W,H)
    m,sd=sheet(P,34,32,W-68,H-66,'#ecd29b','#a06f35',z=9,seed=14,rag=9,curl=12,spots=26)
    f=fbm(61,230,5,g=.55)+.25*ss(.55,1,np.abs(X/W*2-1))+.1; lim=.42; land=f>lim; 
    P.F=np.where((m&land)[...,None],P.F*np.array((.93,.84,.66),np.float32),P.F); 
    gx=cv2.Sobel(f,cv2.CV_32F,1,0,ksize=5); gy=cv2.Sobel(f,cv2.CV_32F,0,1,ksize=5); gm=np.hypot(gx,gy)+1e-6; df=(f-lim)/gm*(128/1.0)/K*1.0
    coast=np.exp(-(df/1.1)**2); hatch=((np.sin(Y*np.pi*2/5)>.55)&(df<0)&(df>-13)).astype(np.float32)*.55; ech=sum(np.exp(-((df+q)/.7)**2)*.35 for q in (18,25,33))
    rh=svg(stroke(''.join(f'<path d="M{cx} {cy}L{cx+2600*math.cos(a)} {cy+2600*math.sin(a)}"/>' for cx,cy in ((206,1130),(900,560)) for a in np.arange(0,2*math.pi,math.pi/8)),.8))*.34
    ink(P,np.clip(coast*.85+hatch+ech+rh,0,1)*m*(~inwin(26)),'#5a3716',seed=3,wear=.3,bite=.4)
    ink(P,svg(stroke(rr(66,64,W-132,H-130)+rr(78,76,W-156,H-154),1.8))+((((np.floor((a_)/40))%2==0))&(d>67)&(d<76)&(X>66)&(X<W-66)&(Y>64)&(Y<H-66)).astype(np.float32)*.8,'#4b2d11',seed=4,wear=.35)
    clear=blur((svg(wanted(306,176,100,980))>.05).astype(np.float32),7); P.F=P.F*(1-.4*np.clip(clear,0,1)[...,None])+lin(hexc('#e9cf98'))*.4*np.clip(clear,0,1)[...,None]
    w_=svg(wanted(306,158,118,962)); ink(P,w_,'#3c200c',seed=5,wear=.5); 
    wm=svg(compass(CX,1190,178)); P.F=P.F*(1-wm[...,None]*.13)+lin(hexc('#5a2412'))*wm[...,None]*.13
    ink(P,svg(f'<g fill="none" stroke="#000" stroke-width="5" stroke-dasharray="14 11" stroke-linecap="round"><path d="M980 356C960 470 1000 560 976 680S996 860 978 950"/></g>'),'#a3261a',seed=7,wear=.3)
    ink(P,svg(stroke(f'<path d="M960 968L994 1002M994 968L960 1002"/>',9)),'#a3261a',seed=8,wear=.3)
    backing(P,'#8c6a3a','#2a1a0b',None,.05,g=guilloche(CX,CY,64,1.,1,90)); ink(P,svg(stroke(rr(x0-9,y0-9,w0+18,h0+18),8)+stroke(rr(x0-20,y0-20,w0+40,h0+40),1.8)),'#3c200c',seed=9,wear=.4)
    for a,b in ((64,60),(W-64,60),(64,H-62),(W-64,H-62)):
        e=np.hypot(X-a,Y-b); P.put(e<19,24+9*np.sqrt(np.clip(1-(e/19)**2,0,1)),'brass'); P.cut((e<12)&(e>9.5),2.5,1.)
    return P,dict(seed=24,light=1.16,sheen=(.18,.06))
# Sea King: living scales, pearl and silver
def scales(P,m,z,s,c1,c2,c3,foil=.5):
    sh=s*.5; R_=s*.60; ht=np.zeros((HH,WW),np.float32); done=np.zeros((HH,WW),bool); sid=np.zeros((HH,WW),np.float32)
    for o in (2,1,0):          # the row above always lies over the row below it
        row=np.floor(Y/sh)-o; off=(row%2)*s/2; n=np.floor((X-off)/s); cx=(n+.5)*s+off; u=(X-cx)/R_; v=(Y-row*sh)/(s*1.02); e=np.sqrt(u*u+v*v); on=(e<1)&~done
        ht=np.where(on,9-7.5*v+2.6*np.sqrt(np.clip(1-e*e,0,1))+1.0*np.exp(-((e-.90)/.045)**2)+.35*np.sin(np.arctan2(u,v+.35)*26)*ss(.95,.4,e),ht); sid=np.where(on,np.sin(row*12.9+n*78.2)*43758.5,sid); done|=on
    P.H=np.where(m,z+ht,P.H); q=np.clip(.5+.5*np.sin(X/210+Y/340+fbm(4,200,2)),0,1)[...,None]; k=(.82+.36*(sid-np.floor(sid)))[...,None]
    c=(lin(hexc(c1))*(1-q)+lin(hexc(c2))*q)*k; P.F=np.where(m[...,None],c,P.F); P.P=np.where(m[...,None],lin(hexc(c3)),P.P); P.M=np.where(m,1,P.M); P.G=np.where(m,1,P.G); P.R=np.where(m,foil,P.R)
def seaking():
    P=Plate(); scales(P,al,0,62,'#25b3a8','#3a6fc4','#02141c',.26); vg=np.clip(np.hypot((X-CX)/620,(Y-720)/900),0,1)[...,None]; P.F*=(1.0-.45*vg)
    d,a_=box(0,0,W,H); P.put(d<56,13+8*ss(0,12,d)*ss(56,44,d),'silver'); beads(P,d,a_,28,11,27,17,13,'pearl'); P.R=np.where(d<56,.35,P.R); bar(P,d,53,8,14,7,'silver')
    line(P,11,'silver',76,3,4,40)
    window(P,10,'#2fb7ad','#04202b','silver','pearl')
    header(P,10,'silver',306,166,116,964,25,26,under='black'); w_=svg(wanted(306,166,116,964))>.5; P.R=np.where(w_,.42,P.R)
    P.add(mask(mirror(vine(CX-60,108,180,[24,20,17,14,11],6,1))),10,11,4,'silver'); e=np.hypot(X-CX,Y-104); P.put(e<25,14+26*np.sqrt(np.clip(1-(e/25)**2,0,1)),'pearl'); P.put((e<33)&(e>24),22+6*np.sqrt(np.clip(1-((e-28.5)/4.5)**2,0,1)),'silver'); P.R=np.where(e<25,.5,P.R)
    for a,b in ((28,28),(W-28,28),(28,H-28),(W-28,H-28)): cutgem(P,a,b,24,24,24,'#35d6c4','silver')
    for a,b in ((x0-13,y0-13),(x0+w0+13,y0-13),(x0-13,y0+h0+13),(x0+w0+13,y0+h0+13)): cutgem(P,a,b,16,16,18,'#2b8fe0','silver')
    # a still place for the words
    q=ss(560,420,np.abs(X-CX))*ss(1010,1050,Y)*ss(1540,1470,Y)*.45; P.F*=(1-q)[...,None]; P.R*=(1-q)
    return P,dict(seed=25,light=1.10,warm=(.96,1.,1.03))
# Storm Front: slate cloud and lightning let into steel
def bolts(seed,runs):
    g=np.random.default_rng(seed); o=''
    def go(x1,y1,x2,y2,w,dep):
        nonlocal o; n=13; p=[(x1+(x2-x1)*i/n+(g.uniform(-1,1)*math.hypot(x2-x1,y2-y1)*.075 if 0<i<n else 0),y1+(y2-y1)*i/n+(g.uniform(-1,1)*math.hypot(x2-x1,y2-y1)*.075 if 0<i<n else 0)) for i in range(n+1)]
        o+=ribbon(p,[w*min(1,.15+i/2.5)*(1-.8*i/n) for i in range(n+1)])
        if dep:
            for i in (4,6,9,11): a=math.atan2(y2-y1,x2-x1)+g.choice([-1,1])*g.uniform(.45,.9); L=math.hypot(x2-x1,y2-y1)*g.uniform(.22,.42); go(*p[i],p[i][0]+math.cos(a)*L,p[i][1]+math.sin(a)*L,w*.5,dep-1)
    for r_ in runs: go(*r_,2)
    return o
def storm():
    P=Plate(); cl=fbm(7,170,6,1.5,1,.56); bil=np.abs(fbm(19,120,5,1.4,1,.6)); P.H=(cl*16-bil*20).astype(np.float32); t=np.clip(.5+cl*.55-bil*.7,0,1)[...,None]; paint(P,al,lin(hexc('#0f1620'))*(1-t)+lin(hexc('#5d6f86'))*t,.15)
    P.H=blur(P.H,1.5); m=(~inwin(34))*(~((Y>110)&(Y<320)&(X>100)&(X<980)))*svg(bolts(12,[(70,1010,330,1545,8),(1010,990,800,1540,8),(60,120,96,760,7),(1020,70,985,800,7),(330,1060,90,1420,5),(760,1080,1000,1400,5)])); gl=blur(m,13)*2.0+blur(m,40)*2.6; P.L+=m[...,None]*np.array((.9,.97,1.1),np.float32)*.9+gl[...,None]*np.array((.10,.22,.48),np.float32)
    d,a_=box(0,0,W,H); fm=d<54; P.H=np.where(fm,0,P.H); P.put(fm,10+9*ss(0,11,d)*ss(54,43,d),'gun',over=True); P.mat(fm,'gun',1.); bar(P,d,6,8,12,8,'steel'); bar(P,d,50,8,12,8,'steel'); P.L=np.where(fm[...,None],P.L*.25,P.L)
    zig=mask(stroke(''.join('<path d="M'+'L'.join(f'{a+dx*i*18+(6 if i%2 else -6)*(dy!=0):.1f} {b+dy*i*18+(6 if i%2 else -6)*(dx!=0):.1f}' for i in range(n))+'"/>' for a,b,dx,dy,n in ((46,28,1,0,56),(46,H-28,1,0,56),(28,46,0,1,83),(W-28,46,0,1,83))),5)); P.add(zig,20,5,2.5,'silver')
    for a,b in ((28,28),(W-28,28),(28,H-28),(W-28,H-28)): cutgem(P,a,b,22,22,22,'#4aa8ff','steel')
    window(P,8,'#4a7fc0','#050b14','steel','gun',bead=False); header(P,10,'silver',306,172,112,968,25,26,under='black')
    w_=svg(wanted(306,172,112,968)); P.L+=((blur(w_,16)-.0)*.55*(1-w_))[...,None]*np.array((.10,.25,.55),np.float32)*(~fm)[...,None]
    P.add(mask(star(CX,104,17,5,4)+mirror(f'<path d="M{CX-30} 102L{CX-330} 101V107L{CX-30} 106Z"/>')),10,7,4,'silver','ridge')
    q=ss(480,330,np.abs(X-CX))*ss(1010,1060,Y)*ss(1540,1470,Y)*.62; P.F*=(1-q)[...,None]; P.L*=(1-q)[...,None]; P.H=P.H*(1-q*.8)
    return P,dict(seed=26,light=1.10,warm=(.95,.99,1.05))
# Black Notice: matt black board, gold foil pressed flat into it
def black():
    P=Plate(); paint(P,al,flat('#17161a')*(1+.08*noise(3,1.0)[...,None]),.12); P.H+=noise(5,1.1)*.10+fbm(6,3,2)*.10
    def foil(sv,d_=1.6): m=svg(sv)>.5; dd=dt(m); P.H=np.where(m,P.H*.2-d_*np.clip(dd/1.2,0,1),P.H); P.mat(m,'gold',1.); P.H+=np.where(m,fbm(8,90,2)*1.6,0)
    ray=''.join(f'<path d="M{CX+40*math.cos(a)} {1560+40*math.sin(a)}L{CX+1400*math.cos(a)} {1560+1400*math.sin(a)}"/>' for a in np.linspace(-math.pi+.02,-.02,41))
    rm=svg(stroke(ray,1.1))*(Y>1020)*ss(1010,1120,Y)*ss(560,300,np.abs(X-CX)*0+np.abs(X-CX))*0; 
    step=lambda i,w:stroke(f'<path d="M{i+54} {i}H{W-i-54}V{i+27}H{W-i-27}V{i+54}H{W-i}V{H-i-54}H{W-i-27}V{H-i-27}H{W-i-54}V{H-i}H{i+54}V{H-i-27}H{i+27}V{H-i-54}H{i}V{i+54}H{i+27}V{i+27}H{i+54}Z"/>',w)
    foil(step(26,5)+step(40,1.6)+step(49,1.6))
    fan=''.join(f'<path d="M{CX+26*math.cos(a)} {122+26*math.sin(a)}L{CX+(74 if i%2==0 else 56)*math.cos(a)} {122+(74 if i%2==0 else 56)*math.sin(a)}"/>' for i,a in enumerate(np.linspace(-math.pi,0,15)))
    foil(stroke(fan,3)+f'<path d="M{CX-18} 122A18 18 0 0 1 {CX+18} 122Z"/>'+mirror(stroke(f'<path d="M{CX-92} 121H150M{CX-92} 113H190M{CX-92} 105H230"/>',2.2)))
    foil(wanted(308,152,126,954)); 
    i=inwin(); paint(P,i,flat('#0c0b0e'),.5); P.H=np.where(i,-2.,P.H)
    sun=''.join(f'<path d="M{CX} {CY}L{CX+900*math.cos(a)} {CY+900*math.sin(a)}L{CX+900*math.cos(a+.022)} {CY+900*math.sin(a+.022)}Z"/>' for a in np.linspace(0,2*math.pi,73)[:-1]); m=(svg(sun)>.5)&i; r_=np.hypot((X-CX)/w0*1.6,(Y-CY)/h0*1.6); P.mat(m,'bronze',1.,alpha=m*np.clip(r_*.75,.05,.8)); P.H+=np.where(m,1.,0)
    foil(stroke(rr(x0-5,y0-5,w0+10,h0+10),6)+stroke(rr(x0-17,y0-17,w0+34,h0+34),1.8)+four(stroke('<path d="M112 1400V1448H160M124 1400V1436H160" />',0.001)))
    return P,dict(seed=27,light=1.16,sheen=(.55,.2))
# Scorched: pulled out of the fire, still glowing at the edge
def scorch():
    P=Plate(); boards(P,al,0,7,'#1b1512',seed=71,grain=2.5); ck=np.abs(fbm(33,34,4,g=.6)); P.H-=2.5*np.exp(-(ck/.05)**2); P.L+=(np.exp(-(ck/.045)**2)*np.clip(fbm(35,120,2)+.1,0,1)*ss(150,20,np.minimum(np.minimum(X,W-X),np.minimum(Y,H-Y)))*0.9)[...,None]*np.array((.9,.22,.03),np.float32)
    m,d=sheet(P,40,38,W-80,H-78,'#dcb273','#6b3d17',z=8,seed=24,rag=26,curl=14,spots=18)
    holes=np.zeros((HH,WW),np.float32)+1e3
    for a,b,r_ in ((92,402,30),(1002,1060,36),(88,1330,24),(985,178,20),(1008,1100,20)): holes=np.minimum(holes,np.hypot(X-a,Y-b)-r_+fbm(44,16,3)*9)
    hm=holes<0; d=np.where(m,np.minimum(d,np.maximum(holes,0)),0); m2=m&~hm; bw=np.zeros_like(P.F)
    ch=ss(34,4,d+fbm(51,14,3)*7)[...,None]; br=ss(95,16,d+fbm(52,30,3)*14)[...,None]*.55; P.F=np.where(m[...,None],(P.F*(1-br)+lin(hexc('#3a1a08'))*br)*(1-ch)+lin(hexc('#0b0705'))*ch,P.F); P.F=np.where((m&hm)[...,None],lin(hexc('#070504')),P.F); P.H=np.where(m&hm,0,P.H)
    gl=np.exp(-((d-3.2)/2.6)**2)*m2*np.clip(.55+fbm(53,24,3)*.9,0,1.3); P.L+=gl[...,None]*np.array((1.25,.42,.06),np.float32)+blur(gl,9)[...,None]*np.array((.75,.20,.02),np.float32)*1.5
    ink(P,svg(wanted(306,160,122,958)+rr(140,112,800,2.4)+rr(140,118,800,1.2)),'#1f0f06',seed=5,wear=.45)
    backing(P,'#b0501c','#160603',None,.05,g=guilloche(CX,CY,64,1.,3,70),amt=.22); ink(P,svg(stroke(rr(x0-9,y0-9,w0+18,h0+18),8)+stroke(rr(x0-20,y0-20,w0+40,h0+40),1.8)),'#1f0f06',seed=9,wear=.4)
    return P,dict(seed=28,light=1.16,sheen=(.14,.05))
PL=dict(sail=sail,navy=navy,drift=drift,map=chart,seaking=seaking,storm=storm,black=black,scorch=scorch)
if __name__=='__main__':
    for n in sys.argv[1:] or PL: P,o=PL[n](); save(P.shade(**o),os.path.join(os.environ.get('OUT','.'),f'plate_{n}.webp'),84); print(n)
