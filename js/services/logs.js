// API-043 dan API-044
import { supabase } from '../supabase-client.js?v=ced62ec';
import { berhasil, gagal } from '../errors.js?v=ced62ec';
import { tambahHari } from '../lib/tanggal.js?v=ced62ec';

export const PER_HALAMAN = 25;

/** Rentang tanggal WITA, termasuk hari terakhir. */
async function ambil(tabel, kolom, { from, to, saring = {}, page = 1 }) {
  const awal = (page - 1) * PER_HALAMAN;
  let q = supabase.from(tabel).select(kolom, { count: 'exact' });
  if (from) q = q.gte('created_at', `${from}T00:00:00+08:00`);
  if (to) q = q.lt('created_at', `${tambahHari(to, 1)}T00:00:00+08:00`);
  for (const [k, v] of Object.entries(saring)) if (v) q = q.eq(k, v);
  const { data, error, status, count } = await q.order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(awal, awal + PER_HALAMAN - 1);
  return error ? gagal(error, status) : berhasil({ rows: data, total: count ?? data.length });
}

export const listWhatsappLogs = ({ status, ...o }) =>
  ambil('whatsapp_logs', 'id, type, status, attempts, last_error, created_at, sent_at, recipient:profiles!recipient_id(full_name)', { ...o, saring: { status } });

export const listAuditLogs = ({ entity, ...o }) =>
  ambil('audit_logs', 'id, action, entity, entity_id, old_value, new_value, reason, created_at, actor:profiles!actor_id(full_name)', { ...o, saring: { entity } });

const SUMBER = {
  profiles: ['profiles', 'id', 'id, full_name'], rooms: ['rooms', 'id', 'id, name'], buildings: ['buildings', 'id', 'id, name'],
  lesson_slots: ['lesson_slots', 'id', 'id, name'], periods: ['periods', 'id', 'id, name'], schedules: ['schedules', 'id', 'id, subject, class_code'],
  tutor_unavailability: ['tutor_unavailability', 'id', 'id, tutor:profiles!tutor_id(full_name)'],
  students: ['students', 'id', 'id, full_name'], enrollments: ['enrollments', 'id', 'id, class_code, student:students!student_id(full_name)'],
  grades: ['grade_details', 'id', 'id, full_name, class_code, subject, kind, graded_on'],
  programs: ['programs', 'id', 'id, name'],
  requests: ['requests', 'id', 'id, type, date_from, tutor_id'],
  class_sessions: ['session_details', 'session_id', 'session_id, subject, starts_at, room_name'],
  attendance: ['session_details', 'attendance_id', 'attendance_id, subject, starts_at, assigned_tutor_name'],
};

/** acuan: { tabel: Set(id) }. Hasil: Map "tabel:id" ke barisnya, agar log menyebut nama dan bukan kode. */
export async function lookupEntities(acuan) {
  const peta = new Map();
  const daftar = Object.entries(acuan).filter(([t, ids]) => SUMBER[t] && ids.size);
  const hasil = await Promise.all(daftar.map(([t, ids]) => {
    const [tabel, kunci, kolom] = SUMBER[t];
    return supabase.from(tabel).select(kolom).in(kunci, [...ids]);
  }));
  const salah = hasil.find((h) => h.error);
  if (salah) return gagal(salah.error, salah.status);
  hasil.forEach((h, i) => { for (const b of h.data) peta.set(`${daftar[i][0]}:${b[SUMBER[daftar[i][0]][1]]}`, b); });
  return berhasil(peta);
}
