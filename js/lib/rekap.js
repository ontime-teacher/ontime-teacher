// Kolom rekap bulanan dan isi file unduhan (tech spec 9.5). Tidak mengenal Supabase maupun DOM.
/** [kunci, judul]. Judul dipakai di tabel dan di file. */
export const KOLOM_REKAP = [
  ['assigned', 'Sesi bertugas'], ['on_time', 'Tepat Waktu'], ['late', 'Terlambat'], ['late_minutes', 'Menit terlambat'],
  ['absent', 'Tidak Hadir'], ['sick', 'Sakit'], ['leave', 'Izin'], ['replaced', 'Digantikan'], ['substituted', 'Menggantikan'],
  ['on_time_pct', '% tepat waktu'], ['needs_review', 'Perlu dicek'],
];

/** Memilih sesi yang membentuk satu angka rekap. Syaratnya sama dengan get_monthly_recap di database. */
export function sesiUntuk(kunci, tutorId, daftar) {
  const bertugas = (s) => s.assigned_tutor_id === tutorId;
  const statusnya = (s) => (bertugas(s) ? s.status : s.original_status);
  const cocok = {
    assigned: bertugas,
    on_time: (s) => bertugas(s) && s.status === 'tepat_waktu',
    late: (s) => bertugas(s) && s.status === 'terlambat',
    late_minutes: (s) => bertugas(s) && s.status === 'terlambat',
    absent: (s) => statusnya(s) === 'tidak_hadir',
    sick: (s) => statusnya(s) === 'sakit',
    leave: (s) => statusnya(s) === 'izin',
    replaced: (s) => !bertugas(s),
    substituted: (s) => bertugas(s) && s.is_substituted,
    needs_review: (s) => bertugas(s) && s.review_status === 'perlu_dicek',
  }[kunci];
  return daftar.filter(cocok);
}

export const namaFile = (bulan, akhiran) => `rekap-ontime-teacher-${bulan}.${akhiran}`;

/** Excel menjalankan teks yang diawali tanda ini sebagai rumus, jadi diberi tanda kutip tunggal di depan. */
const amankan = (teks) => (/^[=+\-@\t\r\n]/.test(teks) ? `'${teks}` : teks);
const kutip = (teks) => `"${amankan(teks).replaceAll('"', '""')}"`;

export function keCsv(rekap) {
  const baris = [['Nama', ...KOLOM_REKAP.map(([, judul]) => judul)].map(kutip)];
  for (const r of rekap) {
    baris.push([kutip(r.full_name), ...KOLOM_REKAP.map(([k]) => (r[k] === null ? kutip('') : String(r[k]).replace('.', ',')))]);
  }
  return `\uFEFF${baris.map((b) => b.join(';')).join('\r\n')}\r\n`;
}

/** Nama selalu bertipe teks, sehingga tidak pernah dibaca sebagai rumus. */
export function keLembar(rekap) {
  return [
    ['Nama', ...KOLOM_REKAP.map(([, judul]) => judul)].map((value) => ({ value, type: String, fontWeight: 'bold', wrap: true })),
    ...rekap.map((r) => [{ value: r.full_name, type: String },
      ...KOLOM_REKAP.map(([k]) => (r[k] === null ? null : { value: Number(r[k]), type: Number }))]),
  ];
}
