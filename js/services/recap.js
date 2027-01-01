// API-041 dan API-042
import { supabase } from '../supabase-client.js?v=00aaee6';
import { berhasil, gagal } from '../errors.js?v=00aaee6';
import { akhirBulan } from '../lib/tanggal.js?v=00aaee6';

/** month "YYYY-MM". Tutor hanya menerima barisnya sendiri. */
export async function getMonthlyRecap({ month, program = null, tutorId = null }) {
  const { data, error, status } = await supabase.rpc('get_monthly_recap', {
    p_month: `${month}-01`, p_program: program || null, p_tutor_id: tutorId || null,
  });
  return error ? gagal(error, status) : berhasil(data);
}

/** Semua sesi pembentuk angka rekap satu tutor dalam satu bulan. */
export async function listRecapDetails({ tutorId, month, program = null }) {
  let q = supabase.from('session_details')
    .select('session_id, session_date, starts_at, ends_at, subject, class_code, program, slot_name, room_name, building_name, original_tutor_name, assigned_tutor_id, assigned_tutor_name, is_substituted, original_status, status, checked_in_at, late_minutes, review_status')
    .or(`original_tutor_id.eq.${tutorId},assigned_tutor_id.eq.${tutorId}`)
    .gte('session_date', `${month}-01`).lte('session_date', akhirBulan(month))
    .eq('is_cancelled', false).lte('ends_at', new Date().toISOString());
  if (program) q = q.eq('program', program);
  const { data, error, status } = await q.order('starts_at').order('session_id').limit(500);
  return error ? gagal(error, status) : berhasil(data);
}
