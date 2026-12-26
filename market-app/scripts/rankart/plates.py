from relief import *
import sys
W,H,k=844,132,3
D=dict(rookie=('Rookie','I','copper','copper',(.075,.035,.02)),supernova=('Supernova','II','iron','brass',(.055,.085,.13)),worstgen=('Worst Generation','III','steel','steel',(.045,.085,.14)),warlord=('Warlord','IV','gold','pale',(.035,.10,.24)),emperor=('Emperor','V','gold','pale',(.42,.018,.035)),king=('Pirate King','VI','gold','pale',(.07,.06,.34)))
M=lambda s:mask(s,W*k,H*k,f'0 0 {W} {H}')
def go(i):
    name,n,mt,tx,en=D[i]; R=Relief(W*k,H*k,k); N=list(D).index(i)+1
    y,x=np.mgrid[0:H*k,0:W*k].astype(np.float32)/k
    m=M('<path d="M24 3H820C820 14 830 24 841 24V108C830 108 820 118 820 129H24C24 118 14 108 3 108V24C14 24 24 14 24 3Z"/>')
    R.add(m,0,12,6,mt); d=dt(m,k); hor=(np.minimum(y,H-y)<np.minimum(x,W-x)); u=(np.where(hor,x,y)/11+ (d-11)/12*.42)%1; v=(d-11)/6; b=np.abs(v)<1
    R.put(b,(9+9*np.sqrt(np.clip(1-v*v,0,1))*(.45+.55*np.abs(np.sin(np.pi*u))**.55)).astype(np.float32),mt)
    f=d>19; R.add(f,3,1.5,2,en or mt,replace=True)
    if not en: R.T[f]=.42

    t=lambda s,X,Y,fs,sp=0,an='start':f'<text x="{X}" y="{Y}" font-family="IM FELL English SC" font-size="{fs}" letter-spacing="{sp}" text-anchor="{an}">{s}</text>'
    fs=60; R.add(M(t(name,238,103,fs,2)),4,9,3.0,tx); R.add(M(t(f'Rank {n} of VI',240,50,25,1.5)),4,5,1.6,tx)
    for j in range(N): R.add(M(poly(5,12.5,5.2,-90,790-j*30,43)),4,9,5,tx,'ridge')
    img=R.shade(seed=N,dome=.10); save(img,f'plate_{i}.webp',(W*2,H*2),94)
from multiprocessing import Pool
with Pool(2) as p: p.map(go,list(D))
