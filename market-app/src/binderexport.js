// Binder pictures and print sheets (Pro, 14 Dec 2026). Web only.
// spreadPicture: the open binder's page (phone) or two-page spread (computer) drawn on a canvas — leather, stitching,
//   rings, sleeved cards, prices, trade / sale ribbons, page titles — saved or shared as a PNG for Discord or a
//   Facebook group. Card pictures that the browser won't let a canvas share are drawn as a plain sleeve with the number.
// printMissing: an A4 sheet of the cards still missing from a set binder, at real card size (63 × 88 mm) with cut
//   lines, to slip into the empty pockets of a physical binder.
import { symbolOf } from './currency';
import { ownImage, tcgImage, jpImage, enImage } from './data';
import { METALS, materialTile } from './leather';
import { loadCardPicture } from './posterart';

const urlsFor = (d, p) => {
  const k = p.card?.k || p.own?.card;
  const photo = p.own ? d.ownPhoto(p.own) : null;
  return [photo, ownImage(k, true), tcgImage(k, 400), k && k.startsWith('j:') ? jpImage(k, 400, true) : null, enImage(p.num, 400)].filter(Boolean);
};
const img = src => new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

// pages: [{ num, title, value, pockets: [pocket|null × per] }] (1 or 2), cols, rows, theme, name, showPrices
export async function spreadPicture({ d, pages, cols, rows, theme, name, showPrices, badges }) {
  const S = 2;                                  // canvas pixels per unit
  const cw = 126, ch = 176, gap = 10, pad = 18, holeCol = 30, frame = 34, ring = pages.length > 1 ? 54 : 0, priceH = showPrices ? 26 : 0, foot = 30, head = 64;
  const slv = { x: 8, y: 10 };
  const pocketW = cw + slv.x * 2, pocketH = ch + slv.y + 8 + priceH;
  const pageW = holeCol + pad * 2 + cols * pocketW + gap * (cols - 1), pageH = pad * 2 + rows * pocketH + gap * (rows - 1) + foot;
  const W = frame * 2 + pageW * pages.length + ring, H = head + frame * 2 + pageH + 40;
  const cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d'); g.scale(S, S);
  const [mhi, mid, mlo] = METALS[theme.metal] || METALS.silver;
  // background + title
  g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#f2f2f0'; g.font = '600 26px Geist, system-ui, sans-serif'; g.textBaseline = 'middle';
  g.fillText(name, frame, head / 2 + 4);
  const total = pages.reduce((s, p) => s + (p.valueN || 0), 0);
  if (total && showPrices) { g.font = '500 18px "Geist Mono", ui-monospace, monospace'; g.fillStyle = '#c9cec9'; const t = d.aud(total); g.fillText(t, W - frame - g.measureText(t).width, head / 2 + 4); }
  // leather
  const by = head;
  round(g, 0 + 6, by, W - 12, H - by - 40, 16); g.fillStyle = theme.base; g.fill();
  const tile = await img(materialTile(theme));
  if (tile) { g.save(); round(g, 6, by, W - 12, H - by - 40, 16); g.clip(); g.fillStyle = g.createPattern(tile, 'repeat'); g.fillRect(0, by, W, H); g.restore(); }
  if (theme.thread) { g.save(); g.setLineDash([7, 5]); g.lineWidth = 2; g.strokeStyle = theme.thread; g.globalAlpha = 0.75; round(g, 18, by + 12, W - 36, H - by - 64, 11); g.stroke(); g.restore(); }
  if (ring) { g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(frame + pageW, by, ring, H - by - 40); }
  // pages
  const pics = await Promise.all(pages.flatMap(p => p.pockets).map(pk => (pk ? loadCardPicture(urlsFor(d, pk)) : Promise.resolve(null))));
  let n = 0;
  pages.forEach((pg, side) => {
    const px = frame + side * (pageW + ring), py = by + frame;
    const holesRight = pages.length > 1 && side === 0;
    g.fillStyle = (theme.backing && theme.backing.color) || '#141514'; round(g, px, py, pageW, pageH, 5); g.fill();
    // holes strip + holes
    const hx = holesRight ? px + pageW - holeCol : px;
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(hx, py, holeCol, pageH);
    [0.18, 0.5, 0.82].forEach(f => { g.beginPath(); g.arc(hx + holeCol / 2, py + pageH * f, 8, 0, Math.PI * 2); g.fillStyle = '#050605'; g.fill(); g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1; g.stroke(); });
    // shadow where the page curves into the rings
    const gx = holesRight ? hx : hx + holeCol, grad = g.createLinearGradient(gx, 0, holesRight ? gx - 40 : gx + 40, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.5)'); grad.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grad; g.fillRect(holesRight ? gx - 40 : gx, py, 40, pageH);
    const cx0 = holesRight ? px + pad : px + holeCol + pad;
    pg.pockets.forEach((pk, j) => {
      const pic = pics[n++];
      const x = cx0 + (j % cols) * (pocketW + gap), y = py + pad + Math.floor(j / cols) * (pocketH + gap);
      round(g, x, y, pocketW, pocketH, 5); g.fillStyle = pk ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.32)'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1.5; g.stroke();
      if (pk) {
        g.save(); g.globalAlpha = pk.have ? 1 : 0.28;
        if (pic && pic.img && pic.clean) { g.save(); round(g, x + slv.x, y + slv.y, cw, ch, 6); g.clip(); cover(g, pic.img, x + slv.x, y + slv.y, cw, ch); g.restore(); }
        else { g.fillStyle = '#232523'; round(g, x + slv.x, y + slv.y, cw, ch, 6); g.fill(); g.fillStyle = '#c9cec9'; g.font = '600 16px "Geist Mono", monospace'; const t = pk.num || ''; g.fillText(t, x + slv.x + (cw - g.measureText(t).width) / 2, y + slv.y + ch / 2); }
        g.restore();
        if (!pk.have) { g.fillStyle = 'rgba(11,12,12,0.85)'; round(g, x + 12, y + 14, 74, 20, 4); g.fill(); g.fillStyle = '#9aa09a'; g.font = '500 12px "Geist Mono", monospace'; g.fillText(pk.num || '', x + 17, y + 24); }
        const bd = badges && badges(pk);
        if (bd) {
          g.font = '700 12px "Geist Mono", monospace'; const tw = g.measureText(bd.text).width + 12;
          g.fillStyle = 'rgba(10,12,15,0.88)'; round(g, x + pocketW - tw - 8, y + 14, tw, 20, 4); g.fill();
          g.strokeStyle = bd.tone === 'trade' ? '#7fd6a4' : bd.tone === 'hold' ? '#c9ced6' : '#f0c66b'; g.lineWidth = 1; g.stroke();
          g.fillStyle = bd.tone === 'trade' ? '#7fd6a4' : bd.tone === 'hold' ? '#c9ced6' : '#f5d27a'; g.fillText(bd.text, x + pocketW - tw - 2, y + 24);
        }
        if (showPrices) { g.font = '500 15px "Geist Mono", monospace'; g.fillStyle = pk.have ? '#e8ebe8' : '#8a8f8a'; const t = pk.price ? d.aud(pk.price) : '–'; g.fillText(t, x + (pocketW - g.measureText(t).width) / 2, y + slv.y + ch + 8 + priceH / 2); }
      }
      // plastic sheen
      const sh = g.createLinearGradient(x, y, x + pocketW, y + pocketH);
      sh.addColorStop(0.3, 'rgba(255,255,255,0)'); sh.addColorStop(0.45, 'rgba(255,255,255,0.07)'); sh.addColorStop(0.55, 'rgba(255,255,255,0.01)'); sh.addColorStop(0.65, 'rgba(255,255,255,0)');
      g.fillStyle = sh; round(g, x, y, pocketW, pocketH, 5); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + 2, y, pocketW - 4, 2);
    });
    // footer: page number, title, value
    g.font = '500 13px "Geist Mono", monospace'; g.fillStyle = '#8a8f8a';
    const fy = py + pageH - foot / 2 - 2, left = holesRight ? px + pad : px + holeCol + pad, right = holesRight ? px + pageW - holeCol - pad : px + pageW - pad;
    const num = String(pg.num), val = pg.value || '';
    if (holesRight) { g.fillText(num, left, fy); if (val) g.fillText(val, left + g.measureText(num).width + 12, fy); }
    else { g.fillText(num, right - g.measureText(num).width, fy); if (val) g.fillText(val, right - g.measureText(num).width - 12 - g.measureText(val).width, fy); }
    if (pg.title) { g.font = '13px PosterSC, Georgia, serif'; g.fillStyle = '#b5bab5'; const t = String(pg.title).toUpperCase(); g.fillText(t, holesRight ? right - g.measureText(t).width : left, fy); }
  });
  // rings
  const ry = [0.18, 0.5, 0.82].map(f => by + frame + pageH * f);
  if (ring) {
    const rx = frame + pageW - 18, rw = ring + 36;
    g.fillStyle = mid; round(g, frame + pageW + ring / 2 - 9, by + frame + pageH * 0.08, 18, pageH * 0.84, 6); g.fill();
    ry.forEach(y => { g.lineWidth = 5; g.strokeStyle = mid; round(g, rx, y - 12, rw, 24, 12); g.stroke(); g.lineWidth = 2; g.strokeStyle = mhi; g.beginPath(); g.moveTo(rx + 12, y - 12); g.lineTo(rx + rw - 12, y - 12); g.stroke(); });
  } else {
    ry.forEach(y => { g.lineWidth = 5; g.strokeStyle = mid; round(g, frame - 16, y - 10, 36, 20, 10); g.stroke(); g.lineWidth = 2; g.strokeStyle = mhi; g.beginPath(); g.moveTo(frame - 6, y - 10); g.lineTo(frame + 10, y - 10); g.stroke(); });
  }
  void mlo;
  // stamp
  g.font = '500 14px Geist, system-ui, sans-serif'; g.fillStyle = '#6f746f'; g.textBaseline = 'middle';
  const st = `onemate.au · prices in ${symbolOf(d.cur)}`; g.fillText(st, W - frame - g.measureText(st).width, H - 20);
  g.fillText(new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }), frame, H - 20);
  const skipped = pics.filter(p => p && p.img && !p.clean).length;
  const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
  return { blob, skipped };
}

