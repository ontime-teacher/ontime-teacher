// PG-014 Pengaturan
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=6eb943f';
import { segarkanLogo, setLogo } from '../services/branding.js?v=6eb943f';
import { getSettings, listLessonSlots, saveLessonSlot, updateSettings } from '../services/settings.js?v=6eb943f';
import { hapusBaris, listUnused } from '../services/tabel.js?v=6eb943f';
import { keLogo } from '../lib/image.js?v=6eb943f';
import { PROGRAM, jam } from '../lib/jadwal.js?v=6eb943f';
import { konfirmasi } from '../ui/dialog.js?v=6eb943f';
import { barisTabel, buat, tombolAksi } from '../ui/dom.js?v=6eb943f';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=6eb943f';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=6eb943f';

const $ = (id) => document.getElementById(id);
const BATAS = {
  tolerance_minutes: [0, 60], open_before_minutes: [0, 60], reminder_minutes: [1, 60],
  reminder_move_minutes: [1, 60], staff_alert_minutes: [1, 60], correction_days: [1, 30],
};

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });

// ----- Logo -----
const MAKS_FILE = 5 * 1024 * 1024;
const formLogo = $('form-logo');
const simpanLogo = formLogo.querySelector('[type=submit]');
let logoBaru = null;

function gambarLogo() {
  const { logo } = window.logoOnTime.baca();
  $('pratinjau-logo').src = logoBaru ?? logo ?? './img/logo.png';
  $('pratinjau-logo').alt = logoBaru ? 'Pratinjau logo baru, belum disimpan' : 'Logo yang dipakai sekarang';
  $('pratinjau-logo').classList.toggle('logo-kustom', Boolean(logoBaru ?? logo));
  $('logo-bawaan').hidden = !logo;
  simpanLogo.disabled = !logoBaru;
}

$('file-logo').addEventListener('change', async () => {
  const [file] = $('file-logo').files;
  logoBaru = null;
  let salah = '';
  if (file && !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) salah = 'Pilih gambar PNG, JPG, atau WebP.';
  else if (file && file.size > MAKS_FILE) salah = 'Ukuran gambar maksimal 5 MB.';
  else if (file) {
    const logo = await keLogo(file);
    if ($('file-logo').files[0] !== file) return; // sudah memilih file lain
    logoBaru = logo;
    if (!logo) salah = 'Gambar ini tidak bisa dibaca. Coba file lain.';
  }
  tampilkanSalah(formLogo, salah ? { 'file-logo': salah } : {});
  gambarLogo();
});

async function kirimLogo(tombol, logo, pesan) {
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => setLogo(logo));
  toast(hasil.ok ? pesan : hasil.error.message, hasil.ok);
  if (hasil.ok) {
    logoBaru = null;
    formLogo.reset();
  } else await periksaAksesUlang(hasil.error, profil);
  gambarLogo();
}
formLogo.addEventListener('submit', (e) => {
  e.preventDefault();
  if (logoBaru && !simpanLogo.disabled) kirimLogo(simpanLogo, logoBaru, 'Logo tersimpan');
});
$('logo-bawaan').addEventListener('click', async () => {
  if (await konfirmasi({ judul: 'Kembali ke ikon jam?', teks: 'Logo sekarang dihapus dari aplikasi untuk semua pengguna.', lanjut: 'Pakai ikon jam' })) {
    kirimLogo($('logo-bawaan'), null, 'Logo kembali ke ikon jam');
  }
});
gambarLogo();
segarkanLogo({ paksa: true }).then(gambarLogo);

// ----- Nilai pengaturan -----
const form = $('form-pengaturan');
let versi = null;

async function muatPengaturan() {
  const hasil = await getSettings();
  if (!hasil.ok) {
    pesanForm($('pesan-pengaturan'), hasil.error.message);
    return periksaAksesUlang(hasil.error, profil);
  }
  versi = hasil.data.updated_at;
  for (const k of Object.keys(BATAS)) form.elements[k].value = hasil.data[k];
  form.querySelector('fieldset').disabled = false;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = form.querySelector('[type=submit]');
  if (tombol.disabled) return;
  pesanForm($('pesan-pengaturan'));
  const isi = {}, salah = {};
  for (const [k, [min, maks]] of Object.entries(BATAS)) {
    const teks = form.elements[k].value.trim();
    isi[k] = Number(teks);
    if (!/^\d+$/.test(teks) || isi[k] < min || isi[k] > maks) salah[k] = `Isi angka bulat ${min} sampai ${maks}.`;
  }
  if (tampilkanSalah(form, salah)) return;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => updateSettings(isi, versi));
  if (hasil.ok) {
    versi = hasil.data.updated_at;
    return toast('Pengaturan tersimpan');
  }
  if (hasil.error.code === 'CONFLICT') {
    await muatPengaturan();
    return pesanForm($('pesan-pengaturan'), 'Pengaturan baru saja diubah orang lain. Nilai terbaru sudah dimuat, periksa lalu simpan lagi.');
  }
  pesanForm($('pesan-pengaturan'), hasil.error.message);
  await periksaAksesUlang(hasil.error, profil);
});

