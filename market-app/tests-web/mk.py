from PIL import Image, ImageDraw, ImageFont
W,H=360,640; FPS=5
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 17)
fn=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 14)
def card(num, name):
    im=Image.new('RGB',(W,H),(40,40,40)); d=ImageDraw.Draw(im)
    cw=236; ch=int(cw*88/63); x=(W-cw)//2; y=123
    d.rounded_rectangle([x,y,x+cw,y+ch],12,fill=(245,245,240))
    d.text((x+12, y+ch-48), name, font=fn, fill=(10,10,10))
    tw=d.textlength(num, font=f); d.text((x+cw-tw-12, y+ch-26), num, font=f, fill=(0,0,0))
    return im
blank=Image.new('RGB',(W,H),(40,40,40))
seq=[(blank,8),(card('OP10-004','Card A'),4),(blank,4),(card('OP10-011','Tony Tony.Chopper'),4),(blank,4)]
frames=[]
for im,sec in seq: frames += [im]*(sec*FPS)
with open('cards.y4m','wb') as o:
    o.write(f'YUV4MPEG2 W{W} H{H} F{FPS}:1 Ip A1:1 C420jpeg\n'.encode())
    for im in frames:
        y,u,v=im.convert('YCbCr').split()
        o.write(b'FRAME\n'); o.write(y.tobytes()); o.write(u.resize((W//2,H//2)).tobytes()); o.write(v.resize((W//2,H//2)).tobytes())
print(len(frames))
