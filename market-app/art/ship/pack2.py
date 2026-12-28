# Packs the ship cut-outs, the empty sea and the gilt frame. Prints the sizes src/shipart.jsx needs.
import sys, numpy as np
from PIL import Image
R,O=sys.argv[1],sys.argv[2]
for l in('navy','canvas','black','crimson'):
    Image.open(f'{R}/C_{l}.png').convert('RGBA').resize((800,600),Image.LANCZOS).save(f'{O}/{l}_cut.webp',quality=82,method=6)
s=Image.open(f'{R}/C_sea.png').convert('RGBA'); a=np.array(s.getchannel('A')); top=int(np.argmax(a.mean(1)>5)); s=s.crop((0,top,s.width,s.height)); s=s.resize((1080,round(1080*s.height/s.width)),Image.LANCZOS)
s.save(f'{O}/sea.webp',quality=80,method=6); print('SEA_ASP',round(s.height/s.width,4))
f=s.crop((0,int(s.height*.55),1080,s.height)).transpose(Image.FLIP_LEFT_RIGHT); h=f.height; m=(np.clip(np.linspace(0,1,h)/.55,0,1)**1.3*255).astype('uint8'); al=np.repeat(m[:,None],1080,1)
f.putalpha(Image.fromarray(np.minimum(al,np.array(f.getchannel('A'))))); f.save(f'{O}/sea_front.webp',quality=80,method=6); print('FRONT_ASP',round(h/1080,4))
fr=Image.open(f'{R}/C_frame.png').convert('RGBA'); fr=fr.crop(fr.getchannel('A').point(lambda v:255 if v>10 else 0).getbbox()); A=np.array(fr.getchannel('A')); W,H=fr.size; cy,cx=H//2-20,W//2
l=cx-np.argmax(A[cy,cx::-1]>128); r=cx+np.argmax(A[cy,cx:]>128); t=cy-np.argmax(A[cy::-1,cx]>128); b=cy+np.argmax(A[cy:,cx+W//5]>128)
fr=fr.resize((420,round(420*H/W)),Image.LANCZOS); fr.save(f'{O}/frame.webp',quality=88,method=6); print('FRAME_ASP',round(H/W,4),'FRAME_WIN',[round(float(v),4) for v in((l-2)/W,(t-2)/H,(r-l+4)/W,(b-t+4)/H)])