// ----- Jam pelajaran -----
// Pesan umum untuk kode ini membahas halaman Jadwal, jadi di sini dijelaskan ulang.
const PESAN_JAM = {
  SCHEDULE_INVALID: 'Jam ini membuat jadwal periode aktif bentrok, jadi tidak disimpan. Sesuaikan jam lain atau jadwalnya dulu.',
  SESSION_CONFLICT: 'Jam ini bentrok dengan sesi yang memakai tutor pengganti, jadi tidak disimpan.',
};
const pesanJam = (error) => PESAN_JAM[error.code] ?? error.message;

async function muatJam() {
  $('gagal').hidden = true;
  const [hasil, kosong] = await Promise.all([listLessonSlots({ includeInactive: true }), listUnused('lesson_slots')]);
  if (!hasil.ok) {
    $('gagal-teks').textContent = hasil.error.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(hasil.error, profil);
  }
  $('baris').replaceChildren(...hasil.data.map((s) => {
    const aksi = buat('div', 'aksi');
    const objek = `${PROGRAM[s.program]} ${s.name}`;
    aksi.append(
      tombolAksi('Ubah', objek, () => bukaJam(s)),
      tombolAksi(s.is_active ? 'Nonaktifkan' : 'Aktifkan', objek, (b) => ubahAktif(s, objek, b)),
    );
    if (kosong.ok && kosong.data.has(s.id)) aksi.append(tombolAksi('Hapus', objek, (b) => hapus(s, objek, b)));
    return barisTabel([
      ['Program', PROGRAM[s.program]], ['Nama jam', buat('strong', '', s.name)],
      ['Waktu', `${jam(s.start_time)}-${jam(s.end_time)}`], ['Status', s.is_active ? 'Aktif' : 'Nonaktif'],
      ['Tindakan', aksi],
    ]);
  }));
  $('tabel').hidden = hasil.data.length === 0;
  $('kosong').hidden = hasil.data.length > 0;
}

async function hapus(s, objek, tombol) {
  if (!(await konfirmasi({
    judul: `Hapus jam ${objek}?`, lanjut: 'Hapus',
    teks: 'Jam ini belum pernah dipakai di jadwal. Setelah dihapus tidak bisa dikembalikan.',
  }))) return;
  const hasil = await selamaMengirim(tombol, 'Menghapus...', () => hapusBaris('lesson_slots', s.id));
  toast(hasil.ok ? `Jam ${objek} dihapus` : hasil.error.message, hasil.ok);
  if (!hasil.ok) await periksaAksesUlang(hasil.error, profil);
  muatJam();
}

async function ubahAktif(s, objek, tombol) {
  if (s.is_active && !(await konfirmasi({
    judul: `Nonaktifkan jam ${objek}?`,
    teks: 'Jam ini tidak bisa dipilih lagi untuk jadwal baru. Riwayatnya tetap tersimpan.',
    lanjut: 'Nonaktifkan',
  }))) return;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => saveLessonSlot(s.id, { is_active: !s.is_active }));
  toast(hasil.ok ? 'Jam pelajaran tersimpan' : pesanJam(hasil.error), hasil.ok);
  if (!hasil.ok) return periksaAksesUlang(hasil.error, profil);
  muatJam();
}

const formJam = $('form-jam');
let diubah = null;

function bukaJam(s = null) {
  diubah = s;
  formJam.reset();
  tampilkanSalah(formJam, {});
  pesanForm($('pesan-jam'));
  $('judul-jam').textContent = s ? `Ubah jam ${PROGRAM[s.program]} ${s.name}` : 'Tambah jam pelajaran';
  $('kolom-program').hidden = Boolean(s);
  $('catatan-jam').hidden = !s;
  if (s) {
    formJam.elements['nama-jam'].value = s.name;
    formJam.elements.mulai.value = s.start_time.slice(0, 5);
    formJam.elements.selesai.value = s.end_time.slice(0, 5);
  }
  $('dialog-jam').showModal();
}

formJam.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = formJam.querySelector('[type=submit]');
  if (tombol.disabled) return;
  pesanForm($('pesan-jam'));
  const el = formJam.elements;
  const isi = { name: el['nama-jam'].value.trim(), start_time: el.mulai.value, end_time: el.selesai.value };
  const salah = {};
  if (!isi.name) salah['nama-jam'] = 'Isi nama jam.';
  if (!isi.start_time) salah.mulai = 'Isi jam mulai.';
  if (!isi.end_time) salah.selesai = 'Isi jam selesai.';
  else if (isi.end_time <= isi.start_time) salah.selesai = 'Jam selesai harus setelah jam mulai.';
  if (tampilkanSalah(formJam, salah)) return;
  if (!diubah) isi.program = el.program.value;
  const id = diubah?.id;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => saveLessonSlot(id, isi));
  if (!hasil.ok) {
    if (hasil.error.code === 'DUPLICATE') tampilkanSalah(formJam, { 'nama-jam': 'Nama ini sudah dipakai di program yang sama.' });
    else pesanForm($('pesan-jam'), pesanJam(hasil.error));
    return periksaAksesUlang(hasil.error, profil);
  }
  $('dialog-jam').close();
  toast('Jam pelajaran tersimpan');
  muatJam();
});

$('batal-jam').addEventListener('click', () => $('dialog-jam').close());
$('tambah').addEventListener('click', () => bukaJam());
$('ulang').addEventListener('click', muatJam);
await Promise.all([muatPengaturan(), muatJam()]);
