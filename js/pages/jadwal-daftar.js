// PG-009, bagian daftar periode
import { periksaAksesUlang } from '../auth.js?v=8c1f2d8';
import { PER_HALAMAN, copyPeriod, deactivatePeriod, deletePeriod, endPeriod, listPeriods, periodStarted, savePeriod } from '../services/periods.js?v=8c1f2d8';
import { listPrograms } from '../services/settings.js?v=8c1f2d8';
import { PROGRAM_PERIODE } from '../lib/jadwal.js?v=8c1f2d8';
import { lamaHari, tambahHari, tampilTanggal } from '../lib/tanggal.js?v=8c1f2d8';
import { konfirmasi } from '../ui/dialog.js?v=8c1f2d8';
import { barisTabel, buat, tombolAksi } from '../ui/dom.js?v=8c1f2d8';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=8c1f2d8';
import { titipToast, toast } from '../ui/kerangka.js?v=8c1f2d8';

const $ = (id) => document.getElementById(id);
const LAMA_MAKS = 93;
const JEDA_SALIN = 14; // periode baru dibuka dua kali sebulan
export const STATUS = { draf: 'Draf', aktif: 'Aktif', selesai: 'Selesai' };
export const rentang = (p) => `${tampilTanggal(p.start_date)} - ${tampilTanggal(p.end_date)}`;
const alamat = (id) => `./jadwal.html?periode=${id}`;

