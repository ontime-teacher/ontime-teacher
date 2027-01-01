// API-040
import { supabase } from '../supabase-client.js?v=9b0f428';
import { berhasil, gagal } from '../errors.js?v=9b0f428';

export const WADAH_FOTO = 'attendance-photos';

/** Mengunggah satu foto. Hasil gagal bisa berarti fotonya sebenarnya sudah ada dari percobaan sebelumnya. */
export async function unggahFoto(path, foto) {
  const { error: e } = await supabase.storage.from(WADAH_FOTO)
    .upload(path, await foto.arrayBuffer(), { contentType: 'image/jpeg' });
  if (!e) return berhasil();
  return gagal([413, 415].includes(Number(e.statusCode ?? e.status)) ? { code: 'PHOTO_INVALID' } : e, e.status);
}

/** Alamat sementara yang berlaku 5 menit. */
export async function getPhotoUrl(path) {
  const { data, error } = await supabase.storage.from(WADAH_FOTO).createSignedUrl(path, 300);
  if (!error) return berhasil({ url: data.signedUrl });
  const hilang = Number(error.statusCode ?? error.status) === 404 || /not found/i.test(error.message);
  return gagal(hilang ? { code: 'NOT_FOUND' } : error, error.status);
}
