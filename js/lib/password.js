import { normalkanUsername } from './username.js?v=00aaee6';

/** Mengembalikan pesan per kolom; objek kosong berarti sah (BR-002). */
export function periksaPassword({ lama, baru, ulang, username }) {
  const salah = {};
  if (!lama) salah.lama = 'Isi password lama.';
  if (baru.length < 8) salah.baru = 'Minimal 8 karakter.';
  else if (normalkanUsername(baru) === normalkanUsername(username)) salah.baru = 'Password tidak boleh sama dengan username.';
  else if (baru === lama) salah.baru = 'Password baru harus berbeda dari password lama.';
  if (!salah.baru && ulang !== baru) salah.ulang = 'Tulis ulang password baru dengan sama persis.';
  return salah;
}
