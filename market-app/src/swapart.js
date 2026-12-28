// The shared picture of a finished swap (28 Dec 2026), drawn on a canvas on the phone. See src/swapscene.jsx.
import { Asset } from 'expo-asset';
import { loadCardPicture, loadPosterFonts } from './posterart';
import { CUT, CUT_ASP, FRONT_ASP, SEA, SEA_ASP, SEA_FRONT } from './shipart';

export const SWAP_W = 1080, SWAP_H = 1350;
const own = src => loadCardPicture([Asset.fromModule(src).uri]).then(x => x.img);
export async function swapPictures(a, b, got, gave, urlsOf) {
  const card = async x => { const p = await loadCardPicture(urlsOf(x)); return p.clean ? p.img : null; };      // a picture we may not copy is left as a plain card
  const [mineShip, theirShip, sea, front, gotPics, gavePics] = await Promise.all([own(CUT[a] || CUT.navy), own(CUT[b] || CUT.navy), own(SEA), own(SEA_FRONT), Promise.all(got.slice(0, 3).map(card)), Promise.all(gave.slice(0, 3).map(card)), loadPosterFonts()]);
  return { mineShip, theirShip, sea, front, gotPics, gavePics };
}
const count = xs => xs.reduce((n, x) => n + (Number(x.qty) || 1), 0);
export function paintSwap(cv, p) {
  cv.width = SWAP_W; cv.height = SWAP_H;
  const g = cv.getContext('2d'), W = SWAP_W, serif = '"PosterSC", Georgia, serif', sans = 'Geist_500Medium, Geist, system-ui, sans-serif';
  const sky = g.createLinearGradient(0, 0, 0, 760); sky.addColorStop(0, '#060b11'); sky.addColorStop(1, '#1d3340'); g.fillStyle = sky; g.fillRect(0, 0, W, SWAP_H);
  g.fillStyle = 'rgba(255,255,255,0.7)'; let s = 11; for (let i = 0; i < 70; i++) { s = (s * 16807) % 2147483647; const x = s % W; s = (s * 16807) % 2147483647; g.globalAlpha = 0.15 + (s % 50) / 100; g.fillRect(x, s % 430, 2, 2); } g.globalAlpha = 1;
  g.textAlign = 'center'; g.fillStyle = '#f1dcae'; g.font = `84px ${serif}`; g.fillText('Swapped in Person', W / 2, 130);
  g.fillStyle = 'rgba(255,255,255,0.78)'; g.font = `32px ${sans}`;
  g.fillText([p.ship, new Date(p.at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join('  ·  '), W / 2, 188);
  const sw = 590, sh = sw * CUT_ASP, y = 726 - sh;
  if (p.sea) g.drawImage(p.sea, 0, 512, W, W * SEA_ASP);
  if (p.mineShip) g.drawImage(p.mineShip, -8, y, sw, sh);
  if (p.theirShip) { g.save(); g.translate(W + 8, y); g.scale(-1, 1); g.drawImage(p.theirShip, 0, 0, sw, sh); g.restore(); }
  if (p.front) g.drawImage(p.front, 0, 797 - W * FRONT_ASP, W, W * FRONT_ASP);
  const fade = g.createLinearGradient(0, 680, 0, 792); fade.addColorStop(0, 'rgba(10,10,9,0)'); fade.addColorStop(1, '#0a0a09'); g.fillStyle = fade; g.fillRect(0, 680, W, 113); g.fillStyle = '#0a0a09'; g.fillRect(0, 792, W, SWAP_H - 792);
  const sides = [['I got', p.got, p.gotPics], ['I gave', p.gave, p.gavePics]].filter(x => x[1].length), cols = sides.length === 2 ? [W * 0.27, W * 0.73] : [W / 2];
  sides.forEach(([label, xs, pics], c) => {
    const n = Math.min(3, xs.length), cw = n === 1 ? 210 : 188, ch = cw * 88 / 63, step = n === 3 ? 122 : 150, cx = cols[c];
    g.fillStyle = '#e8b85c'; g.font = `36px ${serif}`; g.fillText(label, cx, 850);
    for (let i = 0; i < n; i++) {
      g.save(); g.translate(cx + (i - (n - 1) / 2) * step, 890 + ch / 2); g.rotate((i - (n - 1) / 2) * 0.07); g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 22; g.shadowOffsetY = 8;
      g.beginPath(); g.roundRect(-cw / 2, -ch / 2, cw, ch, 10); g.fillStyle = '#22221e'; g.fill(); g.shadowColor = 'transparent'; g.clip();
      if (pics[i]) g.drawImage(pics[i], -cw / 2, -ch / 2, cw, ch); else { g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = `26px ${sans}`; g.fillText(p.numOf(xs[i]), 0, 8); }
      g.restore();
    }
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = `28px ${sans}`; const t = count(xs); g.fillText(`${t} ${t === 1 ? 'card' : 'cards'}`, cx, 1212);
  });
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `28px ${sans}`; g.fillText('onemate.au', W / 2, 1306);
  return cv;
}
