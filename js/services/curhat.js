// Curhat tutor dan tutor camp. Keduanya hanya bisa dibaca Staff Akademik.
import { supabase } from '../supabase-client.js?v=b1cbb3e';
import { berhasil, gagal } from '../errors.js?v=b1cbb3e';
import { simpanBaris } from './tabel.js?v=b1cbb3e';

export async function listCurhat() {
  const { data, error, status } = await supabase.from('tutor_unavailability')
    .select('id, tutor_id, days, start_time, end_time, until, private_reason').order('created_at').order('id').limit(1000);
  return error ? gagal(error, status) : berhasil(data);
}

export const saveCurhat = (id, isi) => simpanBaris('tutor_unavailability', id, isi);

export async function deleteCurhat(id) {
  const { data, error, status } = await supabase.from('tutor_unavailability').delete().eq('id', id).select('id');
  if (error) return gagal(error, status);
  return data.length ? berhasil({ id }) : gagal({ code: 'NOT_FOUND' });
}

/** Hasil: daftar id tutor camp di periode ini. */
export async function listCampTutors(periodId) {
  const { data, error, status } = await supabase.from('camp_tutors').select('tutor_id').eq('period_id', periodId).limit(500);
  return error ? gagal(error, status) : berhasil(data.map((b) => b.tutor_id));
}

export async function setCampTutors(periodId, tutorIds) {
  const { data, error, status } = await supabase.rpc('set_camp_tutors', { p_period_id: periodId, p_tutor_ids: tutorIds });
  return error ? gagal(error, status) : berhasil(data);
}
