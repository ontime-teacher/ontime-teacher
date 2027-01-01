import { AWALAN } from './kode-qr.js?v=b1cbb3e';
import qrcode from '../vendor/qrcode-generator.js?v=b1cbb3e';


const TEPI = 4; // batas putih minimal menurut standar QR

/** Gambar SVG hitam di atas putih untuk satu kode ruangan. */
export function gambarQr(kode, label) {
  const qr = qrcode(0, 'M');
  qr.addData(AWALAN + kode);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (qr.isDark(y, x)) d += `M${x + TEPI} ${y + TEPI}h1v1h-1z`;
  const el = (nama, atribut) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', nama);
    for (const [k, v] of Object.entries(atribut)) e.setAttribute(k, v);
    return e;
  };
  const sisi = n + TEPI * 2;
  const svg = el('svg', { viewBox: `0 0 ${sisi} ${sisi}`, role: 'img', 'aria-label': label, 'shape-rendering': 'crispEdges' });
  svg.append(el('rect', { width: sisi, height: sisi, fill: '#fff' }), el('path', { d, fill: '#000' }));
  return svg;
}
