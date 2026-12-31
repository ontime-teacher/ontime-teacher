// Aturan bersama fungsi yang dipanggil Cron dari database (tech spec 8.1). Tidak untuk browser, jadi tanpa CORS.
const sidik = async (teks: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(teks)));

/** Membandingkan sidik dengan waktu tetap agar rahasia tidak bisa ditebak dari lamanya jawaban. */
async function sama(a: string, b: string) {
  const [x, y] = await Promise.all([sidik(a), sidik(b)]);
  let beda = 0;
  for (let i = 0; i < x.length; i += 1) beda |= x[i] ^ y[i];
  return beda === 0;
}

export function buatHandlerCron(
  { nama, rahasia, kerja }: { nama: string; rahasia: string; kerja: () => Promise<Record<string, unknown>> },
) {
  const jawab = (status: number, isi: unknown) => new Response(JSON.stringify(isi), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
  const gagal = (status: number, code: string) => jawab(status, { ok: false, data: null, error: { code, fieldErrors: {}, detail: {} } });
  return async (req: Request): Promise<Response> => {
    if (!rahasia || !(await sama(req.headers.get('x-cron-secret') ?? '', rahasia))) return gagal(401, 'FORBIDDEN');
    if (req.method !== 'POST') return gagal(400, 'VALIDATION');
    try {
      return jawab(200, { ok: true, data: await kerja(), error: null });
    } catch (e) {
      const x = e as { code?: string; status?: number; name?: string };
      console.error(nama, x?.name ?? '', x?.code ?? '', x?.status ?? '');
      return gagal(500, 'UNKNOWN');
    }
  };
}
