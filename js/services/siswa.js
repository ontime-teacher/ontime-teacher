// Data siswa. Hanya bisa dibaca dan diubah Staff Akademik.
import { supabase } from '../supabase-client.js?v=5c4c0e2';
import { berhasil, gagal } from '../errors.js?v=5c4c0e2';

async function rpc(nama, isi) {
  const { data, error, status } = await supabase.rpc(nama, isi);
  return error ? gagal(error, status) : berhasil(data);
}

/** Semua siswa satu periode, urut kelas lalu nama. */
export async function listEnrollments(periodId) {
  const { data, error, status } = await supabase.from('enrollments')
    .select('id, class_code, pt_grammar, pt_speaking, stopped_on, student:students!student_id(id, full_name, gender)')
    .eq('period_id', periodId).order('class_code').order('id').limit(1000);
  if (error) return gagal(error, status);
  return berhasil(data.map(({ student, ...e }) => ({ ...e, student_id: student.id, full_name: student.full_name, gender: student.gender }))
    .sort((a, b) => a.class_code.localeCompare(b.class_code, 'id', { numeric: true }) || a.full_name.localeCompare(b.full_name, 'id')));
}

/** Siswa yang pernah terdaftar dengan nama yang sama, beserta kelas terakhirnya. */
export const findStudents = (names) => rpc('find_students', { p_names: names });

/** rows: [{ student_id, full_name, gender, class_code, pt_grammar, pt_speaking }]. Semuanya masuk bersama atau semuanya batal. */
export const addStudents = (periodId, rows) => rpc('add_students', { p_period_id: periodId, p_rows: rows });

export const updateEnrollment = (id, e) => rpc('update_enrollment', {
  p_id: id, p_full_name: e.full_name, p_gender: e.gender, p_class_code: e.class_code, p_pt_grammar: e.pt_grammar, p_pt_speaking: e.pt_speaking,
});

/** tanggal null = ikut lagi. */
export async function setStopped(id, tanggal) {
  const { data, error, status } = await supabase.from('enrollments').update({ stopped_on: tanggal }).eq('id', id).select('id');
  if (error) return gagal(error, status);
  return data.length ? berhasil({ id }) : gagal({ code: 'NOT_FOUND' });
}

export async function deleteEnrollment(id) {
  const { data, error, status } = await supabase.from('enrollments').delete().eq('id', id).select('id');
  if (error) return gagal(error, status);
  return data.length ? berhasil({ id }) : gagal({ code: 'NOT_FOUND' });
}
