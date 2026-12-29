// The dark squares of a QR code as one SVG path, in units of one square, with a 2-square white border.
import QRCode from 'qrcode';

export function qrPath(value) {
  const { size, data } = QRCode.create(value, { errorCorrectionLevel: 'M' }).modules;
  const m = 2;
  let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!data[y * size + x]) continue;
    let w = 1;
    while (x + w < size && data[y * size + x + w]) w++;
    d += `M${x + m} ${y + m}h${w}v1h-${w}z`;
    x += w;
  }
  return { d, box: size + m * 2 };
}
