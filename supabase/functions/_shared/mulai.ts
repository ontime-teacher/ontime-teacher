import { buatHandlerCron } from './cron.ts';
import { buatHandler } from './http.ts';
import type { Aksi, Layanan } from './jenis.ts';
import { buatLayanan } from './layanan.ts';

export const wajib = (nama: string) => {
  const nilai = Deno.env.get(nama);
  if (!nilai) throw new Error(`Rahasia ${nama} belum diisi`);
  return nilai;
};

export const domainAkun = () => wajib('AUTH_EMAIL_DOMAIN');

const layananPlatform = () => buatLayanan({
  url: wajib('SUPABASE_URL'),
  secret: JSON.parse(wajib('SUPABASE_SECRET_KEYS')).default,
  publishable: JSON.parse(wajib('SUPABASE_PUBLISHABLE_KEYS')).default,
});

export function mulaiCron(nama: string, kerja: (layanan: Layanan) => Promise<Record<string, unknown>>) {
  const layanan = layananPlatform();
  Deno.serve(buatHandlerCron({ nama, rahasia: wajib('CRON_SECRET'), kerja: () => kerja(layanan) }));
}

export function mulai(nama: string, aksi: Aksi, semuaPeran = false) {
  const layanan = layananPlatform();
  const asal = wajib('ALLOWED_ORIGINS').split(',').map((a) => a.trim());
  Deno.serve(buatHandler({ nama, aksi, layanan, asal, semuaPeran }));
}
