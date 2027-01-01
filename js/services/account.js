// API-001 sampai API-005
import { supabase } from '../supabase-client.js?v=6eb943f';
import { AUTH_EMAIL_DOMAIN } from '../config.js?v=6eb943f';
import { alamatInternal } from '../lib/username.js?v=6eb943f';
import { berhasil, gagal } from '../errors.js?v=6eb943f';
import { panggilFungsi } from './fungsi.js?v=6eb943f';

const KOLOM = 'id, full_name, username, wa_number, role, must_change_password, privacy_ack_at';

/** Sesi null dengan ok=true berarti memang belum login; gagal jaringan dilaporkan terpisah. */
export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error?.name === 'AuthRetryableFetchError') return gagal(error);
  return berhasil(data.session);
}

export async function getMyProfile(userId) {
  const { data, error, status } = await supabase.from('profiles').select(KOLOM).eq('id', userId).maybeSingle();
  if (error) return gagal(error, status);
  return data ? berhasil(data) : gagal({ code: 'ACCOUNT_INACTIVE' });
}

export async function signIn(username, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: alamatInternal(username, AUTH_EMAIL_DOMAIN), password,
  });
  if (error) return gagal(error);
  const profil = await getMyProfile(data.user.id);
  if (!profil.ok) await signOut();
  return profil;
}

export async function signOut() {
  await supabase.auth.signOut({ scope: 'local' });
  return berhasil({});
}

export async function changePassword({ username, currentPassword, newPassword }) {
  const hasil = await panggilFungsi('change-password', { currentPassword, newPassword });
  if (!hasil.ok) return hasil;
  return signIn(username, newPassword);
}

export async function acknowledgePrivacy() {
  const { error, status } = await supabase.rpc('acknowledge_privacy');
  return error ? gagal(error, status) : berhasil();
}

export const onSignedOut = (panggil) =>
  supabase.auth.onAuthStateChange((kejadian) => { if (kejadian === 'SIGNED_OUT') panggil(); });
