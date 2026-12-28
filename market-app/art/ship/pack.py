# Turns the renders into the app's pictures: a hero that fades out at its edges, and a small opaque one for tiles.
import sys
from PIL import Image
import numpy as np
R,O=sys.argv[1],sys.argv[2]
for l in('navy','canvas','black','crimson'):
    im=Image.open(f'{R}/F_s_{l}.png').convert('RGB'); im.resize((560,420),Image.LANCZOS).save(f'{O}/{l}_s.webp',quality=80,method=6)
    w,h=im.size; ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
    x=np.linspace(0,1,w)[None,:]; y=np.linspace(0,1,h)[:,None]
    a=ss(0,.17,x)*ss(0,.13,1-x)*ss(0,.34,y)**.8*ss(0,.2,1-y)
    im.putalpha(Image.fromarray((a*255).astype('uint8'))); im.save(f'{O}/{l}.webp',quality=84,method=6)
