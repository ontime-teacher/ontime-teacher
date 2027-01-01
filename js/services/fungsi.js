import { supabase } from '../supabase-client.js?v=ae2ab21';
import { gagal } from '../errors.js?v=ae2ab21';

/** Memanggil Edge Function. Jawabannya sudah berbentuk { ok, data, error }. */
export async function panggilFungsi(nama, body) {
  const { data, error } = await supabase.functions.invoke(nama, { body });
  if (error) {
    const isi = await error.context?.json?.().catch(() => null);
    return gagal(isi?.error ?? error, error.context?.status);
  }
  return data?.ok ? data : gagal(data?.error ?? {});
}
