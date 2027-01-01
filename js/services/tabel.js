import { supabase } from '../supabase-client.js?v=fb92953';
import { berhasil, gagal } from '../errors.js?v=fb92953';

/** Menambah (id kosong) atau mengubah satu baris. Nol baris berubah berarti datanya tidak ada. */
export async function simpanBaris(tabel, id, isi, kodeKosong = 'NOT_FOUND') {
  const q = id ? supabase.from(tabel).update(isi).eq('id', id) : supabase.from(tabel).insert(isi);
  const { data, error, status } = await q.select('id');
  if (error) return gagal(error, status);
  return data.length ? berhasil({ id: data[0].id }) : gagal({ code: kodeKosong });
}

/** Kumpulan id yang belum pernah dipakai, sehingga masih boleh dihapus. */
export async function listUnused(tabel) {
  const { data, error, status } = await supabase.rpc('list_unused', { p_entity: tabel });
  return error ? gagal(error, status) : berhasil(new Set(data.map((b) => b.id)));
}

export async function hapusBaris(tabel, id) {
  const { error, status } = await supabase.rpc('delete_unused', { p_entity: tabel, p_id: id });
  return error ? gagal(error, status) : berhasil();
}
