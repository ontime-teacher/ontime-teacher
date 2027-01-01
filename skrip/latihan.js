// Latihan pemulihan: isi cadangan dipasang ke database kosong di memori, lalu dibandingkan baris demi baris.
import { siapkan } from '../tests/db/siapkan.js';
import { TABEL, sqlPulih } from './cadangan.js';

const urutkan = (v) => (Array.isArray(v) ? v.map(urutkan)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, urutkan(v[k])])) : v);
const sidik = (baris) => baris.map((b) => JSON.stringify(urutkan(b))).sort();

/** Mengembalikan [[tabel, jumlah baris]]. Gagal bila ada satu baris saja yang berbeda. */
export async function latihan(cadangan) {
  const u = await siapkan();
  try {
    // Skema auth milik Supabase ditiru sebagai kolom teks; bentuk aslinya tidak ikut teruji
    await u.admin('create table auth.identities ()');
    const teks = {};
    for (const t of TABEL.slice(0, 2)) {
      const ada = t === 'auth.users' ? ['id', 'email'] : [];
      teks[t] = Object.keys(cadangan.tabel[t][0] ?? {}).filter((k) => !ada.includes(k));
      for (const k of teks[t]) await u.admin(`alter table ${t} add column "${k}" text`);
    }
    await u.admin(`set timezone = 'UTC'`);
    await u.db.exec(sqlPulih(cadangan));
    const hasil = [];
    for (const t of TABEL) {
      if (t.startsWith('public.')) {
        const pulih = (await u.admin(`select row_to_json(x) as b from ${t} x`)).map((r) => r.b);
        const [a, b] = [sidik(cadangan.tabel[t]), sidik(pulih)];
        if (a.length !== b.length || a.some((x, i) => x !== b[i])) throw new Error(`${t}: hasil pemulihan berbeda dari cadangan`);
      } else {
        const [{ n }] = await u.admin(`select count(*)::int as n from ${t}`);
        if (n !== cadangan.tabel[t].length) throw new Error(`${t}: jumlah baris berbeda`);
      }
      hasil.push([t, cadangan.tabel[t].length]);
    }
    return hasil;
  } finally { await u.db.close(); }
}
