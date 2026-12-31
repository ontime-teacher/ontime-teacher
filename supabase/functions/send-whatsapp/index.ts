import { mulaiCron, wajib } from '../_shared/mulai.ts';
import { kirimAntrean, pengirimFonnte } from '../_shared/wa.ts';

const kirim = pengirimFonnte({
  token: wajib('FONNTE_TOKEN'),
  hanyaKe: (Deno.env.get('WA_HANYA_KE') ?? '').split(',').map((n) => n.trim()).filter(Boolean),
});
mulaiCron('send-whatsapp', (layanan) => kirimAntrean(layanan, kirim));
