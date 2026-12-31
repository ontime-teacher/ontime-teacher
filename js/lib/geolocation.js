/** Membaca lokasi satu kali. Mengembalikan { lat, lng, akurasi } atau { gagal: 'ditolak' | 'tidak_terbaca' }. */
export function ambilLokasi(batasMs = 10_000) {
  return new Promise((selesai) => {
    if (!navigator.geolocation) return selesai({ gagal: 'tidak_terbaca' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => selesai({ lat: coords.latitude, lng: coords.longitude, akurasi: Math.round(coords.accuracy) }),
      (e) => selesai({ gagal: e.code === 1 ? 'ditolak' : 'tidak_terbaca' }),
      { enableHighAccuracy: true, timeout: batasMs, maximumAge: 0 },
    );
  });
}

/** Membaca "-5.147665, 119.432732" seperti hasil salin dari Google Maps. Null bila tidak sah.
 * Titik desimal diwajibkan agar "-5,14" tidak terbaca sebagai dua angka. */
export function bacaTitik(teks) {
  const m = /^\(?\s*(-?\d{1,3}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)\s*\)?$/.exec(String(teks).trim());
  if (!m) return null;
  const [lat, lng] = [Number(m[1]), Number(m[2])].map((n) => Math.round(n * 1e6) / 1e6);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/**
 * Membaca isian titik: angka, atau tautan Google Maps yang memuat titik pin tempatnya.
 * Angka setelah "@" di tautan adalah tengah layar, bukan gedungnya, jadi sengaja ditolak.
 */
export function bacaIsianTitik(teks) {
  const isi = String(teks).trim();
  if (!/^https?:/i.test(isi)) {
    const titik = bacaTitik(isi);
    return titik ? { titik } : { salah: 'Tulis latitude lalu longitude, contoh: -5.147665, 119.432732.' };
  }
  const pin = [...isi.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)].at(-1)
    ?? /[?&](?:q|query)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i.exec(isi);
  const titik = pin && bacaTitik(`${pin[1]}, ${pin[2]}`);
  return titik ? { titik } : { salah: 'Tautan ini tidak memuat titik gedung yang pasti. Klik kanan gedungnya di Google Maps, lalu klik angka paling atas untuk menyalinnya.' };
}

export const alamatPeta = ({ lat, lng }) => `https://www.google.com/maps?q=${lat},${lng}&z=19`;
