// Rekap nilai satu periode dan isi file Excel-nya. Rumusnya dari nilai.js. Tidak mengenal Supabase maupun DOM.
import { nilaiPekan, sudahBerhenti } from './nilai.js?v=8c1f2d8';
import { tampilTanggal } from './tanggal.js?v=8c1f2d8';

const ambil = (siswa) => (k) => siswa.scores[`${k.subject}|${k.kind}|${k.date}`] ?? null;
const urut = (a, b) => a - b;

/** Pelajaran satu kelas: [{ kunci, nama, kolom, pekan }]. Speaking 1 dan 2 menjadi satu. */
export function pelajaranKelas(kelas) {
  return [...new Set(kelas.columns.map((k) => k.group))].sort().map((kunci) => {
    const kolom = kelas.columns.filter((k) => k.group === kunci);
    return { kunci, kolom, nama: kolom.find((k) => k.kind === 'ujian')?.name ?? kolom[0].name, pekan: [...new Set(kolom.map((k) => k.week))].sort(urut) };
  });
}
export const hasilPekan = (pelajaran, pekan, siswa, kini) => nilaiPekan(pelajaran.kolom.filter((k) => k.week === pekan), siswa, ambil(siswa), null, kini);

/** Ujian Speaking dibuka dari Speaking 1 atau Speaking 2, yaitu milik tutor yang mengisinya. */
function halamanUjian(kelas, ujian) {
  const ada = kelas.columns.filter((k) => k.kind === 'harian' && k.group === ujian.group && k.week === ujian.week);
  return (ada.find((k) => k.tutors?.some((t) => ujian.tutors?.includes(t))) ?? ada[0] ?? ujian).subject;
}
/** Kotak yang seharusnya sudah bisa diisi tetapi kosong: [{ class_code, subject, nama, tutors, jumlah, pekan }]. */
export function belumDiisi(daftar, kini) {
  const hasil = new Map();
  for (const kelas of daftar) {
    for (const k of kelas.columns.filter((x) => x.opens_on <= kini)) {
      const jumlah = kelas.students.filter((s) => !sudahBerhenti(s, k.date) && ambil(s)(k) === null).length;
      if (!jumlah) continue;
      const tutors = k.tutors ?? [], kunci = [kelas.class_code, k.subject, k.kind === 'ujian', ...tutors].join('|');
      const h = hasil.get(kunci) ?? { class_code: kelas.class_code, subject: k.kind === 'ujian' ? halamanUjian(kelas, k) : k.subject, nama: k.kind === 'ujian' ? `Exam ${k.name}` : k.name, tutors, jumlah: 0, pekan: [] };
      h.jumlah += jumlah;
      if (!h.pekan.includes(k.week)) h.pekan.push(k.week);
      hasil.set(kunci, h);
    }
  }
  return [...hasil.values()];
}

