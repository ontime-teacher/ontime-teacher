// Aturan bersama fungsi yang dipanggil pengguna (tech spec 8.1).
import { Galat, type Aksi, type Layanan } from './jenis.ts';

const STATUS: Record<string, number> = {
  VALIDATION: 400, WRONG_PASSWORD: 400, USE_CHANGE_PASSWORD: 400, NOT_FOUND: 400,
  SESSION_EXPIRED: 401, FORBIDDEN: 403, USERNAME_TAKEN: 409, LAST_STAFF: 409,
  HAS_FUTURE_SESSIONS: 409, HAS_HISTORY: 409, RATE_LIMITED: 429,
};

/** Error database atau Auth menjadi kode aplikasi. Yang tidak dikenal tidak dibocorkan ke browser. */
function keGalat(e: unknown): Galat {
  if (e instanceof Galat) return e;
  const x = (e ?? {}) as { code?: string; message?: string; details?: string; status?: number };
  if (x.code === 'P0001' && x.message && STATUS[x.message]) {
    let detail = {};
    try { detail = JSON.parse(x.details ?? '{}') ?? {}; } catch { /* tanpa detail */ }
    return new Galat(x.message, {}, detail);
  }
  if (x.code === '42501') return new Galat('FORBIDDEN');
  if (x.code === 'email_exists' || x.code === 'user_already_exists') return new Galat('USERNAME_TAKEN');
  if (x.code === '23505' && x.message?.includes('profiles_username_key_uq')) return new Galat('USERNAME_TAKEN');
  if (['23514', '23502', '22P02', 'weak_password'].includes(x.code ?? '')) return new Galat('VALIDATION');
  if (x.status === 429) return new Galat('RATE_LIMITED');
  return new Galat('UNKNOWN');
}

export function buatHandler(
  { nama, aksi, layanan, asal, semuaPeran = false }:
  { nama: string; aksi: Aksi; layanan: Layanan; asal: string[]; semuaPeran?: boolean },
) {
  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('origin');
    const kepala: Record<string, string> = {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin',
    };
    if (origin && asal.includes(origin)) {
      kepala['Access-Control-Allow-Origin'] = origin;
      kepala['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      kepala['Access-Control-Allow-Headers'] =
        'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage';
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: kepala });

    const jawab = (status: number, isi: unknown) => new Response(JSON.stringify(isi), { status, headers: kepala });
    try {
      if (req.method !== 'POST') throw new Galat('VALIDATION');

      const jwt = /^Bearer (.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
      const akun = jwt ? await layanan.pengguna(jwt) : null;
      if (!jwt || !akun) throw new Galat('SESSION_EXPIRED');
      const profil = await layanan.profil(akun.id);
      if (!profil?.is_active) throw new Galat('FORBIDDEN');
      if (!semuaPeran && (profil.must_change_password || profil.role !== 'staff_akademik')) throw new Galat('FORBIDDEN');

      const isi = await req.json().catch(() => null);
      if (!isi || typeof isi !== 'object' || Array.isArray(isi)) throw new Galat('VALIDATION');
      const data = await aksi(isi, { ...akun, jwt, profil }, layanan);
      return jawab(200, { ok: true, data, error: null });
    } catch (e) {
      const g = keGalat(e);
      // Log hanya kode, tanpa pesan asli yang mungkin memuat data pribadi
      if (g.code === 'UNKNOWN') {
        const x = e as { code?: string; status?: number; name?: string };
        console.error(nama, x?.name ?? '', x?.code ?? '', x?.status ?? '');
      }
      return jawab(STATUS[g.code] ?? 500, {
        ok: false, data: null, error: { code: g.code, fieldErrors: g.fieldErrors, detail: g.detail },
      });
    }
  };
}
