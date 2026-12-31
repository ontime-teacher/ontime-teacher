import { buatHandler } from './http.ts';
import type { Aksi } from './jenis.ts';
import { buatLayanan } from './layanan.ts';

const wajib = (nama: string) => {
  const nilai = Deno.env.get(nama);
  if (!nilai) throw new Error(`Rahasia ${nama} belum diisi`);
  return nilai;
};

export const domainAkun = () => wajib('AUTH_EMAIL_DOMAIN');

export function mulai(nama: string, aksi: Aksi, semuaPeran = false) {
  const layanan = buatLayanan({
    url: wajib('SUPABASE_URL'),
    secret: JSON.parse(wajib('SUPABASE_SECRET_KEYS')).default,
    publishable: JSON.parse(wajib('SUPABASE_PUBLISHABLE_KEYS')).default,
  });
  const asal = wajib('ALLOWED_ORIGINS').split(',').map((a) => a.trim());
  Deno.serve(buatHandler({ nama, aksi, layanan, asal, semuaPeran }));
}
