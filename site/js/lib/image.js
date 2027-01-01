export const BATAS_FOTO = 300 * 1024;

const SISI_SUMBER = 1600;

/** Membaca gambar (File atau data URL) ke kanvas dengan latar transparan dipertahankan. Null bila tidak bisa dibaca. */
export async function bacaGambar(sumber) {
  const alamat = typeof sumber === 'string' ? sumber : URL.createObjectURL(sumber);
  try {
    const gambar = new Image();
    gambar.src = alamat;
    await gambar.decode();
    const skala = Math.min(1, SISI_SUMBER / Math.max(gambar.naturalWidth, gambar.naturalHeight));
    const kanvas = document.createElement('canvas');
    kanvas.width = Math.max(1, Math.round(gambar.naturalWidth * skala));
    kanvas.height = Math.max(1, Math.round(gambar.naturalHeight * skala));
    kanvas.getContext('2d').drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
    return kanvas;
  } catch { return null; } finally { if (alamat !== sumber) URL.revokeObjectURL(alamat); }
}

/** Mengecilkan gambar dari video atau elemen gambar menjadi JPEG maksimal 300 KB. Null bila gagal. */
export async function keJpeg(sumber, lebar, tinggi) {
  const kanvas = document.createElement('canvas');
  for (const sisi of [960, 720, 480]) {
    const skala = Math.min(1, sisi / Math.max(lebar, tinggi));
    kanvas.width = Math.round(lebar * skala);
    kanvas.height = Math.round(tinggi * skala);
    kanvas.getContext('2d').drawImage(sumber, 0, 0, kanvas.width, kanvas.height);
    for (const mutu of [0.82, 0.65, 0.5]) {
      const foto = await new Promise((selesai) => { kanvas.toBlob(selesai, 'image/jpeg', mutu); });
      if (foto && foto.type === 'image/jpeg' && foto.size <= BATAS_FOTO) return foto;
    }
  }
  return null;
}
