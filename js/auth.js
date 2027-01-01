// Penjagaan halaman (tech spec 5.3). Ini hanya mengatur tampilan; data dijaga RLS.
import { pernahMasuk, siapDipakai } from './supabase-client.js?v=b1cbb3e';
import { getSession, getMyProfile, signOut, onSignedOut } from './services/account.js?v=b1cbb3e';
import { segarkanLogo } from './services/branding.js?v=b1cbb3e';
import { pasangKerangka, tampilkanGagal } from './ui/kerangka.js?v=b1cbb3e';

export const berandaPeran = (peran) => (peran === 'staff_akademik' ? './dasbor.html' : './beranda.html');

/** Tujuan setelah login: akun.html bila masih ada yang wajib diselesaikan. */
export const tujuanProfil = (p) =>
  p.must_change_password || !p.privacy_ack_at ? './akun.html' : berandaPeran(p.role);

const pergi = (alamat) => { location.replace(alamat); return new Promise(() => {}); };

/**
 * Memeriksa sesi, profil, password, privasi, lalu peran. Mengembalikan profil bila boleh.
 * @param {{ peran?: 'tutor' | 'staff_akademik', halamanAkun?: boolean }} opsi
 */
export async function jagaHalaman({ peran, halamanAkun = false } = {}) {
  if (!siapDipakai) return tampilkanGagal('Aplikasi belum dikonfigurasi untuk alamat ini.', false);

  const sesi = await getSession();
  if (!sesi.ok) return tampilkanGagal(sesi.error.message);
  if (!sesi.data) return pergi(`./index.html?alasan=${pernahMasuk ? 'habis' : 'sesi'}`);

  const hasil = await getMyProfile(sesi.data.user.id);
  if (!hasil.ok) {
    if (!['ACCOUNT_INACTIVE', 'SESSION_EXPIRED'].includes(hasil.error.code)) return tampilkanGagal(hasil.error.message);
    await signOut();
    return pergi(`./index.html?alasan=${hasil.error.code === 'ACCOUNT_INACTIVE' ? 'nonaktif' : 'habis'}`);
  }

  const profil = hasil.data;
  if (!halamanAkun && tujuanProfil(profil) === './akun.html') return pergi('./akun.html');
  if (peran && profil.role !== peran) return pergi(berandaPeran(profil.role));

  onSignedOut(() => location.replace('./index.html'));
  pasangKerangka(profil);
  if (tujuanProfil(profil) !== './akun.html') window.menuOnTime.akun(profil.full_name, signOut);
  segarkanLogo();
  return profil;
}

/** Dipanggil saat tindakan ditolak: bila akses memang sudah dicabut, pengguna dikeluarkan (tech spec 5.4). */
export async function periksaAksesUlang(error, profil) {
  if (error.code !== 'FORBIDDEN' && error.code !== 'SESSION_EXPIRED') return;
  const kini = await getMyProfile(profil.id);
  if (kini.ok && kini.data.role === profil.role && !kini.data.must_change_password) return;
  if (kini.ok || ['ACCOUNT_INACTIVE', 'SESSION_EXPIRED'].includes(kini.error.code)) location.reload();
}
