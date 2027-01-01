// PG-009, bagian daftar periode
import { periksaAksesUlang } from '../auth.js?v=e6dacdc';
import { PER_HALAMAN, copyPeriod, deletePeriod, listPeriods, savePeriod } from '../services/periods.js?v=e6dacdc';
import { lamaHari, tambahHari, tampilTanggal } from '../lib/tanggal.js?v=e6dacdc';
import { konfirmasi } from '../ui/dialog.js?v=e6dacdc';
import { barisTabel, buat, tombolAksi } from '../ui/dom.js?v=e6dacdc';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=e6dacdc';
import { toast } from '../ui/kerangka.js?v=e6dacdc';

const $ = (id) => document.getElementById(id);
const LAMA_AWAL = 30, LAMA_MAKS = 93;
export const STATUS = { draf: 'Draf', aktif: 'Aktif', selesai: 'Selesai' };
export const rentang = (p) => `${tampilTanggal(p.start_date)} - ${tampilTanggal(p.end_date)}`;
const alamat = (id) => `./jadwal.html?periode=${id}`;

export async function halamanDaftar(profil) {
  $('bagian-daftar').hidden = false;
  const form = $('form-periode');
  let halaman = 1;
  let tujuan = { mode: 'tambah' }; // mode: tambah, ubah, atau salin; p: periode asalnya

  function barisPeriode(p) {
    const aksi = buat('div', 'aksi');
    const buka = buat('a', 'tombol tombol-kecil', p.status === 'selesai' ? 'Lihat jadwal' : 'Buka jadwal');
    buka.href = alamat(p.id);
    buka.setAttribute('aria-label', `${buka.textContent}: ${p.name}`);
    aksi.append(buka, tombolAksi('Salin', p.name, () => bukaForm('salin', p)));
    if (p.status === 'draf') {
      aksi.append(tombolAksi('Ubah', p.name, () => bukaForm('ubah', p)), tombolAksi('Hapus', p.name, (b) => hapus(p, b)));
    }
    return barisTabel([['Nama', buat('strong', '', p.name)], ['Tanggal', rentang(p)],
      ['Status', buat('span', `label status-${p.status}`, STATUS[p.status])], ['Tindakan', aksi]]);
  }

  async function muat() {
    $('gagal').hidden = true;
    $('periode').setAttribute('aria-busy', 'true');
    const hasil = await listPeriods({ page: halaman });
    $('periode').setAttribute('aria-busy', 'false');
    if (!hasil.ok) {
      $('gagal-teks').textContent = hasil.error.message;
      $('gagal').hidden = false;
      return periksaAksesUlang(hasil.error, profil);
    }
    const { rows, total } = hasil.data;
    const akhir = Math.max(1, Math.ceil(total / PER_HALAMAN));
    if (halaman > akhir) { halaman = akhir; return muat(); }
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
    toast(hasil.ok ? `${p.name} dihapus` : hasil.error.message);
    if (!hasil.ok) await periksaAksesUlang(hasil.error, profil);
    muat();
  }

  // ----- Formulir: tambah, ubah, salin -----
  const el = form.elements;
  let selesaiDiisi = false; // tanggal selesai mengikuti tanggal mulai sampai diisi sendiri

  function perbaruiLama() {
    const [a, b] = [el.mulai.value, el.selesai.value];
    $('lama').textContent = a && b && b >= a ? `Lama periode ${lamaHari(a, b)} hari.` : '';
  }
  function saranSelesai() {
    if (el.mulai.value && !selesaiDiisi) el.selesai.value = tambahHari(el.mulai.value, LAMA_AWAL - 1);
    perbaruiLama();
  }
  el.mulai.addEventListener('input', saranSelesai);
  el.selesai.addEventListener('input', () => { selesaiDiisi = el.selesai.value !== ''; perbaruiLama(); });

  function bukaForm(mode, p = null) {
    tujuan = { mode, p };
    form.reset();
    tampilkanSalah(form, {});
    pesanForm($('pesan-periode'));
    selesaiDiisi = mode === 'ubah';
    $('judul-periode').textContent = { tambah: 'Tambah periode', ubah: `Ubah ${p?.name}`, salin: `Salin ${p?.name}` }[mode];
    $('info-salin').hidden = mode !== 'salin';
    if (mode === 'ubah') [el['nama-periode'].value, el.mulai.value, el.selesai.value] = [p.name, p.start_date, p.end_date];
    if (mode === 'salin') el.mulai.value = tambahHari(p.end_date, 1);
    saranSelesai();
    $('dialog-periode').showModal();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tombol = form.querySelector('[type=submit]');
    if (tombol.disabled) return;
    pesanForm($('pesan-periode'));
    const isi = { name: el['nama-periode'].value.trim(), start_date: el.mulai.value, end_date: el.selesai.value };
    const salah = {};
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
      if (hasil.error.code === 'PERIOD_OVERLAP') tampilkanSalah(form, { mulai: hasil.error.message });
      else pesanForm($('pesan-periode'), hasil.error.message);
      return periksaAksesUlang(hasil.error, profil);
    }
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
