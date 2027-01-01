import { supabase } from '../supabase-client.js?v=e6dacdc';
import { berhasil, gagal } from '../errors.js?v=e6dacdc';

/** Menambah (id kosong) atau mengubah satu baris. Nol baris berubah berarti datanya tidak ada. */
export async function simpanBaris(tabel, id, isi, kodeKosong = 'NOT_FOUND') {
  const q = id ? supabase.from(tabel).update(isi).eq('id', id) : supabase.from(tabel).insert(isi);
  const { data, error, status } = await q.select('id');
  if (error) return gagal(error, status);
  return data.length ? berhasil({ id: data[0].id }) : gagal({ code: kodeKosong });
}
