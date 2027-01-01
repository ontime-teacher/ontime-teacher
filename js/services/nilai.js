// Nilai siswa. Tutor hanya mendapat kelas dan mata pelajaran yang dia ajar; database yang menentukan.
import { supabase } from '../supabase-client.js?v=ced62ec';
import { berhasil, gagal } from '../errors.js?v=ced62ec';

async function rpc(nama, isi) {
  const { data, error, status } = await supabase.rpc(nama, isi);
  return error ? gagal(error, status) : berhasil(data);
}
export const listGradeClasses = () => rpc('list_grade_classes', {});
/** k: satu baris dari listGradeClasses. */
export const getGrades = (k) => rpc('get_grades', { p_period_id: k.period_id, p_class_code: k.class_code, p_subject: k.subject });
/** rows: [{ enrollment_id, kind, date, score }], score null = dikosongkan. */
export const saveGrades = (k, rows) => rpc('save_grades', { p_period_id: k.period_id, p_class_code: k.class_code, p_subject: k.subject, p_rows: rows });
