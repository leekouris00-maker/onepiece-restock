# Fake camera for the Riftbound scanner test: a card with its name across the middle and "OGN • 030/298" bottom left
from PIL import Image, ImageDraw, ImageFont
W, H, FPS = 360, 640, 5
f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 15)
fn = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 16)
def card(num, name):
    im = Image.new('RGB', (W, H), (40, 40, 40)); d = ImageDraw.Draw(im)
    cw = 236; ch = int(cw * 88 / 63); x = (W - cw) // 2; y = 123
    d.rounded_rectangle([x, y, x + cw, y + ch], 12, fill=(245, 245, 240))
    d.rectangle([x + 8, y + 8, x + cw - 8, y + int(ch * 0.5)], fill=(120, 140, 170))      # artwork
    d.text((x + 14, y + int(ch * 0.55)), name, font=fn, fill=(10, 10, 10))
    d.text((x + 12, y + ch - 24), num, font=f, fill=(0, 0, 0))
    return im
blank = Image.new('RGB', (W, H), (40, 40, 40))
seq = [(blank, 6), (card('OGN 030/298', 'Jinx, Demolitionist'), 10), (blank, 4)]
frames = []
for im, sec in seq: frames += [im] * (sec * FPS)
with open('rb.y4m', 'wb') as o:
    o.write(f'YUV4MPEG2 W{W} H{H} F{FPS}:1 Ip A1:1 C420jpeg\n'.encode())
    for im in frames:
        yy, u, v = im.convert('YCbCr').split()
        o.write(b'FRAME\n'); o.write(yy.tobytes()); o.write(u.resize((W // 2, H // 2)).tobytes()); o.write(v.resize((W // 2, H // 2)).tobytes())
card('OGN 030/298', 'Jinx, Demolitionist').save('rb.png')
print(len(frames))
