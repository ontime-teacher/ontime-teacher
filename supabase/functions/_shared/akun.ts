// Aturan empat fungsi akun (tech spec 8.2-8.5).
import { Galat, type Aksi } from './jenis.ts';
import {
  alamatInternal, idPengguna, nomorSah, normalkanNomor, normalkanUsername, passwordAcak, teks, usernameSah,
} from './validasi.ts';

export const buatPengguna = (domain: string): Aksi => async (isi, pemanggil, layanan) => {
  const fullName = teks(isi.fullName).trim();
  const username = teks(isi.username).trim().replace(/\s+/g, ' ');
  const waNumber = normalkanNomor(teks(isi.waNumber));
  const salah: Record<string, string> = {};
  if (fullName.length < 2 || fullName.length > 80) salah.fullName = 'Nama harus 2-80 karakter.';
  if (!usernameSah(username)) salah.username = 'Hanya huruf, angka, titik, dan spasi, 3-30 karakter.';
  if (!nomorSah(waNumber)) salah.waNumber = 'Nomor WhatsApp tidak valid.';
  if (isi.role !== 'tutor' && isi.role !== 'staff_akademik') salah.role = 'Pilih peran.';
  if (Object.keys(salah).length) throw new Galat('VALIDATION', salah);

  const temporaryPassword = passwordAcak();
  const userId = await layanan.buatAkun(alamatInternal(username, domain), temporaryPassword);
  try {
    await layanan.rpc('service_create_profile', {
      p_actor: pemanggil.id, p_user_id: userId, p_full_name: fullName,
      p_username: username, p_wa_number: waNumber, p_role: isi.role,
    });
  } catch (e) {
    // Akun tanpa profil tidak punya akses, tetapi username-nya akan terkunci bila tidak dihapus
    await layanan.hapusAkun(userId).catch(() => console.error('create-user: akun tanpa profil gagal dihapus', userId));
    throw e;
  }
  return { userId, username, temporaryPassword };
};

/** Username menentukan alamat login, jadi profil dan akun Auth harus berubah bersama. Password tetap. */
export const gantiUsername = (domain: string): Aksi => async (isi, pemanggil, layanan) => {
  const id = idPengguna(isi.userId);
  const username = teks(isi.username).trim().replace(/\s+/g, ' ');
  if (!usernameSah(username)) throw new Galat('VALIDATION', { username: 'Hanya huruf, angka, titik, dan spasi, 3-30 karakter.' });
  const simpan = (nilai: unknown) => layanan.rpc('service_set_username', { p_actor: pemanggil.id, p_user_id: id, p_username: nilai });
  const lama = await simpan(username);
  try {
    await layanan.ubahEmail(id, alamatInternal(username, domain));
  } catch (e) {
    // Login masih memakai username lama, jadi profilnya dikembalikan
    await simpan(lama).catch(() => console.error('set-username: username lama gagal dikembalikan', id));
    throw e;
  }
  return { username };
};

export const resetPassword: Aksi = async (isi, pemanggil, layanan) => {
  const id = idPengguna(isi.userId);
  // Akses data ditutup lebih dulu. Bila langkah kedua gagal, akun tetap terkunci dan reset dapat diulang.
  await layanan.rpc('service_mark_password_reset', { p_actor: pemanggil.id, p_user_id: id });
  const temporaryPassword = passwordAcak();
  await layanan.ubahPassword(id, temporaryPassword);
  return { temporaryPassword };
};

export const aturAktif: Aksi = async (isi, pemanggil, layanan) => {
  const id = idPengguna(isi.userId);
  if (typeof isi.active !== 'boolean') throw new Galat('VALIDATION');
  await layanan.rpc('service_set_user_active', { p_actor: pemanggil.id, p_user_id: id, p_active: isi.active });
  await layanan.aturBlokir(id, !isi.active);
  return { active: isi.active };
};

/** Hanya akun yang belum pernah dipakai. Profil dihapus lebih dulu, sehingga aksesnya langsung tertutup. */
export const hapusPengguna: Aksi = async (isi, pemanggil, layanan) => {
  const id = idPengguna(isi.userId);
  // Profil yang sudah tidak ada berarti percobaan sebelumnya berhenti di tengah; tinggal akun Auth-nya
  if (await layanan.profil(id)) await layanan.rpc('service_delete_profile', { p_actor: pemanggil.id, p_user_id: id });
  await layanan.hapusAkun(id);
  return {};
};

export const gantiPassword: Aksi = async (isi, pemanggil, layanan) => {
  const lama = teks(isi.currentPassword);
  const baru = teks(isi.newPassword);
  const salah: Record<string, string> = {};
  if (!lama) salah.lama = 'Isi password lama.';
  if (baru.length < 8) salah.baru = 'Minimal 8 karakter.';
  else if (new TextEncoder().encode(baru).length > 72) salah.baru = 'Password terlalu panjang.';
  else if (normalkanUsername(baru) === normalkanUsername(pemanggil.profil.username)) salah.baru = 'Password tidak boleh sama dengan username.';
  else if (baru === lama) salah.baru = 'Password baru harus berbeda dari password lama.';
  if (Object.keys(salah).length) throw new Galat('VALIDATION', salah);

  if (!(await layanan.passwordBenar(pemanggil.email, lama))) throw new Galat('WRONG_PASSWORD');
  await layanan.ubahPassword(pemanggil.id, baru);
  await layanan.cabutSesiLain(pemanggil.jwt).catch(() => console.error('change-password: sesi lain gagal dicabut'));
  const buka = () => layanan.rpc('service_password_changed', { p_user_id: pemanggil.id });
  await buka().catch(buka); // password sudah berubah, jadi langkah terakhir dicoba sekali lagi
  return {};
};
