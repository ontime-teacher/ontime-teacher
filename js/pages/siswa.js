// Menu Siswa: daftar siswa per periode, tambah satu per satu, impor Excel, pindah kelas, dan berhenti.
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=8c1f2d8';
import { getPeriod, listPeriods, listSchedules } from '../services/periods.js?v=8c1f2d8';
import { addStudents, deleteEnrollment, findStudents, listEnrollments, setStopped, updateEnrollment } from '../services/siswa.js?v=8c1f2d8';
import { rapikanKode } from '../lib/jadwal.js?v=8c1f2d8';
import { bacaLembar, bacaPt, ingatPt, isiTemplate, kunciNama, periksaSiswa } from '../lib/siswa.js?v=8c1f2d8';
import { hariIni, tampilTanggal } from '../lib/tanggal.js?v=8c1f2d8';
import { konfirmasi } from '../ui/dialog.js?v=8c1f2d8';
import { barisTabel, buat, tombolAksi } from '../ui/dom.js?v=8c1f2d8';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=8c1f2d8';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=8c1f2d8';
import { gambarJalur, periodeAwal, periodeTerakhir, pilihanPeriode } from '../ui/periode.js?v=8c1f2d8';
import { unduh } from '../ui/unduh.js?v=8c1f2d8';

const $ = (id) => document.getElementById(id);
const form = $('form-siswa'), el = form.elements;
pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const alamat = new URLSearchParams(location.search);
let periode = new Map(), pilihan = alamat.get('periode') ?? periodeTerakhir(), daftar = [], kelasJadwal = new Set(), diubah = null, permintaan = 0;

// ----- Daftar -----
async function muatPeriode() {
  const hasil = await listPeriods();
  if (!hasil.ok) return hasil;
  const rows = hasil.data.rows;
  if (pilihan && !rows.some((p) => p.id === pilihan)) {
    const satu = await getPeriod(pilihan);
    if (satu.ok) rows.push(satu.data); else pilihan = '';
  }
  periode = new Map(rows.map((p) => [p.id, p]));
  pilihan = periodeAwal(rows, pilihan, hariIni());
  $('periode').replaceChildren(...rows.map(pilihanPeriode));
  $('periode').value = pilihan;
  return hasil;
}

async function muat() {
  const ke = permintaan += 1;
  $('gagal').hidden = true;
  $('daftar').setAttribute('aria-busy', 'true');
  let salah = null;
  if (!periode.size) { const p = await muatPeriode(); if (!p.ok) salah = p; }
  gambarJalur($('jalur'), pilihan, 'siswa');
  if (!salah && pilihan) {
    const [s, j] = await Promise.all([listEnrollments(pilihan), listSchedules(pilihan)]);
    if (ke !== permintaan) return;
    salah = [s, j].find((h) => !h.ok) ?? null;
    if (!salah) {
      daftar = s.data;
      kelasJadwal = new Set(j.data.map((b) => b.class_code).filter(Boolean));
    }
  }
  if (ke !== permintaan) return;
  $('daftar').setAttribute('aria-busy', 'false');
  for (const x of ['tambah', 'impor']) $(x).disabled = Boolean(salah) || !pilihan;
  if (salah) {
    $('gagal-teks').textContent = salah.error.message;
    $('gagal').hidden = false;
    $('tabel').hidden = $('kosong').hidden = $('ringkas').hidden = true;
    return periksaAksesUlang(salah.error, profil);
  }
  const kelas = [...new Set(daftar.map((x) => x.class_code))], dulu = $('kelas').value;
  $('kelas').replaceChildren(new Option('Semua kelas', ''), ...kelas.map((k) => new Option(k, k)));
  $('kelas').value = kelas.includes(dulu) ? dulu : '';
  $('daftar-kelas').replaceChildren(...[...new Set([...kelasJadwal, ...kelas])].sort((a, b) => a.localeCompare(b, 'id', { numeric: true })).map((k) => new Option(k, k)));
  tampilkan();
}

