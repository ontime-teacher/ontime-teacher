// Menyambungkan Jadwal, Data Siswa, Input Nilai, dan Rekap Nilai: periode yang dipilih ikut terbawa ke menu lainnya.
import { buat } from './dom.js?v=8c1f2d8';

const KUNCI = 'ontime-teacher-periode'; // dihapus saat keluar, lihat menu.js
export const ingatPeriode = (id) => { try { sessionStorage.setItem(KUNCI, id); } catch { /* penyimpanan diblokir */ } };
export const periodeTerakhir = () => { try { return sessionStorage.getItem(KUNCI) ?? ''; } catch { return ''; } };

const TANDA = { draf: ' (Draf, belum aktif)', selesai: ' (Selesai)' };
export const pilihanPeriode = (p) => new Option(`${p.name}${TANDA[p.status] ?? ''}`, p.id);

/** Periode yang dibuka pertama: yang diminta, yang terakhir dipilih, yang sedang berjalan, lalu yang aktif. rows urut dari yang terbaru. */
export function periodeAwal(rows, diminta, kini) {
  const aktif = rows.filter((p) => p.status === 'aktif');
  return [diminta, periodeTerakhir()].find((id) => id && rows.some((p) => p.id === id))
    ?? (aktif.find((p) => p.start_date <= kini) ?? aktif.at(-1) ?? rows[0])?.id ?? '';
}

const LANGKAH = [['jadwal', 'Jadwal'], ['siswa', 'Data Siswa'], ['nilai', 'Input Nilai'], ['rekap-nilai', 'Rekap Nilai']];
/** Jalur antarmenu untuk satu periode. kini: nama halaman yang sedang dibuka. */
export function gambarJalur(wadah, id, kini) {
  ingatPeriode(id);
  wadah.hidden = !id;
  wadah.replaceChildren(...LANGKAH.map(([ke, teks]) => {
    const a = buat('a', '', teks);
    a.href = `./${ke}.html?periode=${id}`;
    if (ke === kini) a.setAttribute('aria-current', 'page');
    return a;
  }));
}
