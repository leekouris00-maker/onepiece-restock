from engine import *
import sys, os
x0,y0,w0,h0=WIN
CX=W/2; CY=y0+h0/2
LAQ=lambda a,b,c=None:None
def grad(top,bot,mid=None):        # a colour that changes from the middle of the sheet outwards (painted metal is never flat)
    r=np.clip(np.hypot((X-CX)/760,(Y-620)/1050),0,1)[...,None]; return lin(hexc(top))*(1-r)+lin(hexc(bot))*r
# the card's window: engine-turned enamel in the rank's colour, in a moulding
def window(P,z,inner,outer,mat,mat2,style='rays',bead=True,wide=26,rope_=False):
    d,al=box(x0-wide,y0-wide,w0+2*wide,h0+2*wide); m=(d>0)
    P.put(m,z+2,mat,over=True)
    bar(P,d,4,8,z+2,7,mat); 
    if rope_: rope(P,d,al,14,11,z+3,8,mat2,pitch=10)
    elif bead: beads(P,d,al,14,4.2,11,z+4,6,mat2)
    else: bar(P,d,14,8,z+2,4,mat2)
    bar(P,d,wide-3,6,z+2,6,mat)
    i=(X>x0)&(X<x0+w0)&(Y>y0)&(Y<y0+h0); r=np.hypot((X-CX)/w0*1.55,(Y-CY)/h0*1.35)[...,None]
    col=lin(hexc(inner))*(1-np.clip(r,0,1))+lin(hexc(outer))*np.clip(r,0,1)
    P.H=np.where(i,z-7.,P.H); paint(P,i,col,1.)
    g=guilloche(CX,CY,84,1.,7,34) if style=='rays' else guilloche(CX,CY,48,1.,60,15,.0) if style=='wave' else guilloche(CX,CY,90,1.,4,60,.004)
    R_=np.hypot(X-CX,Y-CY); P.H=np.where(i,P.H+g*1.05*np.clip(R_/190,.25,1),P.H)
    P.F=np.where(i[...,None],P.F*(1+.38*g[...,None]),P.F)
    return i
def header(P,z,mat,base=304,cap=168,x1=112,x2=968,bevel=9,h=15,under=None,rim=None,prof='ridge'):
    s=wanted(base,cap,x1,x2); m=svg(s); 
    if under is not None:       # a darker edge round each letter lifts it off the field
        d=dt(~(m>.5)); P.put((d<5)&(m<=.5),z+1.5,under)
    P.add(m>.5,z+2,h,bevel,mat,prof)
    return m>.5
def small(P,z,mat,t,y,fs,sp=3,h=3,font='PosterSC',x=CX): P.add(mask(TX(t,x+sp/2,y,fs,font,sp)),z,h,1.6,mat)
def gem(P,x,y,r,z,col,mat='gold',n=0):
    e=np.hypot(X-x,Y-y); P.put(e<r+5,z+6*np.sqrt(np.clip(1-((e-r)/5)**2,0,1))*(e>r-5)+(e<=r-5)*2,mat); m=e<r-1; P.put(m,z+2+r*.55*np.sqrt(np.clip(1-(e/r)**2,0,1)),None,over=True); paint(P,m,np.ones((HH,WW,1),np.float32)*lin(hexc(col)),1.6)
# facets for a cut stone
def cutgem(P,x,y,rx,ry,z,col,mat='gold',n=8):
    u=(X-x)/rx; v=(Y-y)/ry; e=np.hypot(u,v); t=np.arctan2(v,u); q=np.cos((t+np.pi/n)%(2*np.pi/n)-np.pi/n)*e; near=e<1.6
    P.put((e<1.22)&(e>.9),z+7*np.sqrt(np.clip(1-((e-1.06)/.16)**2,0,1)),mat); m=q<.97
    top=np.where(q<.55,1,1-(q-.55)/.42); P.put(m,z+3+top*min(rx,ry)*.5,None,over=True)
    f=(.75+.55*np.sin(np.floor((t+np.pi)/(2*np.pi/n))*2.4)+.25*(q<.55))[...,None]; paint(P,m,lin(hexc(col))*np.clip(f,.25,1.7),1.8)
