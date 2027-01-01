// Logo aplikasi. Dibaca juga oleh halaman masuk, sebelum login.
import { supabase } from '../supabase-client.js?v=8c1f2d8';
import { berhasil, gagal } from '../errors.js?v=8c1f2d8';

const JEDA = 10 * 60_000;
const ambil = (kolom) => supabase.from('branding').select(kolom).eq('id', 1).maybeSingle();

/** Gambar hanya diunduh bila versinya berubah. Gagal tidak mengganggu halaman: logo terakhir tetap dipakai. */
export async function segarkanLogo({ paksa = false } = {}) {
  const ingat = window.logoOnTime.baca();
  const umur = Date.now() - (ingat.dicek ?? 0);
  if (!paksa && umur >= 0 && umur < JEDA) return;
  const versi = await ambil('updated_at');
  if (versi.error) return;
  const kini = versi.data?.updated_at ?? null;
  if (kini === ingat.versi) return window.logoOnTime.simpan({ ...ingat, dicek: Date.now() });
  const isi = await ambil('logo, updated_at');
  if (!isi.error) window.logoOnTime.simpan({ logo: isi.data?.logo ?? null, versi: isi.data?.updated_at ?? null, dicek: Date.now() });
}

/** logo: data URL, atau null untuk kembali ke ikon jam. */
export async function setLogo(logo) {
  const { data, error, status } = await supabase.rpc('set_logo', { p_logo: logo });
  if (error) return gagal(error, status);
  window.logoOnTime.simpan({ logo, versi: data, dicek: Date.now() });
  return berhasil(data);
}