export async function halamanDaftar(profil) {
  $('bagian-daftar').hidden = false;
  const form = $('form-periode');
  let halaman = 1;
  let program = []; // semua program, termasuk yang nonaktif
  let berjalan = new Map(); // id periode aktif -> sudah ada kelas yang mulai
  let tujuan = { mode: 'tambah' }; // mode: tambah, ubah, atau salin; p: periode asalnya

  function barisPeriode(p) {
    const aksi = buat('div', 'aksi');
    const buka = buat('a', `tombol tombol-kecil tombol-kedua berikon ikon-${p.status === 'selesai' ? 'lihat' : 'jadwal'}`, p.status === 'selesai' ? 'Lihat jadwal' : 'Buka jadwal');
    buka.href = alamat(p.id);
    buka.setAttribute('aria-label', `${buka.textContent}: ${p.name}`);
    aksi.append(buka, tombolAksi('Salin', p.name, () => bukaForm('salin', p)));
    if (p.status === 'draf') {
      aksi.append(tombolAksi('Ubah', p.name, () => bukaForm('ubah', p)), tombolAksi('Hapus', p.name, (b) => hapus(p, b)));
    }
    if (berjalan.get(p.id) === false) aksi.append(tombolAksi('Kembalikan ke Draf', p.name, (b) => keDraf(p, b)));
    if (berjalan.get(p.id) === true) aksi.append(tombolAksi('Akhiri lebih awal', p.name, () => bukaAkhiri(p)));
    return barisTabel([['Nama', buat('strong', '', p.name)], ['Program', PROGRAM_PERIODE[p.program]?.nama ?? '-'], ['Tanggal', rentang(p)],
      ['Status', buat('span', `label status-${p.status}`, STATUS[p.status])], ['Tindakan', aksi]]);
  }

  async function muat() {
    $('gagal').hidden = true;
    $('periode').setAttribute('aria-busy', 'true');
    const [hasil, prog] = await Promise.all([listPeriods({ page: halaman }), listPrograms()]);
    $('periode').setAttribute('aria-busy', 'false');
    if (prog.ok) program = prog.data;
    if (!hasil.ok) {
      $('gagal-teks').textContent = hasil.error.message;
      $('gagal').hidden = false;
      return periksaAksesUlang(hasil.error, profil);
    }
    const { rows, total } = hasil.data;
    const akhir = Math.max(1, Math.ceil(total / PER_HALAMAN));
    if (halaman > akhir) { halaman = akhir; return muat(); }
    const aktif = rows.filter((p) => p.status === 'aktif');
    const mulai = await Promise.all(aktif.map((p) => periodStarted(p.id)));
    berjalan = new Map(aktif.flatMap((p, i) => (mulai[i].ok ? [[p.id, mulai[i].data]] : [])));
    $('baris-periode').replaceChildren(...rows.map(barisPeriode));
    $('periode').hidden = total === 0;
    $('kosong').hidden = total > 0;
    $('halaman').hidden = akhir === 1;
    $('halaman-teks').textContent = `Halaman ${halaman} dari ${akhir}`;
    $('sebelum').disabled = halaman === 1;
    $('sesudah').disabled = halaman === akhir;
  }

  async function hapus(p, tombol) {
    if (!(await konfirmasi({
      judul: `Hapus ${p.name}?`,
      teks: 'Periode Draf ini dan semua baris jadwalnya dihapus permanen.',
      lanjut: 'Hapus periode',
    }))) return;
    const hasil = await selamaMengirim(tombol, 'Menghapus...', () => deletePeriod(p.id));
    toast(hasil.ok ? `${p.name} dihapus` : hasil.error.message, hasil.ok);
    if (!hasil.ok) await periksaAksesUlang(hasil.error, profil);
    muat();
  }

  // ----- Periode aktif -----
  async function keDraf(p, tombol) {
    if (!(await konfirmasi({
      judul: `Kembalikan ${p.name} ke Draf?`, lanjut: 'Kembalikan ke Draf',
      teks: 'Semua sesi periode ini dihapus, termasuk tutor pengganti dan pembatalan yang sudah diatur, dan tutor tidak melihatnya lagi. '
        + 'Jadwal mingguan tetap ada, dan sesinya dibuat ulang saat periode diaktifkan lagi.',
    }))) return;
    const hasil = await selamaMengirim(tombol, 'Mengembalikan...', () => deactivatePeriod(p.id));
    toast(hasil.ok ? `${p.name} kembali menjadi Draf, ${hasil.data} sesi dihapus` : hasil.error.message, hasil.ok);
    if (!hasil.ok) await periksaAksesUlang(hasil.error, profil);
    muat();
  }

  const formAkhiri = $('form-akhiri');
  let diakhiri = null;
  function bukaAkhiri(p) {
    diakhiri = p;
    formAkhiri.reset();
    tampilkanSalah(formAkhiri, {});
    pesanForm($('pesan-akhiri'));
    $('judul-akhiri').textContent = `Akhiri ${p.name} lebih awal?`;
    $('dialog-akhiri').showModal();
  }
  formAkhiri.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tombol = formAkhiri.querySelector('[type=submit]');
    if (tombol.disabled) return;
    pesanForm($('pesan-akhiri'));
    const reason = formAkhiri.elements['alasan-akhiri'].value.trim();
    if (tampilkanSalah(formAkhiri, reason.length < 3 ? { 'alasan-akhiri': 'Isi alasan minimal 3 karakter.' } : {})) return;
    const hasil = await selamaMengirim(tombol, 'Mengakhiri...', () => endPeriod(diakhiri.id, reason));
    if (!hasil.ok) {
      pesanForm($('pesan-akhiri'), hasil.error.message);
      return periksaAksesUlang(hasil.error, profil);
    }
    $('dialog-akhiri').close();
    toast(`${diakhiri.name} diakhiri, ${hasil.data} sesi dibatalkan`);
    muat();
  });
  $('tutup-akhiri').addEventListener('click', () => $('dialog-akhiri').close());

  // ----- Formulir: tambah, ubah, salin -----
  const el = form.elements;
  let selesaiDiisi = false; // tanggal selesai mengikuti tanggal mulai sampai diisi sendiri

  function perbaruiLama() {
    const [a, b] = [el.mulai.value, el.selesai.value];
    $('lama').textContent = a && b && b >= a ? `Lama periode ${lamaHari(a, b)} hari.` : '';
  }
  function saranSelesai() {
    if (el.mulai.value && !selesaiDiisi) el.selesai.value = tambahHari(el.mulai.value, (PROGRAM_PERIODE[el.program.value]?.lama ?? 26) - 1);
    perbaruiLama();
  }
  el.mulai.addEventListener('input', saranSelesai);
  el.program.addEventListener('change', saranSelesai);
  el.selesai.addEventListener('input', () => { selesaiDiisi = el.selesai.value !== ''; perbaruiLama(); });

  function bukaForm(mode, p = null) {
    tujuan = { mode, p };
    form.reset();
    tampilkanSalah(form, {});
    pesanForm($('pesan-periode'));
    selesaiDiisi = mode === 'ubah';
    $('judul-periode').textContent = { tambah: 'Tambah periode', ubah: `Ubah ${p?.name}`, salin: `Salin ${p?.name}` }[mode];
    $('info-salin').hidden = mode !== 'salin';
    // Program nonaktif hanya muncul bila periode yang diubah memang sudah memakainya
    const pakai = program.filter((x) => x.is_active || (mode === 'ubah' && x.id === p.program));
    el.program.replaceChildren(...pakai.map((x) => new Option(`${PROGRAM_PERIODE[x.id].nama} - ${x.name}`, x.id)));
    if (mode === 'ubah' && !p.program) el.program.prepend(new Option('Tanpa program (periode lama)', ''));
    el.program.value = mode === 'ubah' ? p.program ?? '' : 'pim';
    if (mode === 'salin' && pakai.some((x) => x.id === p.program)) el.program.value = p.program;
    if (mode === 'ubah') [el['nama-periode'].value, el.mulai.value, el.selesai.value] = [p.name, p.start_date, p.end_date];
    if (mode === 'salin') el.mulai.value = tambahHari(p.start_date, JEDA_SALIN);
    saranSelesai();
    $('dialog-periode').showModal();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tombol = form.querySelector('[type=submit]');
    if (tombol.disabled) return;
    pesanForm($('pesan-periode'));
    const isi = { name: el['nama-periode'].value.trim(), program: el.program.value || null, start_date: el.mulai.value, end_date: el.selesai.value };
    const salah = {};
    if (!isi.program && (tujuan.mode !== 'ubah' || tujuan.p.program)) salah.program = 'Pilih program.';
    if (isi.name.length < 2) salah['nama-periode'] = 'Nama minimal 2 karakter.';
    if (!isi.start_date) salah.mulai = 'Isi tanggal mulai.';
    if (!isi.end_date) salah.selesai = 'Isi tanggal selesai.';
    else if (isi.start_date && isi.end_date < isi.start_date) salah.selesai = 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
    else if (isi.start_date && lamaHari(isi.start_date, isi.end_date) > LAMA_MAKS) salah.selesai = `Periode paling lama ${LAMA_MAKS} hari.`;
    if (tampilkanSalah(form, salah)) return;
    const { mode, p } = tujuan;
    const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => (
      mode === 'salin' ? copyPeriod(p.id, isi) : savePeriod(mode === 'ubah' ? p.id : null, isi)));
    if (!hasil.ok) {
      if (hasil.error.code === 'PROGRAM_INACTIVE') tampilkanSalah(form, { program: hasil.error.message });
      else pesanForm($('pesan-periode'), hasil.error.message);
      return periksaAksesUlang(hasil.error, profil);
    }
    if (mode !== 'ubah') titipToast(mode === 'salin' ? 'Periode tersalin sebagai Draf' : 'Periode dibuat, sekarang isi jadwalnya');
    if (mode !== 'ubah') return location.assign(alamat(mode === 'salin' ? hasil.data : hasil.data.id));
    $('dialog-periode').close();
    toast('Periode tersimpan');
    muat();
  });

  $('batal-periode').addEventListener('click', () => $('dialog-periode').close());
  $('tambah').addEventListener('click', () => bukaForm('tambah'));
  $('ulang').addEventListener('click', muat);
  $('sebelum').addEventListener('click', () => { halaman -= 1; muat(); });
  $('sesudah').addEventListener('click', () => { halaman += 1; muat(); });
  await muat();
}
