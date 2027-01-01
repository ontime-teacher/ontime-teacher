// PG-011 Akun Pengguna
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=3353f80';
import { PER_HALAMAN, createUser, deleteUser, listUsers, resetPassword, setUserActive, setUsername, updateUser } from '../services/users.js?v=3353f80';
import { listUnused } from '../services/tabel.js?v=3353f80';
import { normalkanNomor, nomorSah } from '../lib/nomor.js?v=3353f80';
import { usernameSah } from '../lib/username.js?v=3353f80';
import { konfirmasi } from '../ui/dialog.js?v=3353f80';
import { barisTabel, buat, tombolAksi } from '../ui/dom.js?v=3353f80';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=3353f80';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=3353f80';

const $ = (id) => document.getElementById(id);
const NAMA_PERAN = { tutor: 'Tutor', staff_akademik: 'Staff Akademik' };

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });

let halaman = 1;
let bolehHapus = new Set(); // id akun yang belum pernah dipakai
let permintaan = 0; // jawaban lama tidak boleh menimpa jawaban yang lebih baru

function barisPengguna(u) {
  const aksi = buat('div', 'aksi');
  const tombol = (nama, kerja) => aksi.append(tombolAksi(nama, u.full_name, kerja));
  tombol('Ubah', () => bukaForm(u));
  if (u.is_active && u.id !== profil.id) tombol('Reset password', (b) => reset(u, b));
  tombol(u.is_active ? 'Nonaktifkan' : 'Aktifkan', (b) => ubahAktif(u, b));
  if (bolehHapus.has(u.id)) tombol('Hapus', (b) => hapus(u, b));
  return barisTabel([
    ['Nama', buat('strong', '', u.full_name)],
    ['Username', u.username],
    ['WhatsApp', `+${u.wa_number}`],
    ['Peran', NAMA_PERAN[u.role]],
    ['Status', u.is_active ? (u.must_change_password ? 'Belum ganti password awal' : 'Aktif') : 'Nonaktif'],
    ['Tindakan', aksi],
  ]);
}

async function muat() {
  const nomor = ++permintaan;
  pesanForm($('gagal-teks'));
  $('gagal').hidden = true;
  $('daftar').setAttribute('aria-busy', 'true');
  const status = $('saring-status').value;
  const [hasil, kosong] = await Promise.all([listUsers({
    search: $('cari').value, role: $('saring-peran').value || null,
    isActive: status === '' ? null : status === 'aktif', page: halaman,
  }), listUnused('profiles')]);
  if (nomor !== permintaan) return;
  $('daftar').setAttribute('aria-busy', 'false');
  if (!hasil.ok) {
    pesanForm($('gagal-teks'), hasil.error.message);
    $('gagal').hidden = false;
    await periksaAksesUlang(hasil.error, profil);
    return;
  }
  const { rows, total } = hasil.data;
  const jumlahHalaman = Math.max(1, Math.ceil(total / PER_HALAMAN));
  if (halaman > jumlahHalaman) { halaman = jumlahHalaman; return muat(); }
  bolehHapus = kosong.ok ? kosong.data : new Set();
  $('baris').replaceChildren(...rows.map(barisPengguna));
  $('tabel').hidden = rows.length === 0;
  const disaring = $('cari').value.trim() || $('saring-peran').value || status;
  $('kosong').textContent = disaring ? 'Tidak ada akun yang cocok.' : 'Belum ada tutor';
  $('kosong').hidden = rows.length > 0;
  $('halaman').hidden = jumlahHalaman === 1;
  $('halaman-teks').textContent = `Halaman ${halaman} dari ${jumlahHalaman} (${total} akun)`;
  $('sebelumnya').disabled = halaman === 1;
  $('berikutnya').disabled = halaman === jumlahHalaman;
}

// ----- Tambah dan ubah -----
const dialog = $('dialog-akun');
const form = $('form-akun');
let diubah = null;

function bukaForm(u = null) {
  diubah = u;
  form.reset();
  tampilkanSalah(form, {});
  pesanForm($('pesan-akun'));
  $('judul-akun').textContent = u ? `Ubah akun ${u.username}` : 'Tambah akun';
  $('kolom-role').hidden = Boolean(u);
  $('bantu-username').textContent = u
    ? 'Dipakai untuk masuk. Kalau diubah, beri tahu pengguna username barunya. Passwordnya tetap sama.' : 'Dipakai untuk masuk.';
  if (u) {
    form.elements.fullName.value = u.full_name;
    form.elements.username.value = u.username;
    form.elements.waNumber.value = `+${u.wa_number}`;
  }
  dialog.showModal();
  form.elements.fullName.focus();
}