// share (phone) or download (computer)
export async function saveOrShare(blob, file) {
  const f = typeof File !== 'undefined' ? new File([blob], file, { type: 'image/png' }) : null;
  if (f && navigator.canShare && navigator.canShare({ files: [f] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [f] }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  return 'saved';
}

// A4, 9 a sheet, 63 × 88 mm, faint picture + number + name + price, cut lines. Opens the browser's print window.
export function printMissing(d, cards, title) {
  const esc = s => String(s || '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const cell = x => `<div class="c"><img src="${esc(tcgImage(x.k, 400) || enImage(x.num, 400) || '')}" onerror="this.remove()"><div class="t"><b>${esc(x.num)}</b><span>${esc(x.n)}</span><i>${esc(x.price ? d.aud(x.price) : '')}</i></div></div>`;
  const sheets = [];
  for (let i = 0; i < cards.length; i += 9) sheets.push(`<section>${cards.slice(i, i + 9).map(cell).join('')}</section>`);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)} · missing cards</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;color:#222}
section{width:210mm;height:297mm;padding:16.5mm 10.5mm;display:grid;grid-template-columns:repeat(3,63mm);grid-auto-rows:88mm;gap:0;page-break-after:always}
.c{position:relative;width:63mm;height:88mm;border:0.2mm dashed #999;overflow:hidden;display:flex;align-items:flex-end}
.c img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.28;filter:grayscale(1)}
.t{position:relative;width:100%;background:rgba(255,255,255,.88);padding:2mm 2.5mm;display:flex;flex-direction:column;gap:.6mm;font-size:8.5pt}
.t b{font-family:ui-monospace,monospace;font-size:10pt}.t i{font-style:normal;color:#666}
.note{font-size:9pt;color:#666;padding:4mm 10.5mm}@media screen{body{background:#ddd}section{background:#fff;margin:8mm auto}}
</style></head><body><div class="note">${esc(title)}: ${cards.length} missing ${cards.length === 1 ? 'card' : 'cards'} · print at 100% (Actual size) · cut on the dashed lines · onemate.au</div>${sheets.join('')}
<script>window.onload=()=>setTimeout(()=>window.print(),600)</script></body></html>`;
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open(); w.document.write(html); w.document.close();
  return true;
}

function round(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function cover(g, im, x, y, w, h) { const s = Math.max(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s; g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); }
