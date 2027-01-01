/** Sesi yang masih harus diabsen tutor ini. */
const harusAbsen = (s, kini) => !s.is_cancelled && !s.is_replaced && s.status === 'belum_absen' && Date.parse(s.ends_at) > kini;

/** Sesi terdekat yang masih harus diabsen, atau null. Daftar sudah urut waktu dari database. */
export const sesiTerdekat = (daftar, kini = Date.now()) => daftar.find((s) => harusAbsen(s, kini)) ?? null;

export const absenTerbuka = (s, kini = Date.now()) => Date.parse(s.opens_at) <= kini && kini < Date.parse(s.ends_at);

/** Kelas sendiri yang sudah mulai, belum lewat batas koreksi, dan statusnya masih bisa diperbaiki. */
export const bisaDikoreksi = (s, hariKoreksi, kini = Date.now()) => !s.is_cancelled && !s.is_replaced
  && s.status !== 'tepat_waktu' && Date.parse(s.starts_at) <= kini && kini <= Date.parse(s.ends_at) + hariKoreksi * 864e5;
