from relief import *
import sys
def rookie():
    R=Relief(); c='copper'
    R.add(RR<405,0,30,14,c); rope(R,392,62,22,30,c,46); ring(R,346,12,24,14,c)
    R.add(RR<338,8,2,6,c,replace=True); R.T[RR<338]=.42
    waves(R,652,4,10,c,330,48,13)
    R.add(mask('<path d="M262 560Q500 640 742 540C722 640 668 692 604 694H404C334 690 290 640 262 560Z"/>'),12,36,60,c)
    R.cut(mask('<path d="M290 606Q500 668 718 590M318 640Q500 690 694 628" fill="none" stroke="#000" stroke-width="6"/>'),7,3)
    R.add(mask('<path d="M492 214H508V584H492Z"/>'),14,20,8,c)
    R.add(mask('<path d="M482 236C468 360 400 480 310 556C376 566 436 566 482 560Z"/>'),12,30,60,c); R.add(mask('<path d="M520 268C600 340 668 450 690 556C632 566 570 566 520 560Z"/>'),12,30,60,c)
    R.cut(mask('<path d="M330 506Q410 520 482 508M392 418Q440 432 482 424M520 412Q570 426 618 412M520 500Q600 516 672 500" fill="none" stroke="#000" stroke-width="6"/>'),5,3)
    R.add(mask('<path d="M508 196L590 216L508 244Z"/>'),16,14,12,c)
    return R
def supernova():
    R=Relief()
    R.add(mask(poly(8,488,250)),-20,54,70,'iron','ridge'); R.add(mask(poly(8,430,262,-67.5)),-16,40,60,'iron','ridge')
    R.add(RR<356,0,34,16,'iron'); rope(R,338,44,26,24,'iron',44); 
    R.add(RR<304,10,2,6,(.055,.085,.13),replace=True)
    ray=(np.abs(((TH*32/(2*np.pi))%1)-.5)*3.0); R.H[RR<298]+=ray[RR<298]
    waves(R,640,4,14,'iron',296,42,11)
    R.add(mask(poly(4,206,58,-45)),16,30,34,'copper','ridge'); R.add(mask(poly(4,292,62)),20,46,40,'brass','ridge')
    R.add(RR<34,58,16,34,'brass',replace=True)
    beads(R,370,0+8,0.1,0,0,'iron')
    return R
def worstgen():
    R=Relief()
    cutlass(R,148,852,45,1.05,-14,'steel','brass',1,2.0); cutlass(R,852,852,-45,1.05,-10,'steel','brass',-1,2.0)
    R.add(RR<352,0,32,14,'iron'); 
    # chain
    n=22; 
    for k in range(n):
        a=k*360/n; t=f'rotate({a} 500 500) translate(500 172)'
        if k%2: R.add(mask(T('<path d="M-36 -8H36A8 8 0 0 1 36 8H-36A8 8 0 0 1 -36 -8Z"/>',t)),34,16,9,'steel')
        else: R.add(mask(T('<rect x="-46" y="-19" width="92" height="38" rx="19" fill="none" stroke="#000" stroke-width="14"/>',t)),26,18,7,'steel')
    R.add(RR<292,8,2,6,(.045,.085,.14),replace=True); ring(R,292,14,20,16,'steel')
    ray=(np.abs(((TH*36/(2*np.pi))%1)-.5)*2.4); R.H[RR<284]+=ray[RR<284]
    sk=lambda d:mask(T(f'<path d="{d}"/>','translate(500 492) scale(4.0) translate(-100 -98)'))
    R.add(sk('M100 48C72 48 55 68 55 92C55 107 61 116 70 121L74 127V143C75 151 82 155 100 155C118 155 125 151 126 143V127L130 121C139 116 145 107 145 92C145 68 128 48 100 48Z'),14,66,150,'steel')
    R.cut(sk('M79 87C89 86 95 93 95 101C95 109 88 114 80 113C72 112 67 107 67 100C67 93 71 88 79 87Z M121 87C111 86 105 93 105 101C105 109 112 114 120 113C128 112 133 107 133 100C133 93 129 88 121 87Z'),52,26)
    R.cut(sk('M100 107C97 112 94 118 95 121C97 123 99 121 100 119C101 121 103 123 105 121C106 118 103 112 100 107Z'),32,9)
    R.cut(mask('<path d="M404 640Q500 664 596 640M438 606V690M469 612V702M500 614V706M531 612V702M562 606V690" fill="none" stroke="#000" stroke-width="8"/>'),16,4)
    R.cut(mask('<path d="M566 300L548 342L570 368L552 404" fill="none" stroke="#000" stroke-width="7"/>'),9,3)
    return R
