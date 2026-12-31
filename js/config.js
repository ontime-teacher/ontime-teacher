// Hanya nilai publik: Project URL dan publishable key. Secret key tidak boleh ada di sini.
export const VERSI = '0.1.0';
export const AUTH_EMAIL_DOMAIN = 'ontime-teacher.invalid';

const STAGING = {
  supabaseUrl: 'https://lgomdpkilxtkxhflkyrs.supabase.co',
  publishableKey: 'sb_publishable_Ftww1c0CenALmlcJ_NjI2g_9BzSUVTx',
  storageKey: 'ontime-teacher-staging-auth',
};
const PRODUKSI = { supabaseUrl: '', publishableKey: '', storageKey: 'ontime-teacher-auth' };

/** Alamat yang tidak dikenal menghasilkan null, tidak pernah otomatis memakai produksi. */
export function pilihKonfigurasi({ hostname, pathname }) {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return STAGING;
  if (hostname.endsWith('.github.io')) {
    if (pathname.startsWith('/ontime-teacher-staging/')) return STAGING;
    // Sementara: selama PRODUKSI belum diisi, alamat ini dipakai untuk uji coba di HP dengan staging
    if (pathname.startsWith('/ontime-teacher/')) return PRODUKSI.supabaseUrl ? PRODUKSI : STAGING;
  }
  return null;
}
