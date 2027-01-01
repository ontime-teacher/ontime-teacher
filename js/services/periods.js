// API-020 sampai API-026
import { supabase } from '../supabase-client.js?v=8c1f2d8';
import { berhasil, gagal } from '../errors.js?v=8c1f2d8';
import { simpanBaris } from './tabel.js?v=8c1f2d8';

export const PER_HALAMAN = 25;
const KOLOM = 'id, name, program, start_date, end_date, status, updated_at';

export async function listPeriods({ page = 1 } = {}) {
  const awal = (page - 1) * PER_HALAMAN;
  const { data, error, status, count } = await supabase.from('periods').select(KOLOM, { count: 'exact' })
    .order('start_date', { ascending: false }).order('id').range(awal, awal + PER_HALAMAN - 1);
  return error ? gagal(error, status) : berhasil({ rows: data, total: count ?? data.length });
}

export async function getPeriod(id) {
  const { data, error, status } = await supabase.from('periods').select(KOLOM).eq('id', id).maybeSingle();
  if (error) return gagal(error, status);
  return data ? berhasil(data) : gagal({ code: 'NOT_FOUND' });
}

/** Hanya periode Draf yang boleh diubah, jadi nol baris berarti periodenya sudah bukan Draf. */
export const savePeriod = (id, isi) => simpanBaris('periods', id, isi, 'PERIOD_NOT_DRAFT');

export async function deletePeriod(id) {
  const { data, error, status } = await supabase.from('periods').delete().eq('id', id).select('id');
  if (error) return gagal(error, status);
  return data.length ? berhasil({ id }) : gagal({ code: 'PERIOD_NOT_DRAFT' });
}

async function rpc(nama, isi) {
  const { data, error, status } = await supabase.rpc(nama, isi);
  return error ? gagal(error, status) : berhasil(data);
}

export const copyPeriod = (sumber, { name, program, start_date, end_date }) =>
  rpc('copy_period', { p_source_id: sumber, p_name: name, p_start: start_date, p_end: end_date, p_program: program });

export async function listSchedules(periodId) {
  const { data, error, status } = await supabase.from('schedules')
    .select('id, class_code, slot_id, room_id, tutor_id, subject').eq('period_id', periodId)
    .order('slot_id').order('id').limit(200);
  return error ? gagal(error, status) : berhasil(data);
}

/** Sesi mendatang periode lain di rentang tanggal periode ini, untuk menandai bentrok. */
export const listBusySessions = (periodId) => rpc('list_busy_sessions', { p_period_id: periodId });

/** Semua perubahan tersimpan bersama atau semuanya batal. */
export const saveSchedules = (periodId, rows, deleteIds = []) =>
  rpc('save_schedules', { p_period_id: periodId, p_rows: rows, p_delete_ids: deleteIds });

export const activatePeriod = (periodId) => rpc('activate_period', { p_period_id: periodId });
/** Hasil keduanya jumlah sesi yang dihapus atau dibatalkan. */
export const deactivatePeriod = (periodId) => rpc('deactivate_period', { p_period_id: periodId });
export const endPeriod = (periodId, reason) => rpc('end_period', { p_period_id: periodId, p_reason: reason });

/** Apakah sudah ada kelas yang mulai. Hanya untuk memilih tombol; keputusannya tetap di database. */
export async function periodStarted(periodId) {
  const { error, status, count } = await supabase.from('class_sessions').select('id', { count: 'exact', head: true })
    .eq('period_id', periodId).lte('starts_at', new Date().toISOString());
  return error ? gagal(error, status) : berhasil(count > 0);
}
