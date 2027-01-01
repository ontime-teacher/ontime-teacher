// Jam analog WITA. Busur putih menandai waktu kelas. Hiasan: waktunya selalu ditulis juga sebagai teks.
import { jamWita } from '../lib/tanggal.js?v=8c1f2d8';

const svg = (tag, sifat) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(sifat)) el.setAttribute(k, v);
  return el;
};
const sudutJam = (waktu) => { const [j, m] = jamWita(waktu).split('.').map(Number); return ((j % 12) + m / 60) * 30; };

export function buatJam({ detik = false } = {}) {
  const akar = svg('svg', { viewBox: '0 0 200 200', class: 'jam', 'aria-hidden': 'true' });
  const jarum = (kelas, panjang, tebal) => svg('line', { class: kelas, x1: 100, y1: 100, x2: 100, y2: 100 - panjang, 'stroke-width': tebal });
  const kelas = svg('circle', { class: 'jam-kelas', cx: 100, cy: 100, r: 82, pathLength: 360 });
  const jam = jarum('jam-jarum', 40, 7), menit = jarum('jam-jarum', 62, 4), sekon = jarum('jam-detik', 70, 2);
  akar.append(svg('circle', { class: 'jam-muka', cx: 100, cy: 100, r: 97 }),
    ...Array.from({ length: 12 }, (_, i) => svg('line', { class: 'jam-tanda', x1: 100, x2: 100, y1: 12, y2: i % 3 ? 17 : 24, transform: `rotate(${i * 30} 100 100)` })),
    kelas, jam, menit, ...(detik ? [sekon] : []), svg('circle', { class: 'jam-pusat', cx: 100, cy: 100, r: 6 }));
  const putar = (el, sudut) => el.setAttribute('transform', `rotate(${sudut} 100 100)`);
  kelas.setAttribute('visibility', 'hidden');

  return {
    akar,
    /** sesi: { starts_at, ends_at }, boleh kosong */
    atur(sesi) {
      const kini = Date.now(), sudut = sudutJam(kini);
      putar(jam, sudut);
      putar(menit, (sudut % 30) * 12);
      putar(sekon, (Math.floor(kini / 1000) % 60) * 6);
      if (!sesi) return;
      const awal = sudutJam(sesi.starts_at), panjang = (sudutJam(sesi.ends_at) - awal + 360) % 360;
      kelas.setAttribute('stroke-dasharray', `${panjang} ${360 - panjang}`);
      kelas.setAttribute('visibility', 'visible');
      putar(kelas, awal - 90);
    },
  };
}
