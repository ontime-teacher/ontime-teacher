// Grafik cincin. Angkanya selalu tampil juga sebagai teks di sebelahnya.
import { buat } from './dom.js?v=00aaee6';

const NS = 'http://www.w3.org/2000/svg';
const CELAH = 2.5; // persen keliling di antara potongan

/** bagian: [[jumlah, kelas]], total: keliling penuh, tengah: teks besar, bawah: teks kecil */
export function gambarCincin(wadah, { bagian, total, tengah, bawah, label }) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  const lingkaran = (kelas, dari, panjang) => {
    const c = document.createElementNS(NS, 'circle');
    for (const [k, v] of Object.entries({ class: kelas, cx: 60, cy: 60, r: 52, fill: 'none', 'stroke-width': 9, 'stroke-linecap': 'round', pathLength: 100,
      ...(panjang < 100 && { 'stroke-dasharray': `${panjang} ${100 - panjang}` }), transform: `rotate(${dari * 3.6 - 90} 60 60)` })) c.setAttribute(k, v);
    svg.append(c);
  };
  lingkaran('cincin-dasar', 0, 100);
  const ada = bagian.filter(([n]) => n > 0);
  const penuh = ada.length === 1 && ada[0][0] === total;
  let dari = 0;
  for (const [n, kelas] of ada) {
    const porsi = (n / total) * 100;
    // Ujung garis membulat, jadi tiap potongan dipendekkan sebesar tebal garis
    if (penuh) lingkaran(kelas, 0, 100);
    else lingkaran(kelas, dari + CELAH * 1.5, Math.max(0.1, porsi - CELAH * 3));
    dari += porsi;
  }
  const teks = buat('div', 'cincin-teks');
  teks.append(buat('strong', '', tengah), buat('span', 'kecil redup', bawah));
  wadah.replaceChildren(svg, teks);
}
