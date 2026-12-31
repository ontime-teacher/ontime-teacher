// Pengiriman WhatsApp lewat Fonnte (tech spec 8.6). Log tidak pernah memuat nomor, isi pesan, atau token.
import type { Layanan } from './jenis.ts';

type Pesan = { id: string; target: string; body: string };
type Hasil = { ok: boolean; providerId: string | null; error: string | null };
export type Kirim = (p: Pesan) => Promise<Hasil>;

const gagal = (error: string): Hasil => ({ ok: false, providerId: null, error });

/** hanyaKe: bila diisi, pesan ke nomor lain ditolak. Dipakai selama uji coba agar nomor contoh tidak menerima pesan. */
export function pengirimFonnte(
  { token, hanyaKe = [], batasMs = 8000, ambil = fetch }:
  { token: string; hanyaKe?: string[]; batasMs?: number; ambil?: typeof fetch },
): Kirim {
  return async ({ target, body }) => {
    if (hanyaKe.length && !hanyaKe.includes(target)) return gagal('NOMOR_DI_LUAR_DAFTAR_UJI');
    try {
      const r = await ambil('https://api.fonnte.com/send', {
        method: 'POST',
        headers: { Authorization: token },
        body: new URLSearchParams({ target, message: body, countryCode: '62' }),
        signal: AbortSignal.timeout(batasMs),
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.status === true) {
        const id = Array.isArray(j.id) ? j.id[0] : j.id;
        return { ok: true, providerId: id == null ? null : String(id).slice(0, 100), error: null };
      }
      // Alasan dari Fonnte ditampilkan ke staf; deretan angka panjang bisa berupa nomor, jadi disamarkan
      if (typeof j?.reason === 'string') return gagal(j.reason.replace(/\d{6,}/g, '***').slice(0, 200));
      return gagal(r.ok ? 'JAWABAN_TIDAK_DIKENAL' : `HTTP_${r.status}`);
    } catch (e) {
      return gagal((e as Error)?.name === 'TimeoutError' ? 'BATAS_WAKTU' : 'TIDAK_TERHUBUNG');
    }
  };
}

/**
 * Pesan diambil sedikit demi sedikit. Yang sudah diambil tetapi tidak sempat dikirim tidak akan dikirim ulang
 * oleh database, jadi jangan mengambil lebih banyak daripada yang pasti selesai.
 */
export async function kirimAntrean(
  layanan: Pick<Layanan, 'rpc'>, kirim: Kirim,
  { sekaligus = 5, batasMs = 45_000, jam = Date.now }: { sekaligus?: number; batasMs?: number; jam?: () => number } = {},
) {
  const mulai = jam();
  let sent = 0, failed = 0;
  while (jam() - mulai < batasMs) {
    const pesan = (await layanan.rpc('service_claim_messages', { p_limit: sekaligus }) ?? []) as Pesan[];
    if (!pesan.length) break;
    await Promise.all(pesan.map(async (p) => {
      const h = await kirim(p);
      h.ok ? sent += 1 : failed += 1;
      const catat = () => layanan.rpc('service_complete_message', {
        p_id: p.id, p_ok: h.ok, p_provider_id: h.providerId, p_error: h.error,
      });
      // Bila dua kali gagal dicatat, database menandainya HASIL_TIDAK_DIKETAHUI dan tidak mengirim ulang
      await catat().catch(catat).catch((e) => console.error('send-whatsapp', 'catat', e?.code ?? ''));
    }));
  }
  return { sent, failed };
}