SH=lambda s:T('<path d="M500 118C590 176 690 190 790 172C812 470 742 726 500 878C258 726 188 470 210 172C310 190 410 176 500 118Z"/>',f'translate(500 490) scale({s}) translate(-500 -490)')
ANCHOR='<path d="M500 372V700" fill="none" stroke="#000" stroke-width="34"/><path d="M400 408H600" fill="none" stroke="#000" stroke-width="28" stroke-linecap="round"/><path d="M356 566C366 668 436 714 500 722C564 714 634 668 644 566" fill="none" stroke="#000" stroke-width="34"/><path d="M356 520L410 606L312 612Z"/><path d="M644 520L690 612L590 606Z"/><circle cx="500" cy="330" r="37" fill="none" stroke="#000" stroke-width="21"/><circle cx="394" cy="408" r="20"/><circle cx="606" cy="408" r="20"/>'
def warlord():
    R=Relief()
    cutlass(R,164,846,41,1.08,-30,'steel','gold',1,1.96); cutlass(R,836,846,-41,1.08,-26,'steel','gold',-1,1.96)
    m=mask(SH(.88)); R.add(m,0,40,18,'gold')
    d=dt(m); u=((xx-yy)/K/26)%1; v=(d-30)/14; b=np.abs(v)<1; R.put(b,(30+22*np.sqrt(np.clip(1-v*v,0,1))*(.5+.5*np.abs(np.sin(np.pi*u))**.6)).astype(np.float32),'gold')
    f=d>56; R.add(f,12,2,6,(.035,.10,.24),replace=True); R.add((d>50)&(d<60),24,14,5,'gold')
    ang=np.arctan2(Y-20,X); ray=np.abs(((ang*40/(2*np.pi))%1)-.5)*3; R.H[f&(d>62)]+=ray[f&(d>62)]
    # rope fouled round the shank
    R.add(mask('<path d="M446 470C480 440 560 470 556 512C552 552 440 540 444 590C450 632 540 622 560 606" fill="none" stroke="#000" stroke-width="15" stroke-linecap="round"/>'),40,18,8,'pale')
    R.add(mask(T(ANCHOR,'translate(500 520) scale(1.0) translate(-500 -520)')),22,38,17,'pale')
    R.add(mask(poly(5,38,16,-90,500,240)),24,20,16,'pale','ridge')
    return R
TRI='<path d="M488 380H512V760H488Z"/><path d="M500 236L540 330H514V400H486V330H460Z"/><path d="M372 300L414 380L392 376C394 432 430 458 486 460H514C570 458 606 432 608 376L586 380L628 300L650 392L632 384C632 460 580 494 514 494H486C420 494 368 460 368 384L350 392Z"/><path d="M462 512H538V532H462Z"/><path d="M500 800L480 752H520Z"/>'
def star_order(R,n,r1,r2,z,mat,b=318):
    N=n*5
    for i in range(N):
        a=i*360/N; k=i%5; L=[r1,r2+.5*(r1-r2),r2,r2,r2+.5*(r1-r2)][k]
        w=math.pi*b/N*1.12; R.add(mask(T(f'<path d="M0 0L-{w:.1f} -{b}L0 -{L:.1f}L{w:.1f} -{b}Z"/>',f'translate(500 500) rotate({a})')),z+(6 if k==0 else 3 if k in(1,4) else 0),30,w,mat,'ridge')
def emperor():
    R=Relief()
    star_order(R,8,494,392,-30,'gold')
    R.add(RR<330,0,34,14,'gold'); rope(R,314,38,28,22,'gold',46)
    R.add(RR<286,10,2,6,(.42,.018,.035),replace=True); ring(R,284,12,20,14,'gold')
    ray=np.abs(((TH*44/(2*np.pi))%1)-.5)*3; R.H[RR<276]+=ray[RR<276]
    laurel(R,212,12,136,9,.62,14,'gold')
    R.add(mask(T(TRI,'translate(500 545) scale(.80) translate(-500 -520)')),24,36,13,'pale')
    crown(R,500,190,.84,40,'pale',(.55,.02,.05))
    return R
def king():
    R=Relief()
    star_order(R,8,470,404,-44,'pale',330)
    for i in range(8):
        t=f'rotate({i*45+22.5} 500 500)'
        R.add(mask(T('<path d="M484 190H516V500H484Z"/>',t)),6,24,16,'gold')
        R.add(mask(T('<path d="M482 150C470 110 474 62 486 34C492 20 508 20 514 34C526 62 530 110 518 150Z"/>',t)),0,44,28,'gold'); R.add(mask(T('<rect x="470" y="140" width="60" height="18" rx="8"/>',t)),16,30,9,'gold')
    m=(RR>232)&(RR<338); R.add(m,4,40,16,'gold'); rope(R,326,30,30,20,'gold',60); ring(R,240,18,34,16,'gold')
    b=(RR>258)&(RR<306); R.add(b,34,2,5,(.05,.09,.36),replace=True); beads(R,282,16,13,36,16,'pale')
    R.add(RR<206,2,24,12,'gold'); R.add(RR<186,12,2,6,(.07,.06,.34),replace=True)
    ray=np.abs(((TH*32/(2*np.pi))%1)-.5)*3; R.H[RR<182]+=ray[RR<182]
    R.add(mask(poly(4,126,34,-45)),16,30,24,'gold','ridge'); R.add(mask(poly(4,184,40)),20,42,28,'pale','ridge'); R.add(RR<24,56,16,24,(.60,.03,.10))
    laurel(R,424,7,84,9,1.0,-2,'gold')
    crown(R,500,196,.98,48,'pale',(.10,.16,.62))
    return R
if __name__=='__main__':
    from multiprocessing import Pool
    ids=sys.argv[1:] or ['rookie','supernova','worstgen','warlord','emperor','king']
    def go(i): save(globals()[i]().shade(),f'{i}.webp',(600,600))
    with Pool(2) as p: p.map(go,ids)