function tampilkan() {
  const cari = kunciNama($('cari').value), kelas = $('kelas').value;
  const tampil = daftar.filter((x) => (!kelas || x.class_code === kelas) && kunciNama(x.full_name).includes(cari));
  $('baris').replaceChildren(...tampil.map((x) => {
    const aksi = buat('div', 'aksi'), kode = buat('div', 'tumpuk'), status = buat('div', 'tumpuk');
    kode.append(buat('strong', 'kode-kelas', x.class_code));
    if (!kelasJadwal.has(x.class_code)) kode.append(buat('span', 'ingat', 'Belum ada di jadwal'));
    status.append(buat('span', x.stopped_on ? 'label' : 'label status-aktif', x.stopped_on ? 'Berhenti' : 'Aktif'));
    if (x.stopped_on) status.append(buat('span', 'kecil redup', `Mulai ${tampilTanggal(x.stopped_on)}`));
    const objek = `${x.full_name}, ${x.class_code}`;
    aksi.append(tombolAksi('Ubah', objek, () => bukaForm(x)),
      x.stopped_on ? tombolAksi('Ikut lagi', objek, () => ikutLagi(x)) : tombolAksi('Berhenti', objek, () => bukaBerhenti(x)),
      tombolAksi('Hapus', objek, () => hapus(x)));
    return barisTabel([['Nama', buat('strong', '', x.full_name)], ['L/P', x.gender ?? '-'], ['Kelas', kode],
      ['PT Grammar', String(x.pt_grammar ?? '-')], ['PT Speaking', String(x.pt_speaking ?? '-')], ['Status', status], ['Tindakan', aksi]]);
  }));
  const berhenti = tampil.filter((x) => x.stopped_on).length;
  $('ringkas').textContent = `${tampil.length} siswa${berhenti ? `, ${berhenti} berhenti` : ''}`;
  $('ringkas').hidden = $('tabel').hidden = tampil.length === 0;
  $('kosong').hidden = tampil.length > 0;
  $('kosong').textContent = !pilihan ? 'Belum ada periode. Buat periode dulu di menu Jadwal.'
    : daftar.length ? 'Tidak ada siswa yang cocok.' : 'Belum ada siswa di periode ini. Tambah satu per satu, atau impor dari Excel.';
}

$('periode').addEventListener('change', () => {
  pilihan = $('periode').value;
  history.replaceState(null, '', `./siswa.html?periode=${pilihan}`);
  daftar = [];
  for (const x of ['tabel', 'ringkas', 'kosong']) $(x).hidden = true;
  muat();
});
$('kelas').addEventListener('change', tampilkan);
$('cari').addEventListener('input', tampilkan);
$('ulang').addEventListener('click', muat);

// ----- Siswa lama -----
/** Pilihan "siswa lama" atau "siswa baru" untuk nama yang pernah terdaftar. Yang terbaru menjadi pilihan awal. */
function isiSambung(select, cocok) {
  select.replaceChildren(...cocok.map((c) => new Option(`Siswa lama: ${c.class_code}, ${c.period_name}`, c.student_id)), new Option('Siswa baru, hanya namanya sama', ''));
}

// ----- Tambah dan ubah -----
let namaDiperiksa = null; // nama yang siswa lamanya sudah ditawarkan

function aturSambung(cocok = []) {
  isiSambung($('sambung'), cocok);
  $('kolom-sambung').hidden = cocok.length === 0;
}
function bukaForm(x = null) {
  diubah = x;
  namaDiperiksa = null;
  form.reset();
  aturSambung();
  tampilkanSalah(form, {});
  pesanForm($('pesan-siswa'));
  $('judul-siswa').textContent = x ? 'Ubah siswa' : 'Tambah siswa';
  $('bantu-kode').textContent = x ? 'Ganti kode ini untuk memindahkan siswa ke kelas lain. Datanya ikut terbawa.' : 'Misalnya TAM-A1, PIM-A1, atau ISM-A1.';
  if (x) {
    el.nama.value = x.full_name;
    el.gender.value = x.gender ?? '';
    el.kode.value = x.class_code;
    el.grammar.value = x.pt_grammar ?? '';
    el.speaking.value = x.pt_speaking ?? '';
  } else el.kode.value = $('kelas').value;
  ingatkan();
  $('dialog-siswa').showModal();
}
function ingatkan() {
  const kode = rapikanKode(el.kode.value);
  $('ingat-kode').textContent = kode && !kelasJadwal.has(kode) ? 'Kelas ini belum ada di jadwal. Tetap boleh disimpan.' : '';
  $('ingat-speaking').textContent = ingatPt('pt_speaking', bacaPt(el.speaking.value));
}
for (const x of [el.kode, el.speaking]) x.addEventListener('input', ingatkan);
el.nama.addEventListener('input', () => { if (!diubah && kunciNama(el.nama.value) !== namaDiperiksa) { namaDiperiksa = null; aturSambung(); } });
$('tambah').addEventListener('click', () => bukaForm());
$('batal-siswa').addEventListener('click', () => $('dialog-siswa').close());

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = form.querySelector('[type=submit]');
  if (tombol.disabled) return;
  pesanForm($('pesan-siswa'));
  const isi = {
    full_name: el.nama.value.trim().replace(/\s+/g, ' '), gender: el.gender.value || null, class_code: rapikanKode(el.kode.value),
    pt_grammar: bacaPt(el.grammar.value), pt_speaking: bacaPt(el.speaking.value),
  };
  const salah = {};
  if (isi.full_name.length < 2) salah.nama = 'Isi nama minimal 2 karakter.';
  if (!isi.class_code) salah.kode = 'Isi kode kelas.';
  if (isi.pt_grammar === undefined) salah.grammar = 'Isi angka 0 sampai 100.';
  if (isi.pt_speaking === undefined) salah.speaking = 'Isi angka 0 sampai 100.';
  if (tampilkanSalah(form, salah)) return;
  let tanya = false;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', async () => {
    if (diubah) return updateEnrollment(diubah.id, isi);
    if (namaDiperiksa === null) {
      const cocok = await findStudents([isi.full_name]);
      if (!cocok.ok) return cocok;
      namaDiperiksa = kunciNama(isi.full_name);
      if (cocok.data.length) { aturSambung(cocok.data); tanya = true; return cocok; }
    }
    return addStudents(pilihan, [{ ...isi, student_id: $('sambung').value || null }]);
  });
  if (!hasil.ok) {
    pesanForm($('pesan-siswa'), hasil.error.message);
    return periksaAksesUlang(hasil.error, profil);
  }
  if (tanya) return $('sambung').focus();
  $('dialog-siswa').close();
  toast('Siswa tersimpan');
  await muat();
});

