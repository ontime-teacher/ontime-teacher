// API-027 sampai API-031
import { supabase } from '../supabase-client.js?v=b1cbb3e';
import { berhasil, gagal } from '../errors.js?v=b1cbb3e';

const KOLOM = ['session_id', 'session_date', 'starts_at', 'ends_at', 'subject', 'class_code', 'program', 'slot_name', 'room_name', 'building_id', 'building_name',
  'original_tutor_id', 'original_tutor_name', 'assigned_tutor_id', 'assigned_tutor_name', 'is_substituted', 'original_status',
  'is_cancelled', 'cancel_reason', 'status', 'checked_in_at', 'late_minutes', 'review_status', 'needs_substitute'].join(', ');

/** Semua sesi pada satu tanggal WITA "YYYY-MM-DD". */
export async function listSessions({ date, buildingId = null }) {
  let q = supabase.from('session_details').select(KOLOM).eq('session_date', date);
  if (buildingId) q = q.eq('building_id', buildingId);
  const { data, error, status } = await q.order('starts_at').order('session_id').limit(200);
  return error ? gagal(error, status) : berhasil(data);
}

/** Sesi mulai tanggal ini dan seterusnya yang tutornya sakit atau izin tetapi belum ada penggantinya. */
export async function listNeedsSubstitute({ from }) {
  const { data, error, status } = await supabase.from('session_details').select(KOLOM)
    .eq('needs_substitute', true).gte('session_date', from).order('starts_at').order('session_id').limit(100);
  return error ? gagal(error, status) : berhasil(data);
}

async function rpc(nama, isi) {
  const { data, error, status } = await supabase.rpc(nama, isi);
  return error ? gagal(error, status) : berhasil(data);
}

/** API-031: sesi milik tutor yang sedang masuk, termasuk yang digantikan. Rentang maksimal 63 hari. */
export const listMySessions = ({ from, to }) => rpc('list_my_sessions', { p_from: from, p_to: to });

export const setSubstitute = (sessionId, tutorId, reason) =>
  rpc('set_substitute', { p_session_id: sessionId, p_tutor_id: tutorId, p_reason: reason || null });
/** Isi salah satu: sessionIds atau date. Hasilnya jumlah sesi yang dibatalkan. */
export const cancelSessions = ({ reason, sessionIds, date }) =>
  rpc('cancel_sessions', sessionIds ? { p_reason: reason, p_session_ids: sessionIds } : { p_reason: reason, p_date: date });
/** arrival "HH:MM" berarti hadir; tanpa arrival, status berisi tidak_hadir, sakit, atau izin. */
export const correctAttendance = ({ sessionId, tutorId, status = null, arrival = null, reason }) =>
  rpc('correct_attendance', { p_session_id: sessionId, p_tutor_id: tutorId, p_reason: reason, p_status: status, p_arrival: arrival });
export const restoreSession = (sessionId) => rpc('restore_session', { p_session_id: sessionId });