def crown(P,x,y,s,z,mat,stone,stone2,velvet='#3a0d22'):
    g=lambda q:f'<g transform="translate({x} {y}) scale({s})">{q}</g>'
    # the cap inside, then five leaves standing on a jewelled band, with pearls between
    P.add(mask(g('<path d="M-132 44C-150 -60 -86 -116 0 -120C86 -116 150 -60 132 44Z"/>')),z,26,70*s,None); m=mask(g('<path d="M-132 44C-150 -60 -86 -116 0 -120C86 -116 150 -60 132 44Z"/>')); paint(P,m,np.ones((HH,WW,1),np.float32)*lin(hexc(velvet))*1.5,.25)
    for px,rot,k in ((-158,-20,.92),(158,20,.92),(-84,-9,.98),(84,9,.98),(0,0,1.22)):
        lf=f'<g transform="translate({px} {44-abs(px)*.06}) rotate({rot}) scale({k})"><path d="M-30 0C-26 -34 -14 -50 -15 -70C-34 -66 -44 -84 -33 -96C-24 -104 -12 -100 -10 -92C-16 -112 -8 -128 0 -136C8 -128 16 -112 10 -92C12 -100 24 -104 33 -96C44 -84 34 -66 15 -70C14 -50 26 -34 30 0Z"/></g>'
        P.add(mask(g(lf)),z+22,15,13*s,mat,'ridge')
    for px,py in ((-121,-6),(121,-6),(-43,-10),(43,-10)):
        P.add(mask(g(f'<path d="M{px-5} 44L{px-3} {py}H{px+3}L{px+5} 44Z"/>')),z+18,9,5*s,mat); e=np.hypot(X-x-px*s,Y-y-(py-12)*s)/(14*s); P.put(e<1,z+18+12*np.sqrt(np.clip(1-e*e,0,1)),'pearl')
    P.add(mask(g('<path d="M-178 30Q0 70 178 30L170 92Q0 134 -170 92Z"/>')),z+26,10,9*s,mat)
    for o in (0,54): P.add(mask(g(f'<path d="M-177 {34+o}Q0 {75+o} 177 {34+o}" fill="none" stroke="#000" stroke-width="10"/>')),z+34,6,5*s,mat)
    for px,py,c in ((-122,70,stone2),(-62,80,stone),(0,84,stone2),(62,80,stone),(122,70,stone2)): cutgem(P,x+px*s,y+py*s,17*s if px else 21*s,13*s if px else 15*s,z+36,c,mat)
# a run of scrollwork from the middle out to a corner (drawn to the left, then mirrored)
def frieze(y,x1,x2,s=1.,n=3,up=1):
    o='';L=(x1-x2)/n
    for i in range(n):
        x=x1-i*L; f=up*(1 if i%2 else -1); o+=scroll(x,y+f*6*s,180+f*8,L*1.28,1.0,3*s,4.2*s,1.15,-f)+leaf(x-L*.34,y+f*3*s,180+f*42,30*s,8*s)+leaf(x-L*.62,y-f*2*s,180-f*36,24*s,7*s)
    return o
def corner(s=1.):  # top left: two scrolls off a leaf, for the corner of a field
    return ''.join((leaf(4,4,45,62*s,13*s),leaf(6,6,18,46*s,10*s),leaf(6,6,72,46*s,10*s),scroll(20*s,10*s,8,120*s,1.05,3*s,4.6*s,1.2,1),scroll(10*s,20*s,82,120*s,1.05,3*s,4.6*s,1.2,-1),scroll(34*s,26*s,20,64*s,1.1,2.4*s,3.6*s,1.2,-1),scroll(26*s,34*s,70,64*s,1.1,2.4*s,3.6*s,1.2,1)))
