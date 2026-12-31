import { createClient } from './vendor/supabase-js.js';
import { pilihKonfigurasi } from './config.js';

const konfigurasi = pilihKonfigurasi(location);
export const siapDipakai = Boolean(konfigurasi?.supabaseUrl && konfigurasi?.publishableKey);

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
