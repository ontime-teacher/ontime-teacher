import { buat, tombolAksi } from './dom.js?v=3353f80';

/** Foto baru diambil saat diminta. ambil(path) mengembalikan { ok, data: { url }, error }. */
export function tempatFoto(path, objek, ambil) {
  const wadah = buat('div', 'tempat-foto');
  const pesan = (teks) => { const p = buat('p', 'kecil', teks); p.setAttribute('role', 'alert'); return p; };
  const tombol = tombolAksi('Lihat foto', objek, async (b) => {
    b.disabled = true;
    const hasil = await ambil(path);
    b.disabled = false;
    if (!hasil.ok && hasil.error.code !== 'NOT_FOUND') return wadah.replaceChildren(pesan(hasil.error.message), tombol);
    if (!hasil.ok) return wadah.replaceChildren(pesan('Foto sudah dihapus'));
    const img = buat('img');
    img.alt = `Foto: ${objek}`;
    img.addEventListener('error', () => wadah.replaceChildren(pesan('Foto tidak bisa dimuat. Coba lagi.'), tombol));
    img.src = hasil.data.url;
    wadah.replaceChildren(img);
  });
  wadah.append(tombol);
  return wadah;
}