def frame(P,mat,mat2=None,M=58,kind='rope',z=0):
    mat2=mat2 or mat; d,al=box(0,0,W,H); P.put(d<M,z+4+10*ss(M,M*.45,d)-8*ss(10,0,d),mat)
    bar(P,d,6,10,z+2,9,mat); bar(P,d,M-5,9,z+2,10,mat)
    if kind=='rope': rope(P,d,al,M*.42,17,z+9,12,mat2,pitch=15)
    elif kind=='bead': beads(P,d,al,M*.42,6.5,17,z+11,10,mat2)
    elif kind=='leaf':
        c=M*.43; pitch=26; u=(al/pitch)%1-.5; w=np.abs(d-c)/13; lobe=np.clip(1-(np.abs(u)*2)**1.6-w**1.8,0,1); P.put((lobe>0),z+8+13*lobe**.55-2.4*np.exp(-(u*pitch/1.3)**2),mat2)
    return d,al
def line(P,z,mat,ins,w=2.4,h=2.5,r=34,shape=notch): 
    a=shape(ins,ins,W-2*ins,H-2*ins,r); P.add(mask(f'<g fill="none" stroke="#000" stroke-width="{w}">{a}</g>'),z,h,w/2,mat)
# 1  Rookie: a notice nailed to a jetty
def rookie():
    P=Plate(); al=np.ones((HH,WW),bool); boards(P,al,0,8,'#5a3f28',seed=11); 
    for y in (70,300,660,1010,1300,1500):
        for x in (20,W-20): nail(P,x,y,7,1)
    m,d=sheet(P,44,40,W-88,H-84,'#e9d3a2','#a87c44',z=9,seed=4,rag=8,curl=9)
    i=svg(f'{TX("OneMate  ·  Collectors’ Register",CX,112,29,"PosterSC",2.6)}{rr(118,134,844,2.4)}{rr(118,140,844,1.2)}{wanted(306,148,112,968)}<g fill="none" stroke="#000"><rect x="{x0-14}" y="{y0-14}" width="{w0+28}" height="{h0+28}" stroke-width="7"/><rect x="{x0-24}" y="{y0-24}" width="{w0+48}" height="{h0+48}" stroke-width="1.8"/></g>')
    ink(P,i,'#2c1a0c',seed=5,wear=.55)
    i=(X>x0)&(X<x0+w0)&(Y>y0)&(Y<y0+h0); g=guilloche(CX,CY,84,1.,2,80); r_=np.clip(np.hypot((X-CX)/w0*1.5,(Y-CY)/h0*1.3),0,1)[...,None]
    paint(P,i,(lin(hexc('#8a6238'))*(1-r_)+lin(hexc('#2c1a0d'))*r_)*(1+.16*g[...,None]+.10*fbm(77,5,3)[...,None]),.05); P.H=np.where(i,P.H-.9,P.H)
    for x,y in ((CX,62),(78,1486),(W-78,1486)): nail(P,x,y,13,13,'copper')
    return P,dict(seed=2,light=1.13,sheen=(.16,.06))
# 2  Supernova: bolted iron, brass letters, a blue star field
def supernova():
    P=Plate(); al=np.ones((HH,WW),bool); P.mat(al,'gun',.3); P.H+=hammered(3,20,.8); P.F*=(.95+.25*fbm(9,70,3))[...,None]
    d,a_=box(0,0,W,H); P.put(d<60,6+6*ss(0,7,d)*ss(60,53,d),'iron',.5); bar(P,d,57,6,7,8,'brass')
    for k in range(-8,9):
        for x in (29,W-29): nail(P,x,H/2+k*90,10,13,'steel')
        if abs(k)<6:
            for y in (29,H-29): nail(P,CX+k*92,y,10,13,'steel')
    for a,b in ((29,29),(W-29,29),(29,H-29),(W-29,H-29)):
        e=np.hypot(X-a,Y-b); P.put(e<25,14+5*ss(25,20,e),'iron'); P.add(mask(star(a,b,20,7,4)+star(a,b,13,5,4,-45)),18,9,7,'brass','ridge')
    line(P,2,'brass',78,2.6,3,30)
    window(P,3,'#2f6ea8','#081627','iron','brass',bead=True)
    g=np.random.default_rng(5)
    for _ in range(150):       # small stars in the enamel
        a,b=g.uniform(x0+8,x0+w0-8),g.uniform(y0+8,y0+h0-8); s=g.uniform(.5,1.7); P.L+=(np.exp(-(np.hypot(X-a,Y-b)/s)**2)*.5)[...,None]*np.array((.8,.9,1.))
    header(P,3,'brass',306,168,118,962,25,24,under='black')
    P.add(mask(star(CX,104,23,6,4)+star(CX,104,13,5,4,-45)+mirror(f'<path d="M{CX-36} 102L{CX-320} 101V107L{CX-36} 106Z"/>'+star(CX-340,104,9,3.4,4))),2,8,5,'brass','ridge')
    for a,b in ((x0-13,y0-13),(x0+w0+13,y0-13),(x0-13,y0+h0+13),(x0+w0+13,y0+h0+13)): nail(P,a,b,13,10,'brass')
    return P,dict(seed=3,light=1.14,lump=.45)
