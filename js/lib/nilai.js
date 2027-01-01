// Aturan nilai: rentang yang disarankan, membaca isian, dan rata-rata pekan. Tidak mengenal Supabase maupun DOM.

/** Saran saja. Tutor tetap bebas memberi 0 sampai 100. */
const UJIAN = [[/^speaking/, '60-85'], [/^pronunciation/, '60-80'], [/^grammar/, '0-100']];
export const SARAN_HARIAN = [['Hadir', '70-79, sesuai keaktifan'], ['Izin atau sakit, minta tugas', '60-65'], ['Izin atau sakit', '50'], ['Tanpa kabar', '0']];
export const saranUjian = (subject) => [['Ujian', UJIAN.find(([pola]) => pola.test(subject))?.[1] ?? '0-100'], ['Izin atau sakit saat ujian', '50']];
export const SARAN_AWAL = ['Senin pertama', 'hadir 70, tidak hadir 0'];

export const kunciNilai = (k) => `${k.kind}|${k.date}`;
/** Hasil: bilangan 0-100, null bila kosong, atau undefined bila salah. */
export function bacaNilai(teks) {
  const t = teks.trim();
  if (!t) return null;
  return /^\d{1,3}$/.test(t) && Number(t) <= 100 ? Number(t) : undefined;
}
export const sudahBerhenti = (siswa, tanggal) => Boolean(siswa.stopped_on) && tanggal >= siswa.stopped_on;

const rata = (isi) => (isi.length ? Math.round(isi.reduce((a, b) => a + b, 0) / isi.length) : null);

/**
 * Nilai satu pekan. kolom: kolom pekan itu, ambil(kolom): nilai atau null, pasangan: rata-rata harian Speaking tutor satunya.
 * Kotak kosong tidak ikut dihitung; setelah berhenti dihitung 0. Dibulatkan tiap langkah, sama seperti spreadsheet lama.
 * akhir kosong sampai nilai harian dan ujian sama-sama ada.
 */
export function nilaiPekan(kolom, siswa, ambil, pasangan, kini) {
  const isi = (k) => (sudahBerhenti(siswa, k.date) ? (k.opens_on <= kini ? 0 : null) : ambil(k));
  const ada = (daftar) => daftar.map(isi).filter((n) => n !== null && n !== undefined);
  const harianKolom = kolom.filter((k) => k.kind === 'harian');
  // Speaking 1 dan Speaking 2 dirata-rata sendiri dulu, baru digabung
  const tiap = [...new Set(harianKolom.map((k) => k.subject))].map((m) => rata(ada(harianKolom.filter((k) => k.subject === m))));
  const harian = rata([...tiap, pasangan ?? null].filter((n) => n !== null)), [ujian = null] = ada(kolom.filter((k) => k.kind === 'ujian'));
  return { harian, ujian, akhir: harian === null || ujian === null ? null : rata([harian, ujian]) };
}
/** Pekan yang dibuka pertama: pekan terakhir yang sudah dimulai. */
export function pekanKini(kolom, kini) {
  const mulai = kolom.filter((k) => k.kind !== 'ujian' && k.date <= kini).map((k) => k.week);
  return mulai.length ? Math.max(...mulai) : (kolom[0]?.week ?? 1);
}