// ----- Berhenti, ikut lagi, hapus -----
async function jalankan(kerja, sukses) {
  const hasil = await kerja();
  toast(hasil.ok ? sukses : hasil.error.message, hasil.ok);
  if (!hasil.ok) await periksaAksesUlang(hasil.error, profil);
  await muat();
}
const formHenti = $('form-berhenti');
let dihentikan = null;
function bukaBerhenti(x) {
  const p = periode.get(pilihan), kini = hariIni();
  dihentikan = x;
  tampilkanSalah(formHenti, {});
  pesanForm($('pesan-berhenti'));
  $('teks-berhenti').textContent = `${x.full_name}, kelas ${x.class_code}. Nilai sebelum tanggal ini tetap ada. Nilai sejak tanggal ini dihitung 0.`;
  const t = formHenti.elements.tanggal;
  t.min = p.start_date;
  t.max = p.end_date;
  t.value = kini < p.start_date ? p.start_date : kini > p.end_date ? p.end_date : kini;
  $('dialog-berhenti').showModal();
}
$('batal-berhenti').addEventListener('click', () => $('dialog-berhenti').close());
formHenti.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = formHenti.querySelector('[type=submit]'), t = formHenti.elements.tanggal;
  if (tombol.disabled) return;
  if (tampilkanSalah(formHenti, t.value && t.value >= t.min && t.value <= t.max ? {} : { tanggal: `Pilih tanggal ${tampilTanggal(t.min)} sampai ${tampilTanggal(t.max)}.` })) return;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => setStopped(dihentikan.id, t.value));
  if (!hasil.ok) {
    pesanForm($('pesan-berhenti'), hasil.error.message);
    return periksaAksesUlang(hasil.error, profil);
  }
  $('dialog-berhenti').close();
  toast('Siswa ditandai berhenti');
  await muat();
});
async function ikutLagi(x) {
  if (!(await konfirmasi({ judul: `${x.full_name} ikut lagi?`, teks: 'Tanda berhenti dihapus, sehingga siswa kembali aktif di kelas ini.', lanjut: 'Ikut lagi' }))) return;
  await jalankan(() => setStopped(x.id, null), 'Siswa kembali aktif');
}
async function hapus(x) {
  if (!(await konfirmasi({ judul: `Hapus ${x.full_name} dari ${x.class_code}?`, teks: 'Pakai ini hanya bila salah memasukkan data. Untuk siswa yang tidak lanjut, pakai Berhenti supaya datanya tetap ada. Nilai siswa di kelas ini ikut terhapus.', lanjut: 'Hapus' }))) return;
  await jalankan(() => deleteEnrollment(x.id), 'Siswa dihapus');
}

// ----- Impor Excel -----
let siap = [], berkasKe = 0;
function aturImpor(pesan = '') {
  siap = [];
  pesanForm($('pesan-impor'), pesan);
  $('hasil-impor').hidden = true;
  $('simpan-impor').disabled = true;
  $('simpan-impor').textContent = 'Impor';
}
$('impor').addEventListener('click', () => {
  berkasKe += 1;
  $('berkas').value = '';
  aturImpor();
  $('teks-impor').textContent = `Siswa dimasukkan ke periode ${periode.get(pilihan).name}.`;
  $('dialog-impor').showModal();
});
$('batal-impor').addEventListener('click', () => $('dialog-impor').close());
$('template').addEventListener('click', async () => {
  try {
    await selamaMengirim($('template'), 'Membuat file...', async () => {
      const { default: tulis } = await import('../vendor/write-excel-file.js?v=8c1f2d8');
      unduh(await tulis(isiTemplate([...kelasJadwal].sort())).toBlob(), 'template-siswa.xlsx');
    });
  } catch { toast('Template gagal dibuat. Periksa internet lalu coba lagi.', false); }
});