# 3  Worst Generation: brushed steel, the letters cut out of it and filled
def worstgen():
    P=Plate(); al=np.ones((HH,WW),bool); P.mat(al,'steel',.8); P.H+=brushed(4,'x',.17); P.F*=((.80+.08*fbm(9,160,2))*(1+.42*ss(900,1500,Y)))[...,None]
    d,a_=box(0,0,W,H); P.put(d<56,5+9*ss(0,12,d)*ss(56,44,d),'steel',1.); bar(P,d,28,7,12,5,'gun'); P.cut((d>58)&(d<61),3,1.)
    for x in (28,W-28):
        for y in np.linspace(28,H-28,9): 
            e=np.hypot(X-x,Y-y); P.put(e<15,16+5*ss(15,11,e),'steel'); hx=mask(poly6(x,y,8.5)); P.cut(hx,7,1.2,.9)
    for x in np.linspace(28,W-28,6)[1:-1]:
        for y in (28,H-28):
            e=np.hypot(X-x,Y-y); P.put(e<15,16+5*ss(15,11,e),'steel'); hx=mask(poly6(x,y,8.5)); P.cut(hx,7,1.2,.9)
    def fill(sv,dep=5.,col='#101c2c'): m=svg(sv)>.5; dd=dt(m); P.H=np.where(m,P.H-dep*np.clip(dd/2.2,0,1),P.H); paint(P,m&(dd>1.1),flat(col)*(1+.25*fbm(8,40,2)[...,None]),1.2)
    fill(wanted(306,172,112,968)); fill(mirror(f'<path d="M{CX-52} 104L{CX-400} 101V107Z"/>')+star(CX,104,20,8,6))
    o=dt(~mask(wanted(306,172,112,968))); P.put((o>0)&(o<2.2),2.4,'silver')
    window(P,3,'#5f7f9c','#0c151e','steel','gun',bead=False)
    for s_ in (1,-1): pass
    return P,dict(seed=4,light=1.10,warm=(.95,.99,1.05),lump=.12,sheen=(.34,.26))
def poly6(x,y,r): return '<path d="M'+'L'.join(f'{x+r*math.cos(i*math.pi/3):.2f} {y+r*math.sin(i*math.pi/3):.2f}' for i in range(6))+'Z"/>'
# 4  Warlord: navy lacquer and gold rope
def warlord():
    P=Plate(); al=np.ones((HH,WW),bool); paint(P,al,grad('#1f4a86','#061228'),1.)
    g=guilloche(CX,CY,180,1.,10,60); P.H+=g*.30; P.F*=(1+.17*g[...,None])
    frame(P,'gold','gold',58,'rope'); line(P,0,'gold',76,3,4,38)
    window(P,3,'#2f6fbe','#06142b','gold','gold',rope_=True)
    header(P,2,'gold',306,156,122,958,25,25,under='black')
    P.add(mask(mirror(vine(CX-64,110,180,[25,22,19,16,13],6,1))),1,10,4,'gold')
    P.add(mask(f'<g transform="translate({CX} 104) scale(.62)">{ANCHOR}</g>'),3,13,7,'gold','ridge')
    P.add(mask(four(cornervine(92,92,.9,5.5)))&(Y>1200),1,10,4,'gold')
    for a,b in ((29,29),(W-29,29),(29,H-29),(W-29,H-29)):
        e=np.hypot(X-a,Y-b); P.put(e<27,22+6*ss(27,21,e)-5*ss(20,15,e),'gold'); paint(P,e<16,flat('#123a78'),1.3); P.add(mask(star(a,b,14,5.6)),24,7,5,'gold','ridge')
    return P,dict(seed=5,light=1.10)
