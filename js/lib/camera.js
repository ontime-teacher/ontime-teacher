// Kamera dan pembacaan QR. Tidak mengenal Supabase.
import jsQR from '../vendor/jsqr.js?v=5c4c0e2';

const JEDA_BACA = 125; // sekitar 8 kali per detik
const SISI_BACA = 640; // cukup untuk QR, ringan untuk HP lama

const SEBAB = { NotAllowedError: 'ditolak', SecurityError: 'ditolak', NotFoundError: 'tidak_ada', OverconstrainedError: 'tidak_ada', NotReadableError: 'dipakai' };

export function matikanKamera(video) {
  for (const t of video.srcObject?.getTracks() ?? []) t.stop();
  video.srcObject = null;
}

/** Mengembalikan null bila menyala, atau sebab gagalnya: ditolak, tidak_ada, dipakai, tidak_didukung, dibatalkan. */
export async function nyalakanKamera(video, { depan = false, masihPerlu = () => true } = {}) {
  matikanKamera(video);
  if (!navigator.mediaDevices?.getUserMedia) return 'tidak_didukung'; // juga terjadi bila alamat bukan HTTPS
  let aliran;
  try {
    aliran = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: depan ? 'user' : 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) { return SEBAB[e.name] ?? 'dipakai'; }
  // Pengguna bisa sudah pergi selama permintaan izin tampil; jangan biarkan kamera menyala sendiri
  if (!masihPerlu()) {
    for (const t of aliran.getTracks()) t.stop();
    return 'dibatalkan';
  }
  video.srcObject = aliran;
  try { await video.play(); } catch {
    matikanKamera(video);
    return masihPerlu() ? 'dipakai' : 'dibatalkan';
  }
  return null;
}

/** Memanggil saatTerbaca(isi) untuk tiap QR yang terlihat. Mengembalikan fungsi untuk berhenti. */
export function bacaQr(video, saatTerbaca) {
  const kanvas = document.createElement('canvas');
  const g = kanvas.getContext('2d', { willReadFrequently: true });
  const jeda = setInterval(() => {
    if (video.readyState < 2 || !video.videoWidth) return;
    const skala = Math.min(1, SISI_BACA / Math.max(video.videoWidth, video.videoHeight));
    kanvas.width = Math.round(video.videoWidth * skala);
    kanvas.height = Math.round(video.videoHeight * skala);
    g.drawImage(video, 0, 0, kanvas.width, kanvas.height);
    const { data } = g.getImageData(0, 0, kanvas.width, kanvas.height);
    const hasil = jsQR(data, kanvas.width, kanvas.height, { inversionAttempts: 'dontInvert' });
    if (hasil?.data) saatTerbaca(hasil.data);
  }, JEDA_BACA);
  return () => clearInterval(jeda);
}