/** Username lebih dulu, karena hanya itu yang bisa bentrok dengan akun lain. */
async function simpanUbahan(u, isi) {
  if (isi.username !== u.username) {
    const hasil = await setUsername(u.id, isi.username);
    if (!hasil.ok) return hasil;
    u.username = hasil.data.username; // bila langkah berikutnya gagal, Simpan bisa diulang
  }
  return updateUser(u.id, isi);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const simpan = $('simpan-akun');
  if (simpan.disabled) return;
  pesanForm($('pesan-akun'));
  const isi = {
    fullName: form.elements.fullName.value.trim(),
    username: form.elements.username.value.trim(),
    waNumber: normalkanNomor(form.elements.waNumber.value),
    role: form.elements.role.value,
  };
  const salah = {};
  if (isi.fullName.length < 2) salah.fullName = 'Nama minimal 2 karakter.';
  if (!usernameSah(isi.username)) salah.username = 'Hanya huruf, angka, titik, dan spasi, 3-30 karakter.';
  if (!nomorSah(isi.waNumber)) salah.waNumber = 'Nomor WhatsApp tidak valid. Contoh: 0812 3456 7890.';
  if (tampilkanSalah(form, salah)) return;

  const target = diubah;
  const namaLama = target?.username;
  const hasil = await selamaMengirim(simpan, 'Menyimpan...', () => (target ? simpanUbahan(target, isi) : createUser(isi)));
  if (!hasil.ok) {
    const { code, message, fieldErrors } = hasil.error;
    if (code === 'USERNAME_TAKEN') tampilkanSalah(form, { username: message });
    else if (!tampilkanSalah(form, fieldErrors)) {
      pesanForm($('pesan-akun'), !target && code === 'NETWORK'
        ? 'Koneksi terputus sebelum ada jawaban. Periksa daftar dulu: bila akunnya sudah ada, pakai Reset password.'
        : message);
      if (!target && code === 'NETWORK') muat();
    }
    await periksaAksesUlang(hasil.error, profil);
    return;
  }
  dialog.close();
  if (target) toast(target.username === namaLama ? 'Akun diperbarui' : `Akun diperbarui. Username baru: ${target.username}`);
  else tampilkanPassword(hasil.data.username, hasil.data.temporaryPassword);
  muat();
});

// ----- Password sekali tampil -----
const dialogPassword = $('dialog-password');

function tampilkanPassword(username, password) {
  $('sekali-username').textContent = username;
  $('sekali-password').textContent = password;
  $('salin').textContent = 'Salin';
  dialogPassword.showModal();
}
// Hanya tombol Selesai yang menutup, agar password tidak hilang karena tidak sengaja
dialogPassword.addEventListener('cancel', (e) => e.preventDefault());
dialogPassword.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.preventDefault(); });
dialogPassword.addEventListener('close', () => { $('sekali-password').textContent = ''; });
$('salin').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('sekali-password').textContent);
    $('salin').textContent = 'Tersalin';
  } catch {
    getSelection().selectAllChildren($('sekali-password'));
    $('salin').textContent = 'Tekan lama untuk menyalin';
  }
});

// ----- Reset dan aktif -----
async function reset(u, tombol) {
  if (!(await konfirmasi({
    judul: `Reset password ${u.full_name}?`,
    teks: 'Password sekarang langsung tidak berlaku. Pengguna masuk dengan password sementara, lalu wajib menggantinya.',
    lanjut: 'Reset password',
  }))) return;
  const hasil = await selamaMengirim(tombol, 'Mereset...', () => resetPassword(u.id));
  if (hasil.ok) tampilkanPassword(u.username, hasil.data.temporaryPassword);
  else {
    toast(hasil.error.code === 'NETWORK' ? 'Koneksi terputus. Ulangi reset untuk mendapat password baru.' : hasil.error.message, false);
    await periksaAksesUlang(hasil.error, profil);
  }
  muat();
}

async function ubahAktif(u, tombol) {
  const aktifkan = !u.is_active;
  if (!(await konfirmasi({
    judul: `${aktifkan ? 'Aktifkan' : 'Nonaktifkan'} ${u.full_name}?`,
    teks: aktifkan ? 'Pengguna dapat masuk lagi dengan password terakhirnya.'
      : 'Pengguna tidak bisa masuk lagi. Riwayat absensinya tetap tersimpan.',
    lanjut: aktifkan ? 'Aktifkan' : 'Nonaktifkan',
  }))) return;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => setUserActive(u.id, aktifkan));
  if (hasil.error?.code === 'HAS_FUTURE_SESSIONS') {
    if (await konfirmasi({
      judul: `${u.full_name} masih punya ${hasil.error.detail.count} sesi mendatang`,
      teks: 'Ganti dulu tutornya. Untuk semua sesi, ubah di menu Jadwal. Untuk tanggal tertentu, pakai Sesi Harian.',
      lanjut: 'Buka Sesi Harian',
    })) location.assign('./sesi.html');
    return;
  }
  toast(hasil.ok ? `Akun ${u.full_name} ${aktifkan ? 'diaktifkan' : 'dinonaktifkan'}` : hasil.error.message, hasil.ok);
  if (!hasil.ok) await periksaAksesUlang(hasil.error, profil);
  muat();
}

async function hapus(u, tombol) {
  if (!(await konfirmasi({
    judul: `Hapus akun ${u.full_name}?`, lanjut: 'Hapus akun',
    teks: 'Akun ini belum pernah dipakai di jadwal atau absensi. Setelah dihapus tidak bisa dikembalikan, dan username-nya bisa dipakai lagi.',
  }))) return;
  const hasil = await selamaMengirim(tombol, 'Menghapus...', () => deleteUser(u.id));
  toast(hasil.ok ? `Akun ${u.full_name} dihapus` : hasil.error.message, hasil.ok);
  if (!hasil.ok) {
    await periksaAksesUlang(hasil.error, profil);
    if (hasil.error.code !== 'HAS_HISTORY') return; // barisnya dipertahankan agar Hapus bisa diulang
  }
  muat();
}

// ----- Saringan dan halaman -----
const dariAwal = () => { halaman = 1; muat(); };
let jeda;
$('cari').addEventListener('input', () => { clearTimeout(jeda); jeda = setTimeout(dariAwal, 300); });
for (const id of ['saring-peran', 'saring-status']) $(id).addEventListener('change', dariAwal);
$('sebelumnya').addEventListener('click', () => { halaman -= 1; muat(); });
$('berikutnya').addEventListener('click', () => { halaman += 1; muat(); });
$('ulang').addEventListener('click', muat);
$('tambah').addEventListener('click', () => bukaForm());
$('batal-akun').addEventListener('click', () => dialog.close());
await muat();
