// Curhat tutor: waktu yang tidak bisa dipakai mengajar. Tidak mengenal Supabase maupun DOM.
import { jamBerjalan } from './jadwal.js?v=ced62ec';
import { tambahHari, tampilTanggal } from './tanggal.js?v=ced62ec';

export const HARI = { 1: 'Senin', 2: 'Selasa', 3: 'Rabu', 4: 'Kamis' };
const jam = (t) => t.slice(0, 5).replace(':', '.');

export const tampilHariCurhat = (days) => (days.length === 4 ? 'Senin sampai Kamis' : days.map((d) => HARI[d]).join(', '));
export const tampilJamCurhat = (c) => (c.start_time ? `${jam(c.start_time)}-${jam(c.end_time)}` : 'seharian');
export const sudahLewat = (c, hariIni) => Boolean(c.until && c.until < hariIni);

/**
 * Curhat yang kena satu baris jadwal: tutornya sama, jamnya bertumpuk, dan ada hari belajar mulai hari ini yang cocok.
 * Hanya peringatan. Staf tetap boleh memakai tutor itu.
 */
export function curhatKena(b, periode, { slots }, curhat, hariIni) {
  const slot = slots.get(b.slot_id);
  if (!slot || !b.tutor_id) return [];
  return curhat.filter((c) => {
    if (c.tutor_id !== b.tutor_id || (c.start_time && !(c.start_time < slot.end_time && slot.start_time < c.end_time))) return false;
    const akhir = c.until && c.until < periode.end_date ? c.until : periode.end_date;
    for (let t = periode.start_date > hariIni ? periode.start_date : hariIni; t <= akhir; t = tambahHari(t, 1)) {
      if (c.days.includes(new Date(`${t}T00:00:00Z`).getUTCDay()) && jamBerjalan(periode, slot, t)) return true;
    }
    return false;
  });
}

export const teksCurhat = (daftar) => (daftar.length ? `Curhat: tidak bisa ${daftar.map((c) => (
  `${tampilHariCurhat(c.days)}, ${tampilJamCurhat(c)}${c.until ? `, sampai ${tampilTanggal(c.until)}` : ''}`)).join('; ')}.` : '');
