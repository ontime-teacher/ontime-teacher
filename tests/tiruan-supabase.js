// Supabase tiruan: database asli dari migrasi (PGlite) + Auth dan Data API secukupnya.
// Edge Function yang dijalankan adalah kode aslinya di supabase/functions/_shared.
import { siapkan } from './db/siapkan.js';
import { aturAktif, buatPengguna, gantiUsername, gantiPassword, hapusPengguna, resetPassword } from '../supabase/functions/_shared/akun.ts';
import { buatHandler } from '../supabase/functions/_shared/http.ts';
import { buatLayanan } from '../supabase/functions/_shared/layanan.ts';

export const URL_API = 'https://tiruan.supabase.co';
export const PUBLIK = 'sb_publishable_uji';
const RAHASIA = 'sb_secret_uji';
export const DOMAIN = 'ontime-teacher.invalid';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

export async function tiruanSupabase({ asal }) {
  const u = await siapkan();
  const auth = new Map(); // email -> { id, email, password, blokir }
  const sesi = new Map(); // jwt -> id
  const keadaan = { u, auth, sesi, gagal: null, berkas: new Map() }; // gagal: (metode, jalur) => { status, isi } | null
  const json = (status, isi, kepala = {}) => new Response(isi === undefined ? null : JSON.stringify(isi), { status, headers: { 'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01', ...kepala } });
  const cariId = (id) => [...auth.values()].find((a) => a.id === id);
  const galatDb = (e) => json(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message, details: e.detail ?? null, hint: null });

  async function layani(url, opsi = {}) {
    const { pathname: jalur, searchParams: q } = new URL(url);
    const metode = opsi.method ?? 'GET';
    const kepala = new Headers(opsi.headers);
    const berkas = jalur.startsWith('/storage/v1/');
    const isi = opsi.body && !berkas ? JSON.parse(opsi.body) : {};
    const paksa = keadaan.gagal?.(metode, jalur);
    if (paksa) return json(paksa.status, paksa.isi);
    const admin = kepala.get('apikey') === RAHASIA;
    const jwt = kepala.get('authorization')?.replace(/^Bearer /, '');

    if (jalur === '/auth/v1/token') {
      const a = auth.get(isi.email);
      if (!a || a.password !== isi.password) return json(400, { code: 'invalid_credentials', msg: 'x' });
      if (a.blokir) return json(400, { code: 'user_banned', msg: 'x' });
      const exp = Math.floor((keadaan.kini ?? Date.now()) / 1000) + 3600; // kini: jam browser uji, bila disetel
      const token = `${b64({ alg: 'HS256' })}.${b64({ sub: a.id, exp, n: crypto.randomUUID() })}.eA`;
      sesi.set(token, a.id);
      return json(200, { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: { id: a.id, email: a.email } });
    }
    if (jalur === '/auth/v1/user') {
      const a = cariId(sesi.get(jwt));
      return a && !a.blokir ? json(200, { id: a.id, email: a.email }) : json(403, { code: 'bad_jwt', msg: 'x' });
    }
    if (jalur === '/auth/v1/logout') {
      const id = sesi.get(jwt);
      for (const [t, milik] of sesi) if (milik === id && (q.get('scope') === 'others' ? t !== jwt : t === jwt)) sesi.delete(t);
      return new Response(null, { status: 204 });
    }
    if (jalur.startsWith('/auth/v1/admin/users')) {
      if (!admin) return json(403, { code: 'not_admin', msg: 'x' });
      const id = jalur.split('/')[5];
      if (metode === 'POST') {
        if (auth.has(isi.email)) return json(422, { code: 'email_exists', msg: 'x' });
        const a = { id: crypto.randomUUID(), email: isi.email, password: isi.password, blokir: false };
        await u.admin('insert into auth.users (id, email) values ($1,$2)', [a.id, a.email]);
        auth.set(a.email, a);
        return json(200, { id: a.id, email: a.email });
      }
      const a = cariId(id);
      if (!a) return json(404, { code: 'user_not_found', msg: 'x' });
      if (metode === 'DELETE') { await u.admin('delete from auth.users where id = $1', [id]); auth.delete(a.email); return json(200, {}); }
      if (isi.email && isi.email !== a.email) {
        if (auth.has(isi.email)) return json(422, { code: 'email_exists', msg: 'x' });
        auth.delete(a.email);
        a.email = isi.email;
        auth.set(a.email, a);
      }
      if (isi.password) a.password = isi.password;
      if (isi.ban_duration) a.blokir = isi.ban_duration !== 'none';
      return json(200, { id: a.id, email: a.email });
    }

    const pelaku = admin ? 'service' : sesi.get(jwt) ?? null;
    const unggah = metode === 'POST' && /^\/storage\/v1\/object\/(?!sign\/)([\w-]+)\/(.+)$/.exec(jalur);
    if (unggah) {
      // Seperti Storage asli: status HTTP 400 dengan statusCode di dalam isi
      const tolak = (statusCode, message) => json(400, { statusCode, error: message, message });
      const [w] = await u.admin('select * from storage.buckets where id = $1', [unggah[1]]);
      if (opsi.body.length > w.file_size_limit) return tolak('413', 'Payload too large');
      if (!w.allowed_mime_types.includes(kepala.get('content-type'))) return tolak('415', 'mime type not supported');
      try {
        await u.sebagai(pelaku, 'insert into storage.objects (bucket_id, name) values ($1,$2)', [unggah[1], unggah[2]]);
      } catch (e) { return e.code === '23505' ? tolak('409', 'The resource already exists') : tolak('403', 'new row violates row-level security policy'); }
      keadaan.foto = { nama: unggah[2], isi: Buffer.from(opsi.body) };
      keadaan.berkas.set(unggah[2], keadaan.foto.isi);
      return json(200, { Id: 'x', Key: `${unggah[1]}/${unggah[2]}` });
    }
    if (metode === 'DELETE' && /^\/storage\/v1\/object\/[\w-]+$/.test(jalur)) {
      if (!admin) return json(200, []); // tanpa policy DELETE, Storage asli tidak menghapus apa pun
      const { prefixes } = JSON.parse(opsi.body);
      return json(200, await u.admin('delete from storage.objects where bucket_id = $1 and name = any ($2) returning name', [jalur.split('/').pop(), prefixes]));
    }
    const tanda = /^\/storage\/v1\/object\/sign\/([\w-]+)\/(.+)$/.exec(jalur);
    if (tanda && metode === 'POST') {
      const ada = await u.sebagai(pelaku, 'select 1 from storage.objects where bucket_id = $1 and name = $2', [tanda[1], tanda[2]]);
      return ada.length ? json(200, { signedURL: `/object/sign/${tanda[1]}/${tanda[2]}?token=uji` })
        : json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    }
    if (tanda) return new Response(keadaan.berkas.get(tanda[2]), { status: 200, headers: { 'content-type': 'image/jpeg' } });
    if (jalur.startsWith('/rest/v1/rpc/')) {
      const nama = jalur.split('/').pop();
      const kunci = Object.keys(isi);
      try {
        const [f] = await u.admin(`select proretset as banyak from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [nama]);
        if (f?.banyak) { // fungsi yang mengembalikan tabel
          return json(200, (await u.sebagai(pelaku, `select row_to_json(x) as b from (select * from public.${nama}(${kunci.map((k, i) => `${k} => $${i + 1}`)})) x`, Object.values(isi))).map((r) => r.b));
        }
        const [{ r }] = await u.sebagai(pelaku, `select public.${nama}(${kunci.map((k, i) => `${k} => $${i + 1}`)}) as r`, Object.values(isi));
        return r === null || r === '' ? new Response(null, { status: 204 }) : json(200, r);
      } catch (e) { return galatDb(e); }
    }
    if (jalur.startsWith('/rest/v1/')) {
      // Hanya bentuk permintaan yang dipakai situs; yang lain ditolak agar tidak lolos diam-diam
      const tabel = jalur.split('/').pop();
      const p = [], syarat = ['true'];
      let sisip = '';
      const kolom = (q.get('select') ?? '').replace(/,(\w+):(\w+)!(\w+)\(([\w,]+)\)/g, (_, alias, induk, kunci, k) => {
        sisip += `, (select json_build_object(${k.split(',').map((x) => `'${x}', a.${x}`)}) from ${induk} a where a.id = t.${kunci}) as ${alias}`;
        return '';
      }).replace(/,?(\w+)\(([\w,]+)\)/g, (_, anak, isiAnak) => {
        sisip += `, (select coalesce(json_agg(json_build_object(${isiAnak.split(',').map((k) => `'${k}', a.${k}`)})), '[]') from ${anak} a where a.${tabel.slice(0, -1)}_id = t.id) as ${anak}`;
        return '';
      });
      for (const [k, v] of q) {
        if (['select', 'order', 'limit', 'offset', 'columns'].includes(k)) continue;
        const cari = k === 'or' && /^\(full_name\.ilike\."(.*)",username\.ilike\."\1"\)$/.exec(v);
        if (cari) { p.push(cari[1]); syarat.push(`(t.full_name ilike $${p.length} or t.username ilike $${p.length})`); }
        else if (k === 'or' && /^\(original_tutor_id\.eq\.([\w-]+),assigned_tutor_id\.eq\.\1\)$/.test(v)) { p.push(v.slice(22, 58)); syarat.push(`$${p.length} in (t.original_tutor_id, t.assigned_tutor_id)`); }
        else if (v.startsWith('lte.')) { p.push(v.slice(4)); syarat.push(`t.${k} <= $${p.length}`); }
        else if (v.startsWith('gte.')) { p.push(v.slice(4)); syarat.push(`t.${k} >= $${p.length}`); }
        else if (v.startsWith('lt.')) { p.push(v.slice(3)); syarat.push(`t.${k} < $${p.length}`); }
        else if (v.startsWith('in.(')) { p.push(v.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, ''))); syarat.push(`t.${k}::text = any ($${p.length})`); }
        else if (v.startsWith('eq.')) { p.push(v.slice(3)); syarat.push(`t.${k} = $${p.length}`); }
        else return json(400, { code: 'PGRST100', message: `filter tidak dikenal: ${k}` });
      }
      const kunci = Object.keys(isi);
      const pilih = kolom.split(',').map((k) => `t.${k}`) + sisip;
      const urut = (q.get('order') ?? '').split(',').filter(Boolean).map((k) => `t.${k.replace('.asc', '').replace('.desc', ' desc')}`);
      const sql = {
        GET: () => `select ${pilih} from ${tabel} t where ${syarat.join(' and ')} ${urut.length ? `order by ${urut}` : ''}`,
        POST: () => `insert into ${tabel} as t (${kunci}) values (${kunci.map((k) => `$${p.push(isi[k])}`)}) returning ${pilih}`,
        PATCH: () => `update ${tabel} t set ${kunci.map((k) => `${k} = $${p.push(isi[k])}`)} where ${syarat.join(' and ')} returning ${pilih}`,
        DELETE: () => `delete from ${tabel} t where ${syarat.join(' and ')} returning ${pilih}`,
      }[metode === 'HEAD' ? 'GET' : metode]();
      try {
        const semua = (await u.sebagai(pelaku, sql.startsWith('select') ? `select row_to_json(x) as b from (${sql}) x` : sql, p)).map((r) => r.b ?? r);
        // Kolom waktu dari RETURNING harus tetap teks lengkap sampai mikrodetik, seperti Data API asli
        if (metode === 'PATCH' && kolom === 'updated_at' && semua.length) semua[0] = (await u.admin(`select row_to_json(x) as b from (select updated_at from ${tabel}) x`))[0].b;
        if (metode === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': `*/${semua.length}` } });
        const awal = Number(q.get('offset') ?? 0);
        const rows = semua.slice(awal, awal + Number(q.get('limit') ?? 1000));
        return json(metode === 'POST' ? 201 : 200, rows, { 'content-range': `${rows.length ? `${awal}-${awal + rows.length - 1}` : '*'}/${semua.length}` });
      } catch (e) { return galatDb(e); }
    }
    return json(404, { message: `tidak ditiru: ${jalur}` });
  }

  const layanan = buatLayanan({ url: URL_API, secret: RAHASIA, publishable: PUBLIK, fetch: layani });
  const fungsi = Object.fromEntries([
    ['create-user', buatPengguna(DOMAIN)], ['reset-password', resetPassword],
    ['set-user-active', aturAktif], ['delete-user', hapusPengguna], ['set-username', gantiUsername(DOMAIN)], ['change-password', gantiPassword, true],
  ].map(([nama, aksi, semuaPeran]) => [nama, buatHandler({ nama, aksi, layanan, asal, semuaPeran })]));

  /** Admin pertama, seperti tech spec 5.6. */
  /** Akun yang sudah siap dipakai: password sudah diganti dan privasi sudah disetujui. */
  let nomor = 0;
  const buatAkun = async (username, nama, peran = 'tutor', password = 'tutorkuat1') => {
    const r = await (await layani(`${URL_API}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: RAHASIA }, body: JSON.stringify({ email: `${username}@${DOMAIN}`, password }) })).json();
    await u.admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password, privacy_ack_at)
      values ($1,$2,$3,$4,$5,false,now())`, [r.id, nama, username, `62811000000${nomor += 1}`, peran]);
    return r.id;
  };
  const adminPertama = (password = 'adminkuat1') => buatAkun('admin', 'Staf Utama', 'staff_akademik', password);
  return Object.assign(keadaan, { layani, fungsi, layanan, adminPertama, buatAkun });
}
