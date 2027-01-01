import { createClient } from '@supabase/supabase-js';
import type { Layanan, Profil } from './jenis.ts';

type Opsi = { url: string; secret: string; publishable: string; fetch?: typeof fetch };

export function buatLayanan({ url, secret, publishable, fetch: ambil }: Opsi): Layanan {
  const opsi = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(ambil ? { global: { fetch: ambil } } : {}),
  };
  const admin = createClient(url, secret, opsi);
  const pastikan = (error: unknown) => { if (error) throw error; };

  return {
    async pengguna(jwt) {
      const { data, error } = await admin.auth.getUser(jwt);
      if (error) {
        // Token ditolak berarti belum login; gangguan layanan tidak boleh disamarkan sebagai sesi habis
        if (error.status && error.status >= 400 && error.status < 500 && error.status !== 429) return null;
        throw error;
      }
      return { id: data.user.id, email: data.user.email ?? '' };
    },
    async profil(id) {
      const { data, error } = await admin.from('profiles')
        .select('id, username, role, is_active, must_change_password').eq('id', id).maybeSingle();
      pastikan(error);
      return data as Profil | null;
    },
    async rpc(nama, isi) {
      const { data, error } = await admin.rpc(nama, isi);
      pastikan(error);
      return data;
    },
    async buatAkun(email, password) {
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) throw error;
      return data.user.id;
    },
    async hapusAkun(id) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error?.code !== 'user_not_found') pastikan(error);
    },
    async ubahEmail(id, email) {
      // email_confirm: alamatnya internal, jadi tidak ada surat konfirmasi
      pastikan((await admin.auth.admin.updateUserById(id, { email, email_confirm: true })).error);
    },
    async ubahPassword(id, password) {
      pastikan((await admin.auth.admin.updateUserById(id, { password })).error);
    },
    async aturBlokir(id, blokir) {
      pastikan((await admin.auth.admin.updateUserById(id, { ban_duration: blokir ? '876000h' : 'none' })).error);
    },
    async passwordBenar(email, password) {
      // Client terpisah agar sesi percobaan tidak menggantikan hak admin
      const { error } = await createClient(url, publishable, opsi).auth.signInWithPassword({ email, password });
      if (error?.code === 'invalid_credentials') return false;
      pastikan(error);
      return true;
    },
    async cabutSesiLain(jwt) {
      pastikan((await admin.auth.admin.signOut(jwt, 'others')).error);
    },
    async hapusFoto(path) {
      const { data, error } = await admin.storage.from('attendance-photos').remove(path);
      pastikan(error);
      return (data ?? []).map((f) => f.name);
    },
  };
}