// ----- Excel -----
const judul = (value, lain) => ({ value, type: String, fontWeight: 'bold', wrap: true, align: 'center', ...lain });
const teks = (value) => (value ? { value, type: String } : null);
const angka = (value, tebal) => (value === null || value === undefined ? null : { value, type: Number, align: 'center', ...(tebal && { fontWeight: 'bold' }) });
const tanggalPendek = (iso) => tampilTanggal(iso).replace(/ \d{4}$/, '');
/** Nama lembar Excel: paling panjang 31 karakter, tanpa []:*?/\\, tidak boleh kembar. */
function namaLembar(asal, dipakai) {
  const dasar = asal.replace(/[[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 28) || 'Kelas';
  let nama = dasar;
  for (let i = 2; dipakai.has(nama.toLowerCase()); i += 1) nama = `${dasar} ${i}`;
  dipakai.add(nama.toLowerCase());
  return nama;
}

/** Lembar "Rekap" berisi rata-rata semua kelas, lalu satu lembar per kelas berisi setiap nilainya. */
export function lembarNilai(daftar, kini) {
  const dipakai = new Set(['rekap']);
  const semua = daftar.map((kelas) => ({ kelas, pelajaran: pelajaranKelas(kelas) }));
  const grup = new Map(); // pelajaran -> { nama, pekan }
  for (const p of semua.flatMap((x) => x.pelajaran)) {
    const g = grup.get(p.kunci) ?? { nama: p.nama, pekan: new Set() };
    p.pekan.forEach((w) => g.pekan.add(w));
    grup.set(p.kunci, g);
  }
  const kolomRekap = [...grup].sort(([a], [b]) => a.localeCompare(b)).flatMap(([kunci, g]) => [...g.pekan].sort(urut).map((pekan) => ({ kunci, nama: g.nama, pekan })));
  const rekap = [
    ['Kelas', 'Nama', 'L/P', 'PT Grammar', 'PT Speaking', 'Berhenti mulai', ...kolomRekap.map((k) => `${k.nama} Minggu ${k.pekan}`)].map((t) => judul(t)),
    ...semua.flatMap(({ kelas, pelajaran }) => kelas.students.map((s) => [teks(kelas.class_code), teks(s.full_name), teks(s.gender), angka(s.pt_grammar), angka(s.pt_speaking),
      teks(s.stopped_on && tampilTanggal(s.stopped_on)), ...kolomRekap.map((k) => {
        const p = pelajaran.find((x) => x.kunci === k.kunci);
        return p?.pekan.includes(k.pekan) ? angka(hasilPekan(p, k.pekan, s, kini).akhir) : null;
      })])),
  ];
  const perKelas = semua.filter((x) => x.kelas.students.length && x.pelajaran.length).map(({ kelas, pelajaran }) => {
    const blok = pelajaran.flatMap((p) => p.pekan.map((pekan) => {
      const kolom = p.kolom.filter((k) => k.week === pekan);
      return { p, pekan, ujian: kolom.find((k) => k.kind === 'ujian'), harian: kolom.filter((k) => k.kind !== 'ujian').sort((a, b) => a.subject.localeCompare(b.subject) || a.date.localeCompare(b.date)) };
    }));
    const nilai = (s, k) => (k ? angka(sudahBerhenti(s, k.date) ? (k.opens_on <= kini ? 0 : null) : ambil(s)(k)) : null);
    return {
      sheet: namaLembar(kelas.class_code, dipakai), stickyRowsCount: 2, stickyColumnsCount: 1,
      columns: [{ width: 30 }, ...blok.flatMap((b) => Array(b.harian.length + 3).fill({ width: 12 }))],
      data: [
        [judul('Nama', { rowSpan: 2 }), ...blok.flatMap((b) => [judul(`${b.p.nama}, Minggu ${b.pekan}`, { columnSpan: b.harian.length + 3 }), ...Array(b.harian.length + 2).fill(null)])],
        [null, ...blok.flatMap((b) => [...b.harian.map((k) => judul(`${k.name} ${tanggalPendek(k.date)}${k.kind === 'awal' ? ' (tidak dihitung)' : ''}`)), judul('Rata-rata harian'), judul('Exam'), judul('Rata-rata minggu')])],
        ...kelas.students.map((s) => [teks(s.full_name), ...blok.flatMap((b) => {
          const h = hasilPekan(b.p, b.pekan, s, kini);
          return [...b.harian.map((k) => nilai(s, k)), angka(h.harian), nilai(s, b.ujian), angka(h.akhir, true)];
        })]),
      ],
    };
  });
  return [{ sheet: 'Rekap', stickyRowsCount: 1, stickyColumnsCount: 2, columns: [{ width: 12 }, { width: 30 }, { width: 6 }, { width: 12 }, { width: 12 }, { width: 14 }, ...kolomRekap.map(() => ({ width: 13 }))], data: rekap }, ...perKelas];
}
export const namaFileNilai = (periode) => `nilai-${periode.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'periode'}.xlsx`;
