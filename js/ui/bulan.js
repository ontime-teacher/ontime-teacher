import { bulanIni, bulanSah, tambahBulan, tampilBulan } from '../lib/tanggal.js?v=61f2d4b';

/** Pemilih bulan: tidak bisa melewati bulan berjalan. ganti(bulan) dipanggil saat berpindah. */
export function pasangBulan(diminta, ganti) {
  const $ = (id) => document.getElementById(id);
  let bulan = bulanSah(diminta) && diminta <= bulanIni() ? diminta : bulanIni();
  const tampil = () => {
    $('bulan').textContent = tampilBulan(bulan);
    $('bulan-sesudah').disabled = bulan >= bulanIni();
  };
  const pindah = (n) => { bulan = tambahBulan(bulan, n); tampil(); ganti(bulan); };
  $('bulan-sebelum').addEventListener('click', () => pindah(-1));
  $('bulan-sesudah').addEventListener('click', () => pindah(1));
  tampil();
  return bulan;
}
