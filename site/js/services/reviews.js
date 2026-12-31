// API-045
import { supabase } from '../supabase-client.js';
import { berhasil, gagal } from '../errors.js';

/** Jumlah yang menunggu keputusan Staff Akademik, tanpa mengambil barisnya. */
export async function getPendingCounts() {
  const hitung = (tabel) => supabase.from(tabel).select('id', { count: 'exact', head: true });
  const hasil = await Promise.all([
    hitung('attendance').eq('review_status', 'perlu_dicek'),
    hitung('requests').eq('type', 'koreksi').eq('status', 'menunggu'),
    hitung('requests').eq('type', 'izin').eq('status', 'menunggu'),
  ]);
  const salah = hasil.find((h) => h.error);
  if (salah) return gagal(salah.error, salah.status);
  const [reviews, corrections, leaves] = hasil.map((h) => h.count ?? 0);
  return berhasil({ reviews, corrections, leaves });
}
