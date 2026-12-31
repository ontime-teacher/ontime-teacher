export const BATAS_FOTO = 300 * 1024;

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
