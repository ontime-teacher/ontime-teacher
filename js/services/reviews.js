// API-034, API-035, API-045
import { supabase } from '../supabase-client.js?v=3353f80';
import { berhasil, gagal } from '../errors.js?v=3353f80';

/** Jumlah yang menunggu keputusan Staff Akademik, tanpa mengambil barisnya. */
export async function getPendingCounts() {
  const hitung = (tabel) => supabase.from(tabel).select('id', { count: 'exact', head: true });
  const hasil = await Promise.all([
    hitung('attendance').eq('review_status', 'perlu_dicek'),
    hitung('requests').eq('type', 'koreksi').eq('status', 'menunggu'),
    hitung('requests').eq('type', 'izin').eq('status', 'menunggu'),
  ]);
  const salah = hasil.find((h) => h.error);
  if (salah) return gagal(salah.error, salah.status);
  const [reviews, corrections, leaves] = hasil.map((h) => h.count ?? 0);
  return berhasil({ reviews, corrections, leaves });
}

export const PER_HALAMAN = 25;

/** Absen yang bertanda "Perlu Dicek", yang paling lama lebih dulu. */
export async function listReviews({ page = 1 } = {}) {
  const awal = (page - 1) * PER_HALAMAN;
  const { data, error, status, count } = await supabase.from('session_details')
    .select('attendance_id, assigned_tutor_name, subject, starts_at, ends_at, room_name, building_name, status, checked_in_at, late_minutes, gps, distance_m, selfie_path, review_reasons', { count: 'exact' })
    .eq('review_status', 'perlu_dicek').order('starts_at').order('session_id').range(awal, awal + PER_HALAMAN - 1);
  return error ? gagal(error, status) : berhasil({ rows: data, total: count ?? data.length });
}

export async function reviewAttendance({ id, approve, note }) {
  const { error, status } = await supabase.rpc('review_attendance', { p_attendance_id: id, p_approve: approve, p_note: note || null });
  return error ? gagal(error, status) : berhasil();
}
