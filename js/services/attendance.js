// API-032 dan API-033
import { supabase } from '../supabase-client.js';
import { berhasil, gagal } from '../errors.js';

const WADAH = 'attendance-photos';

/** scanRef dibuat sekali per pemindaian. Coba Lagi memakai scanRef yang sama agar tidak ada absen kedua. */
export async function checkIn({ scanRef, code, lokasi = null }) {
  const kirim = () => supabase.rpc('check_in', {
    p_scan_ref: scanRef, p_code: code, p_lat: lokasi?.lat ?? null, p_lng: lokasi?.lng ?? null,
  });
  let { data, error, status } = await kirim();
  if (error && ['40001', '40P01'].includes(error.code)) ({ data, error, status } = await kirim());
  return error ? gagal(error, status) : berhasil(data);
}

/** Mengunggah selfie lalu mencatatnya. Aman diulang di titik mana pun koneksi terputus. */
export async function sendSelfie({ tutorId, attendanceId, foto }) {
  const { error: e } = await supabase.storage.from(WADAH)
    .upload(`${tutorId}/selfie/${attendanceId}.jpg`, await foto.arrayBuffer(), { contentType: 'image/jpeg' });
  const unggah = e && gagal([413, 415].includes(Number(e.statusCode ?? e.status)) ? { code: 'PHOTO_INVALID' } : e, e.status);
  if (unggah?.error.code === 'NETWORK') return unggah;
  // Unggahan bisa ditolak karena percobaan sebelumnya sebenarnya sudah sampai, jadi tetap dicatat dulu
  const { error, status } = await supabase.rpc('attach_selfie', { p_attendance_id: attendanceId });
  if (!error) return berhasil();
  const catat = gagal(error, status);
  return catat.error.code === 'FILE_MISSING' && unggah ? unggah : catat;
}
