export const BATAS_FOTO = 300 * 1024;

const BATAS_LOGO = 390_000; // karakter; batas database 400.000

/** Membaca file gambar lalu mengecilkannya menjadi data URL, latar transparan dipertahankan. Null bila bukan gambar yang bisa dibaca. */
export async function keLogo(file) {
  const alamat = URL.createObjectURL(file);
  try {
    const gambar = new Image();
    gambar.src = alamat;
    await gambar.decode();
    const kanvas = document.createElement('canvas');
    for (const [lebar, tinggi] of [[640, 320], [400, 200], [240, 120]]) {
      const skala = Math.min(1, lebar / gambar.naturalWidth, tinggi / gambar.naturalHeight);
      kanvas.width = Math.max(1, Math.round(gambar.naturalWidth * skala));
      kanvas.height = Math.max(1, Math.round(gambar.naturalHeight * skala));
      kanvas.getContext('2d').drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
      const logo = kanvas.toDataURL('image/png');
      if (logo.length <= BATAS_LOGO) return logo;
    }
    return null;
  } catch { return null; } finally { URL.revokeObjectURL(alamat); }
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