# 5  Emperor: crimson lacquer, black and gold
def emperor():
    P=Plate(); al=np.ones((HH,WW),bool); paint(P,al,grad('#8e1420','#1f0206'),1.)
    g=guilloche(CX,CY,180,1.,10,60); P.H+=g*.32; P.F*=(1+.18*g[...,None])
    d,a_=box(0,0,W,H); P.put(d<62,6+8*ss(0,12,d)*ss(62,50,d),None); paint(P,d<62,flat('#141012'),1.4)
    bar(P,d,5,9,6,10,'gold'); bar(P,d,57,9,6,10,'gold'); rope(P,d,a_,31,13,13,9,'gold',pitch=13)
    line(P,0,'gold',78,3.2,4,42); line(P,0,'gold',89,1.6,2.5,38)
    window(P,3,'#d3303a','#2a0308','gold','pale')
    header(P,2,'gold',308,152,124,956,25,26,under='black')
    # a sun rising over the title
    P.add(mask(''.join(f'<g transform="rotate({a} {CX} 120)"><path d="M{CX-5.5} 92L{CX} {38 if i%2==0 else 56}L{CX+5.5} 92Z"/></g>' for i,a in enumerate(range(-90,91,15)))),12,9,5,'gold','ridge')
    P.add(mask(mirror(vine(CX-96,118,180,[25,22,19,16,13,10],6,1))),1,11,4,'gold')
    cutgem(P,CX,112,30,26,20,'#e02840'); 
    P.add(mask(four(cornervine(100,100,.92,5.5)))&(Y>1200),1,11,4,'gold')
    for a,b in ((31,31),(W-31,31),(31,H-31),(W-31,H-31)): cutgem(P,a,b,23,23,22,'#d01c34')
    for a,b in ((x0-13,y0-13),(x0+w0+13,y0-13),(x0-13,y0+h0+13),(x0+w0+13,y0+h0+13)): cutgem(P,a,b,15,15,11,'#1a1416')
    return P,dict(seed=6,light=1.10)
# 6  Pirate King: midnight and gold, a crown and cut stones
def king():
    P=Plate(); f=np.ones((HH,WW),bool)
    paint(P,f,grad('#3a2a86','#0b0820'),1.)
    # the field: lacquer over fine engine turning, so it glows where the light rakes it
    g=guilloche(CX,CY,180,1.,10,60); P.H+=g*.34; P.F*=(1+.20*g[...,None])
    d,al=frame(P,'gold','pale',60,'rope')
    line(P,0,'gold',76,3.2,4,40); line(P,0,'gold',87,1.6,2.5,36)
    window(P,3,'#8a55f0','#170a3a','gold','pale')
    header(P,2,'gold',310,150,124,956,25,27,under='black')
    P.add(mask(mirror(vine(CX-128,116,180,[24,21,18,15,12,9],6,1))),1,11,4,'gold')
    P.add(mask(four(cornervine(98,98,.92,5.5)))&(Y>1200),1,11,4,'gold')
    crown(P,CX,88,.56,34,'gold','#d3203f','#3a7bff')
    for a,b in ((x0-13,y0-13),(x0+w0+13,y0-13),(x0-13,y0+h0+13),(x0+w0+13,y0+h0+13)): cutgem(P,a,b,18,18,12,'#9a6cff')
    for a,b in ((30,30),(W-30,30),(30,H-30),(W-30,H-30)): cutgem(P,a,b,24,24,24,'#e0264a')
    for a,b in ((30,H*.5),(W-30,H*.5)): cutgem(P,a,b,17,27,24,'#3f7bff')
    P.R=P.M*ss(.55,.7,P.F[...,0])*.20
    return P,dict(seed=6,light=1.10)
PL=dict(rookie=rookie,supernova=supernova,worstgen=worstgen,warlord=warlord,emperor=emperor,king=king)
if __name__=='__main__':
    for n in sys.argv[1:] or PL:
        P,o=PL[n](); save(P.shade(**o),os.path.join(os.environ.get('OUT','.'),f'plate_{n}.webp'),84); print(n)
