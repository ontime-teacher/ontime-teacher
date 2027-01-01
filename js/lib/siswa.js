// Membaca dan memeriksa daftar siswa dari Excel. Tidak mengenal Supabase, DOM, maupun pustaka Excel.
import { rapikanKode } from './jadwal.js?v=5c4c0e2';

export const JENIS_KELAMIN = { L: 'Laki-laki', P: 'Perempuan' };
export const MAKS_IMPOR = 500;
/** Rentang wajar placement test. Di luar ini hanya diingatkan, kecuali di luar 0-100. */
export const PT = { pt_grammar: { nama: 'PT Grammar', dari: 0, sampai: 100 }, pt_speaking: { nama: 'PT Speaking', dari: 50, sampai: 70 } };

const KOLOM = {
  full_name: ['nama', 'namasiswa', 'namalengkap'], gender: ['jeniskelamin', 'jeniskelaminlp', 'jk', 'lp', 'kelamin', 'gender'],
  class_code: ['kelas', 'kodekelas', 'class'], pt_grammar: ['ptgrammar'], pt_speaking: ['ptspeaking'],
};
const GENDER = { l: 'L', lakilaki: 'L', pria: 'L', m: 'L', male: 'L', p: 'P', perempuan: 'P', wanita: 'P', f: 'P', female: 'P' };

const teks = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
const huruf = (v) => teks(v).toLowerCase().replace(/[^a-z]/g, '');
const kosong = (v) => ['', '-'].includes(teks(v));
/** Sama dengan private.name_key. */
export const kunciNama = (v) => teks(v).toLowerCase();

/** Hasil: bilangan bulat, null bila kosong, atau undefined bila bukan angka 0-100. */
export function bacaPt(v) {
  if (kosong(v)) return null;
  const s = teks(v).replace(',', '.');
  const n = /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s)) : NaN;
  return n >= 0 && n <= 100 ? n : undefined;
}
export const ingatPt = (k, n) => (n !== null && n !== undefined && (n < PT[k].dari || n > PT[k].sampai) ? `${PT[k].nama} biasanya ${PT[k].dari}-${PT[k].sampai}.` : '');

/** Isi template: [lembar untuk diisi, lembar petunjuk], dalam bentuk write-excel-file. */
export function isiTemplate(kelas) {
  const tebal = (value) => ({ value, type: String, fontWeight: 'bold', wrap: true }), baris = (value) => [{ value, type: String, wrap: true }];
  return [
    { sheet: 'Siswa', stickyRowsCount: 1, columns: [34, 16, 14, 14, 14].map((width) => ({ width })),
      data: [['Nama', 'Jenis Kelamin', 'Kelas', 'PT Grammar', 'PT Speaking'].map(tebal)] },
    { sheet: 'Petunjuk', columns: [{ width: 90 }], data: [
      [tebal('Cara mengisi')],
      baris('Isi lembar "Siswa" mulai baris kedua, satu baris untuk satu siswa. Jangan ubah judul kolomnya.'),
      baris('Nama dan Kelas wajib diisi. Kolom lain boleh kosong.'),
      baris('Jenis Kelamin: L untuk laki-laki, P untuk perempuan.'),
      baris('PT Grammar: 0 sampai 100. PT Speaking: 50 sampai 70.'),
      baris('Siswa yang ikut dua kelas, misalnya PIM dan ISM, ditulis dua baris dengan nama yang sama persis.'),
      baris(`Paling banyak ${MAKS_IMPOR} siswa dalam satu file.`),
      baris(kelas.length ? `Kelas di jadwal periode ini: ${kelas.join(', ')}` : 'Contoh kelas: TAM-A1, PIM-A1, ISM-A1.'),
    ] },
  ];
}

/** lembar: [{ sheet, data: [[sel]] }]. Hasil: { baris: [{ nomor, ...isi mentah }] } atau { pesan }. */
export function bacaLembar(lembar) {
  const urut = [...lembar].sort((a, b) => (huruf(b.sheet) === 'siswa') - (huruf(a.sheet) === 'siswa'));
  for (const { data } of urut) {
    for (let i = 0; i < Math.min(data.length, 10); i += 1) {
      const judul = data[i].map(huruf), letak = {};
      for (const [k, nama] of Object.entries(KOLOM)) letak[k] = judul.findIndex((j) => nama.includes(j));
      if (letak.full_name < 0 || letak.class_code < 0) continue;
      const baris = data.slice(i + 1).map((sel, n) => ({ nomor: i + n + 2, ...Object.fromEntries(Object.entries(letak).map(([k, x]) => [k, x < 0 ? null : sel[x] ?? null])) }))
        .filter((b) => Object.keys(KOLOM).some((k) => !kosong(b[k])));
      if (!baris.length) return { pesan: 'File ini belum berisi siswa. Isi lembar "Siswa" mulai baris kedua.' };
      if (baris.length > MAKS_IMPOR) return { pesan: `File ini berisi ${baris.length} siswa. Paling banyak ${MAKS_IMPOR} dalam satu file.` };
      return { baris };
    }
  }
  return { pesan: 'Kolom "Nama" dan "Kelas" tidak ditemukan. Pakai template yang disediakan.' };
}

/**
 * terdaftar: siswa yang sudah ada di periode ini [{ full_name, class_code }], kelasJadwal: Set kode kelas di jadwal.
 * Hasil tiap baris: { nomor, full_name, gender, class_code, pt_grammar, pt_speaking, salah: [], ingat: [], sudah }
 */
export function periksaSiswa(baris, terdaftar, kelasJadwal) {
  const kunci = (b) => `${kunciNama(b.full_name)}|${rapikanKode(b.class_code)}`;
  const ada = new Set(terdaftar.map(kunci)), terlihat = new Map();
  return baris.map((b) => {
    const h = { nomor: b.nomor, full_name: teks(b.full_name), gender: kosong(b.gender) ? null : GENDER[huruf(b.gender)], class_code: kosong(b.class_code) ? '' : rapikanKode(teks(b.class_code)), salah: [], ingat: [], sudah: false };
    if (h.full_name.length < 2 || h.full_name.length > 80) h.salah.push(h.full_name ? 'Nama harus 2 sampai 80 karakter.' : 'Nama kosong.');
    if (h.gender === undefined) h.salah.push('Jenis kelamin harus L atau P.');
    if (!h.class_code) h.salah.push('Kelas kosong.');
    else if (h.class_code.length > 20) h.salah.push('Kode kelas paling panjang 20 karakter.');
    else if (!kelasJadwal.has(h.class_code)) h.ingat.push(`Kelas ${h.class_code} belum ada di jadwal.`);
    for (const k of Object.keys(PT)) {
      h[k] = bacaPt(b[k]);
      if (h[k] === undefined) h.salah.push(`${PT[k].nama} harus angka 0-100.`);
      else if (ingatPt(k, h[k])) h.ingat.push(ingatPt(k, h[k]));
    }
    if (h.full_name && h.class_code) {
      const sama = terlihat.get(kunci(h));
      if (sama) h.salah.push(`Sama dengan baris ${sama}.`);
      else terlihat.set(kunci(h), h.nomor);
      h.sudah = ada.has(kunci(h));
    }
    return h;
  });
}
