// Nilai siswa. Tutor hanya mendapat kelas dan mata pelajaran yang dia ajar; database yang menentukan.
import { supabase } from '../supabase-client.js?v=8c1f2d8';
import { berhasil, gagal } from '../errors.js?v=8c1f2d8';

async function rpc(nama, isi) {
  const { data, error, status } = await supabase.rpc(nama, isi);
  return error ? gagal(error, status) : berhasil(data);
}
export const listGradeClasses = () => rpc('list_grade_classes', {});
/** k: satu baris dari listGradeClasses. */
export const getGrades = (k) => rpc('get_grades', { p_period_id: k.period_id, p_class_code: k.class_code, p_subject: k.subject });
/** Semua kelas dan nilai satu periode. Hanya untuk staf. */
export const getGradeRecap = (periodId) => rpc('get_grade_recap', { p_period_id: periodId });
/** rows: [{ enrollment_id, kind, date, score }], score null = dikosongkan. */
export const saveGrades = (k, rows) => rpc('save_grades', { p_period_id: k.period_id, p_class_code: k.class_code, p_subject: k.subject, p_rows: rows });
