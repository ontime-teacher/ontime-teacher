// Pemeriksaan jadwal di browser. Aturannya sama dengan private.schedule_problems di database,
// yang tetap menjadi penentu akhir; di sini gunanya menandai baris sebelum disimpan.
import { hariMengajar, tambahHari, tampilTanggal } from './tanggal.js?v=5c4c0e2';

/** Program jam pelajaran. Main class PIM, DC, dan HC memakai jam Intensive. */
export const PROGRAM = { intensive: 'Intensive', ism: 'ISM' };
export const jam = (t) => t.slice(0, 5).replace(':', '.');
export const namaJam = (s) => `${PROGRAM[s.program]} ${s.name}`;

/** Program periode. lama: jumlah hari dari Senin sampai Jumat terakhir. */
export const PROGRAM_PERIODE = { pim: { nama: 'PIM', lama: 26 }, dc: { nama: 'DC', lama: 12 }, hc: { nama: 'HC', lama: 12 } };
export const MAPEL = ['Grammar', 'Pronunciation', 'Speaking 1', 'Speaking 2'];
/** "pim - a1" menjadi "PIM-A1", sama dengan private.clean_class_code. */
export const rapikanKode = (t) => t.trim().replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').toUpperCase();
/** Mata pelajaran beserta kode kelasnya; sesi lama belum punya kode. */
export const namaKelas = (s) => (s.class_code ? `${s.subject}, ${s.class_code}` : s.subject);

/** Tanggal assessment dan welcoming, atau null bila hari belajar pertama periode ini bukan Senin. */
export function seninPertama(p) {
  for (let t = p.start_date, i = 0; i <= 3 && t <= p.end_date; i += 1, t = tambahHari(t, 1)) {
    if (new Date(`${t}T00:00:00Z`).getUTCDay() === 1) return t;
  }
  return null;
}
/** Sama dengan private.class_runs: apakah jam ini berjalan pada tanggal itu. */
export function jamBerjalan(periode, slot, tanggal) {
  if (tanggal < periode.start_date || tanggal > periode.end_date || !hariMengajar(tanggal)) return false;
  if (slot.program !== 'intensive' || tanggal !== seninPertama(periode)) return true;
  return !(periode.program === 'pim' || (['dc', 'hc'].includes(periode.program) && slot.start_time < '09:30'));
}

const tumpuk = (a, b) => a.start_time < b.end_time && b.start_time < a.end_time;

/**
 * baris: [{ class_code, slot_id, room_id, tutor_id, subject }], acuan: { slots, rooms, tutors } berupa Map.
 * Hasil: larik sepanjang baris, tiap isinya { class_code?, slot_id?, room_id?, tutor_id?, subject? } berisi pesan.
 * Kolom kosong hanya dilaporkan bila wajib = true.
 */
export function periksaJadwal(baris, { slots, rooms, tutors }, wajib = false) {
  const hasil = baris.map(() => ({}));
  baris.forEach((b, i) => {
    const h = hasil[i];
    const slot = slots.get(b.slot_id), ruang = rooms.get(b.room_id), tutor = tutors.get(b.tutor_id);
    if (b.slot_id && !slot?.is_active) h.slot_id = 'Jam ini nonaktif. Pilih jam lain.';
    if (b.room_id && !ruang?.is_active) h.room_id = 'Ruangan ini nonaktif. Pilih ruangan lain.';
    else if (b.room_id && !ruang.adaTitik) h.room_id = 'Titik lokasi gedungnya belum diisi di menu Gedung dan Ruangan.';
    if (b.tutor_id && !tutor?.is_active) h.tutor_id = 'Tutor ini nonaktif. Pilih tutor lain.';
    if (wajib) {
      if (!rapikanKode(b.class_code)) h.class_code = 'Isi kode kelas.';
      if (!b.slot_id) h.slot_id = 'Pilih jam.';
      if (!b.room_id) h.room_id = 'Pilih ruangan.';
      if (!b.tutor_id) h.tutor_id = 'Pilih tutor.';
      if (b.subject.trim().length < 2) h.subject = 'Isi minimal 2 karakter.';
    }
  });
  for (let i = 0; i < baris.length; i += 1) {
    for (let k = 0; k < baris.length; k += 1) {
      if (i === k) continue;
      const a = baris[i], b = baris[k];
      const sa = slots.get(a.slot_id), sb = slots.get(b.slot_id);
      if (!sa || !sb || !tumpuk(sa, sb)) continue;
      if (a.tutor_id && a.tutor_id === b.tutor_id) {
        hasil[i].tutor_id ??= `Bentrok: tutor ini juga mengajar di ${rooms.get(b.room_id)?.name ?? 'ruangan lain'}, ${namaJam(sb)}.`;
      }
      if (a.room_id && a.room_id === b.room_id) {
        hasil[i].room_id ??= `Bentrok: ruangan ini juga dipakai ${tutors.get(b.tutor_id)?.full_name ?? 'baris lain'}, ${namaJam(sb)}.`;
      }
      const kode = rapikanKode(a.class_code);
      if (kode && kode === rapikanKode(b.class_code)) {
        hasil[i].class_code ??= `Bentrok: ${kode} punya dua sesi pada ${namaJam(sb)}.`;
      }
    }
  }
  return hasil;
}

/**
 * Bentrok satu baris dengan periode lain yang aktif. sibuk: hasil list_busy_sessions.
 * Hasil: { tutor_id?, room_id? } berisi pesan.
 */
export function periksaSibuk(b, periode, { slots }, sibuk) {
  const h = {}, slot = slots.get(b.slot_id);
  if (!slot) return h;
  for (const x of sibuk) {
    if (!tumpuk(slot, x) || (x.tutor_id !== b.tutor_id && x.room_id !== b.room_id)) continue;
    const hari = x.dates.filter((t) => jamBerjalan(periode, slot, t));
    if (!hari.length) continue;
    const teks = `${x.class_code ? `${x.class_code} di ` : ''}${x.period_name}, ${jam(x.start_time)}-${jam(x.end_time)}, ${hari.length} hari mulai ${tampilTanggal(hari[0])}.`;
    if (x.tutor_id === b.tutor_id) h.tutor_id ??= `Bentrok: tutor ini juga mengajar ${teks}`;
    if (x.room_id === b.room_id) h.room_id ??= `Bentrok: ruangan ini juga dipakai ${teks}`;
  }
  return h;
}
