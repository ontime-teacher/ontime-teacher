// PG-002 Akun dan Ganti Password
import { berandaPeran, jagaHalaman } from '../auth.js?v=79064ab';
import { acknowledgePrivacy, changePassword, signOut } from '../services/account.js?v=79064ab';
import { periksaPassword } from '../lib/password.js?v=79064ab';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=79064ab';
import { pasangTampilkanPassword, pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=79064ab';

const $ = (id) => document.getElementById(id);
const NAMA_PERAN = { tutor: 'Tutor', staff_akademik: 'Staff Akademik' };

pasangPitaOffline();
const profil = await jagaHalaman({ halamanAkun: true });
const form = $('form-password');

// Tahap: wajib ganti password -> penjelasan privasi -> halaman akun lengkap
function tampilkanTahap() {
  const wajib = profil.must_change_password;
  const privasi = !wajib && !profil.privacy_ack_at;
  $('judul').textContent = wajib ? 'Buat password baru' : privasi ? 'Data yang dicatat aplikasi' : 'Akun';
  $('pengantar').hidden = !wajib;
  $('kartu-profil').hidden = wajib || privasi;
  $('kartu-tema').hidden = wajib || privasi;
  $('kartu-password').hidden = privasi;
  $('judul-password').hidden = wajib;
  $('kartu-privasi').hidden = wajib;
  $('judul-privasi').hidden = privasi;
  $('setuju').hidden = !privasi;
}

$('nama').textContent = profil.full_name;
$('username').textContent = profil.username;
$('wa').textContent = `+${profil.wa_number}`;
$('peran').textContent = NAMA_PERAN[profil.role];
tampilkanTahap();

pasangTampilkanPassword($('lihat'), form.elements.lama, form.elements.baru, form.elements.ulang);
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = form.querySelector('button');
  if (tombol.disabled) return;
  pesanForm($('pesan-password'));
  const { lama, baru, ulang } = form.elements;
  if (tampilkanSalah(form, periksaPassword({
    lama: lama.value, baru: baru.value, ulang: ulang.value, username: profil.username,
  }))) return;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => changePassword({
    username: profil.username, currentPassword: lama.value, newPassword: baru.value,
  }));
  if (!hasil.ok) {
    if (hasil.error.code === 'WRONG_PASSWORD') tampilkanSalah(form, { lama: hasil.error.message });
    else pesanForm($('pesan-password'), hasil.error.message);
    return;
  }
  form.reset();
  for (const m of [lama, baru, ulang]) m.type = 'password';
  Object.assign(profil, hasil.data);
  tampilkanTahap();
  toast('Password berhasil diganti');
});

$('setuju').addEventListener('click', async () => {
  pesanForm($('pesan-privasi'));
  const hasil = await selamaMengirim($('setuju'), 'Menyimpan...', acknowledgePrivacy);
  if (hasil.ok) location.replace(berandaPeran(profil.role));
  else pesanForm($('pesan-privasi'), hasil.error.message);
});

const tema = $('tema');
tema.value = window.temaOnTime.pilihan();
tema.addEventListener('change', () => window.temaOnTime.ubah(tema.value));

$('keluar').addEventListener('click', () => selamaMengirim($('keluar'), 'Keluar...', signOut));