$('berkas').addEventListener('change', async () => {
  const f = $('berkas').files[0], ke = berkasKe += 1;
  aturImpor();
  if (!f) return;
  if (!/\.xlsx$/i.test(f.name)) return aturImpor('Pilih file Excel berakhiran .xlsx.');
  if (f.size > 2 * 1024 * 1024) return aturImpor('File terlalu besar. Paling besar 2 MB.');
  $('status-impor').textContent = 'Membaca file...';
  let isi;
  try {
    const { default: baca } = await import('../vendor/read-excel-file.js?v=8c1f2d8');
    isi = bacaLembar(await baca(f));
  } catch { isi = { pesan: 'File ini tidak bisa dibaca. Simpan ulang dari Excel sebagai .xlsx, lalu coba lagi.' }; }
  let cocok = null;
  const diperiksa = isi.baris && periksaSiswa(isi.baris, daftar, kelasJadwal);
  if (diperiksa) cocok = await findStudents(diperiksa.filter((b) => !b.salah.length && !b.sudah).map((b) => b.full_name));
  if (ke !== berkasKe) return; // file lain sudah dipilih
  $('status-impor').textContent = '';
  if (isi.pesan || !cocok.ok) return aturImpor(isi.pesan ?? cocok.error.message);
  tampilkanImpor(diperiksa, cocok.data);
});

function tampilkanImpor(baris, lama) {
  const salah = baris.filter((b) => b.salah.length), sudah = baris.filter((b) => !b.salah.length && b.sudah);
  siap = baris.filter((b) => !b.salah.length && !b.sudah);
  const isiBaris = (b) => {
    const ket = buat('div', 'tumpuk');
    for (const t of b.salah) ket.append(buat('span', 'salah', t));
    if (!b.salah.length && b.sudah) ket.append(buat('span', 'redup kecil', 'Sudah ada di kelas ini, dilewati'));
    else if (!b.salah.length) {
      const cocok = lama.filter((c) => kunciNama(c.full_name) === kunciNama(b.full_name));
      if (cocok.length) {
        b.pilih = buat('select', 'masukan');
        b.pilih.setAttribute('aria-label', `Siswa lama atau baru: ${b.full_name}`);
        isiSambung(b.pilih, cocok);
        ket.append(b.pilih);
      } else ket.append(buat('span', 'kecil', 'Siswa baru'));
      for (const t of b.ingat) ket.append(buat('span', 'ingat', t));
    }
    return barisTabel([['Baris', String(b.nomor)], ['Nama', buat('strong', '', b.full_name || '-')], ['L/P', b.gender ?? '-'], ['Kelas', buat('span', 'kode-kelas', b.class_code || '-')],
      ['PT', `${b.pt_grammar ?? '-'} / ${b.pt_speaking ?? '-'}`], ['Keterangan', ket]]);
  };
  $('baris-impor').replaceChildren(...[...salah, ...siap, ...sudah].map(isiBaris));
  $('ringkas-impor').textContent = [`${siap.length} siap diimpor`, sudah.length && `${sudah.length} sudah ada`, salah.length && `${salah.length} perlu diperbaiki`].filter(Boolean).join(', ');
  pesanForm($('pesan-impor'), salah.length ? `${salah.length} baris perlu diperbaiki. Perbaiki di Excel, simpan, lalu pilih filenya lagi. Belum ada yang disimpan.`
    : siap.length ? '' : 'Semua siswa di file ini sudah ada di periode ini.');
  $('hasil-impor').hidden = false;
  $('simpan-impor').disabled = salah.length > 0 || siap.length === 0;
  $('simpan-impor').textContent = siap.length ? `Impor ${siap.length} siswa` : 'Impor';
}

$('simpan-impor').addEventListener('click', async () => {
  const rows = siap.map((b) => ({ student_id: b.pilih?.value || null, full_name: b.full_name, gender: b.gender, class_code: b.class_code, pt_grammar: b.pt_grammar, pt_speaking: b.pt_speaking }));
  const hasil = await selamaMengirim($('simpan-impor'), 'Mengimpor...', () => addStudents(pilihan, rows));
  if (!hasil.ok) {
    pesanForm($('pesan-impor'), `${hasil.error.message} Belum ada yang disimpan.`);
    return periksaAksesUlang(hasil.error, profil);
  }
  $('dialog-impor').close();
  toast(`${hasil.data} siswa diimpor`);
  await muat();
});

await muat();
