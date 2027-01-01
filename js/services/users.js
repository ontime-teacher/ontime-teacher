// API-006 sampai API-010
import { supabase } from '../supabase-client.js?v=79064ab';
import { berhasil, gagal } from '../errors.js?v=79064ab';
import { panggilFungsi } from './fungsi.js?v=79064ab';

export const PER_HALAMAN = 25;

/** Hanya karakter yang aman di dalam filter; sisanya bisa mengubah arti pencarian. */
export const bersihkanCari = (teks) =>
  String(teks ?? '').slice(0, 80).replace(/[^\p{L}\p{N} .'-]/gu, '').trim();

export async function listUsers({ search = '', role = null, isActive = null, page = 1 } = {}) {
  const awal = (page - 1) * PER_HALAMAN;
  let q = supabase.from('profiles')
    .select('id, full_name, username, wa_number, role, is_active, must_change_password', { count: 'exact' });
  const cari = bersihkanCari(search);
  if (cari) q = q.or(`full_name.ilike."%${cari}%",username.ilike."%${cari}%"`);
  if (role) q = q.eq('role', role);
  if (isActive !== null) q = q.eq('is_active', isActive);
  const { data, error, status, count } = await q.order('full_name').order('id').range(awal, awal + PER_HALAMAN - 1);
  return error ? gagal(error, status) : berhasil({ rows: data, total: count ?? data.length });
}

/** Semua tutor untuk pilihan jadwal. Yang nonaktif ikut, agar namanya tetap terbaca di jadwal lama. */
export async function listTutors() {
  const { data, error, status } = await supabase.from('profiles')
    .select('id, full_name, is_active').eq('role', 'tutor').order('full_name').order('id').limit(500);
  return error ? gagal(error, status) : berhasil(data);
}

export const createUser = (isi) => panggilFungsi('create-user', isi);

export async function updateUser(id, { fullName, waNumber }) {
  const { error, status } = await supabase.rpc('update_user_profile', {
    p_user_id: id, p_full_name: fullName, p_wa_number: waNumber,
  });
  return error ? gagal(error, status) : berhasil();
}

export const setUsername = (userId, username) => panggilFungsi('set-username', { userId, username });
export const resetPassword = (userId) => panggilFungsi('reset-password', { userId });
export const deleteUser = (userId) => panggilFungsi('delete-user', { userId });
export const setUserActive = (userId, active) => panggilFungsi('set-user-active', { userId, active });
