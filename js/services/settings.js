// API-016 sampai API-019
import { supabase } from '../supabase-client.js?v=6eb943f';
import { berhasil, gagal } from '../errors.js?v=6eb943f';
import { simpanBaris } from './tabel.js?v=6eb943f';

export async function getSettings() {
  const { data, error, status } = await supabase.from('app_settings')
    .select('tolerance_minutes, open_before_minutes, reminder_minutes, reminder_move_minutes, staff_alert_minutes, correction_days, updated_at')
    .eq('id', 1).maybeSingle();
  if (error) return gagal(error, status);
  return data ? berhasil(data) : gagal({ code: 'FORBIDDEN' });
}

/** updatedAt mencegah dua staf saling menimpa tanpa sadar. */
export async function updateSettings(isi, updatedAt) {
  const { data, error, status } = await supabase.from('app_settings')
    .update(isi).eq('id', 1).eq('updated_at', updatedAt).select('updated_at');
  if (error) return gagal(error, status);
  return data.length ? berhasil(data[0]) : gagal({ code: 'CONFLICT' });
}

export async function listLessonSlots({ includeInactive = false } = {}) {
  let q = supabase.from('lesson_slots').select('id, program, name, start_time, end_time, is_active');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error, status } = await q.order('start_time').order('id');
  return error ? gagal(error, status) : berhasil(data);
}

export const saveLessonSlot = (id, isi) => simpanBaris('lesson_slots', id, isi);
