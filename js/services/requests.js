// API-036 sampai API-039
import { supabase } from '../supabase-client.js?v=6eb943f';
import { berhasil, gagal } from '../errors.js?v=6eb943f';
import { unggahFoto } from './photos.js?v=6eb943f';

export const PER_HALAMAN = 25;

async function rpc(nama, isi) {
  const { data, error, status } = await supabase.rpc(nama, isi);
  return error ? gagal(error, status) : berhasil(data);
}

/** Tutor hanya menerima miliknya sendiri; Staff Akademik menerima semua. */
export async function listRequests({ type = null, status = null, page = 1 } = {}) {
  const awal = (page - 1) * PER_HALAMAN;
  let q = supabase.from('requests').select('id, type, status, session_id, date_from, date_to, arrival_at, reason, photo_path, decision_note, created_at, '
    + 'tutor:profiles!tutor_id(full_name), session:class_sessions!session_id(subject, starts_at, ends_at)', { count: 'exact' });
  if (type) q = q.eq('type', type);
  if (status) q = q.eq('status', status);
  const { data, error, status: http, count } = await q.order('created_at', { ascending: false }).order('id').range(awal, awal + PER_HALAMAN - 1);
  return error ? gagal(error, http) : berhasil({ rows: data, total: count ?? data.length });
}

/** requestId dibuat sekali per isian, sehingga Kirim yang diulang tidak membuat pengajuan kedua. */
export async function submitCorrection({ tutorId, requestId, sessionId, arrival, reason, foto }) {
  const unggah = await unggahFoto(`${tutorId}/koreksi/${requestId}.jpg`, foto);
  if (unggah.error?.code === 'NETWORK') return unggah;
  const hasil = await rpc('submit_correction', { p_request_id: requestId, p_session_id: sessionId, p_arrival: arrival, p_reason: reason });
  return hasil.error?.code === 'FILE_MISSING' && !unggah.ok ? unggah : hasil;
}

export const submitAbsence = ({ requestId, type, from, to, reason }) =>
  rpc('submit_absence', { p_request_id: requestId, p_type: type, p_from: from, p_to: to, p_reason: reason || null });

export const withdrawRequest = (id) => rpc('withdraw_request', { p_request_id: id });

/** arrival "HH:MM" hanya untuk koreksi yang disetujui dengan jam yang disesuaikan. */
export const decideRequest = ({ id, approve, note, arrival = null }) =>
  rpc('decide_request', { p_request_id: id, p_approve: approve, p_note: note || null, p_arrival: arrival });
