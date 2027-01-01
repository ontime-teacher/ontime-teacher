// PG-001 Login
import { siapDipakai } from '../supabase-client.js?v=8c1f2d8';
import { getSession, getMyProfile, signIn } from '../services/account.js?v=8c1f2d8';
import { segarkanLogo } from '../services/branding.js?v=8c1f2d8';
import { tujuanProfil } from '../auth.js?v=8c1f2d8';
import { pasangPitaOffline } from '../ui/kerangka.js?v=8c1f2d8';
import { pasangTampilkanPassword, pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=8c1f2d8';
import { buatJam } from '../ui/jam.js?v=8c1f2d8';

const ALASAN = {
  sesi: 'Silakan masuk untuk melanjutkan.',
  habis: 'Sesi habis. Silakan masuk lagi.',
  nonaktif: 'Akun tidak aktif. Hubungi Staff Akademik.',
};

const form = document.getElementById('form-masuk');
const pesan = document.getElementById('pesan');
const tombol = form.querySelector('button');
const { username, password } = form.elements;

pasangPitaOffline();
try { for (const k of ['menu', 'nama', 'submenu', 'gulir']) sessionStorage.removeItem(`ontime-teacher-${k}`); } catch { /* penyimpanan diblokir */ }
const jam = buatJam({ detik: true });
jam.atur();
setInterval(() => jam.atur(), 1000);
document.getElementById('hias').prepend(jam.akar);
pasangTampilkanPassword(document.getElementById('lihat'), password);
const alasan = new URLSearchParams(location.search).get('alasan');
pesanForm(pesan, Object.hasOwn(ALASAN, alasan) ? ALASAN[alasan] : '');

if (!siapDipakai) {
  pesanForm(pesan, 'Aplikasi belum dikonfigurasi untuk alamat ini.');
  tombol.disabled = true;
} else {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (tombol.disabled) return;
    pesanForm(pesan);
    pesan.classList.remove('pesan-gagal');
    const salah = {};
    if (!username.value.trim()) salah.username = 'Isi username.';
    if (!password.value) salah.password = 'Isi password.';
    if (tampilkanSalah(form, salah)) return;
    const hasil = await selamaMengirim(tombol, 'Memeriksa...', () => signIn(username.value, password.value));
    if (hasil.ok) return location.replace(tujuanProfil(hasil.data));
    pesan.classList.add('pesan-gagal');
    pesanForm(pesan, hasil.error.message);
  });
  segarkanLogo();
  // Pengguna yang masih login langsung ke berandanya
  const sesi = await getSession();
  if (sesi.data) {
    const profil = await getMyProfile(sesi.data.user.id);
    if (profil.ok) location.replace(tujuanProfil(profil.data));
  }
}
