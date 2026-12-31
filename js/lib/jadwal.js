// Pemeriksaan jadwal di browser. Aturannya sama dengan private.schedule_problems di database,
// yang tetap menjadi penentu akhir; di sini gunanya menandai baris sebelum disimpan.
export const PROGRAM = { intensive: 'Intensive', ism: 'ISM' };
export const jam = (t) => t.slice(0, 5).replace(':', '.');
export const namaJam = (s) => `${PROGRAM[s.program]} ${s.name}`;

const tumpuk = (a, b) => a.start_time < b.end_time && b.start_time < a.end_time;

/**
 * baris: [{ slot_id, room_id, tutor_id, subject }], acuan: { slots, rooms, tutors } berupa Map.
 * Hasil: larik sepanjang baris, tiap isinya { slot_id?, room_id?, tutor_id?, subject? } berisi pesan.
 * Kolom kosong hanya dilaporkan bila wajib = true.
 */
export function periksaJadwal(baris, { slots, rooms, tutors }, wajib = false) {
  const hasil = baris.map(() => ({}));
  baris.forEach((b, i) => {
    const h = hasil[i];
    const slot = slots.get(b.slot_id), ruang = rooms.get(b.room_id), tutor = tutors.get(b.tutor_id);
    if (b.slot_id && !slot?.is_active) h.slot_id = 'Jam ini nonaktif. Pilih jam lain.';
    if (b.room_id && !ruang?.is_active) h.room_id = 'Ruangan ini nonaktif. Pilih ruangan lain.';
    else if (b.room_id && !ruang.adaTitik) h.room_id = 'Titik lokasi gedungnya belum diisi di menu Ruangan.';
    if (b.tutor_id && !tutor?.is_active) h.tutor_id = 'Tutor ini nonaktif. Pilih tutor lain.';
    if (wajib) {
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
    }
  }
  return hasil;
}
