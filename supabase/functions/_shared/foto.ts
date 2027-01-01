// Penghapusan foto yang melewati masa simpan (tech spec 8.7). Daftarnya ditentukan database.
import type { Layanan } from './jenis.ts';

export async function bersihkanFoto(
  layanan: Pick<Layanan, 'rpc' | 'hapusFoto'>,
  { batasMs = 45_000, jam = Date.now }: { batasMs?: number; jam?: () => number } = {},
) {
  const mulai = jam();
  let deleted = 0;
  while (jam() - mulai < batasMs) {
    const daftar = (await layanan.rpc('service_photos_to_purge', { p_limit: 200 }) ?? []) as { path: string }[];
    if (!daftar.length) break;
    const terhapus = await layanan.hapusFoto(daftar.map((f) => f.path));
    if (!terhapus.length) throw new Error('Tidak ada foto yang bisa dihapus'); // jangan berputar tanpa hasil
    await layanan.rpc('service_mark_photos_purged', { p_paths: terhapus });
    deleted += terhapus.length;
  }
  return { deleted };
}
