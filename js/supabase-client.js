import { createClient } from './vendor/supabase-js.js?v=fb92953';
import { pilihKonfigurasi } from './config.js?v=fb92953';

const konfigurasi = pilihKonfigurasi(location);
export const siapDipakai = Boolean(konfigurasi?.supabaseUrl && konfigurasi?.publishableKey);

const adaSesiTersimpan = () => { try { return Boolean(localStorage.getItem(konfigurasi.storageKey)); } catch { return false; } };
/** Dibaca sebelum client dibuat, karena supabase-js langsung menghapus sesi yang gagal diperbarui. */
export const pernahMasuk = siapDipakai && adaSesiTersimpan();

const fetchBerbatas = (url, opsi = {}) => {
  const batas = AbortSignal.timeout(15_000);
  return fetch(url, { ...opsi, signal: opsi.signal ? AbortSignal.any([opsi.signal, batas]) : batas });
};

export const supabase = siapDipakai
  ? createClient(konfigurasi.supabaseUrl, konfigurasi.publishableKey, {
      auth: { storageKey: konfigurasi.storageKey, detectSessionInUrl: false },
      global: { fetch: fetchBerbatas },
    })
  : null;
