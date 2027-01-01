// delete-user: kode Edge Function asli + aturan database asli.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAIN, PUBLIK, URL_API, tiruanSupabase } from '../tiruan-supabase.js';

const ASAL = 'http://localhost:5500';
const s = await tiruanSupabase({ asal: [ASAL] });
const idAdmin = await s.adminPertama();
const tutor = await s.buatAkun('tutorsatu', 'Tutor Satu');
console.error = () => {};
const masuk = async (u, p) => (await (await s.layani(`${URL_API}/auth/v1/token`, { method: 'POST', headers: { apikey: PUBLIK }, body: JSON.stringify({ email: `${u}@${DOMAIN}`, password: p }) })).json()).access_token ?? null;
const hapus = async (userId, jwt) => {
  const r = await s.fungsi['delete-user'](new Request(`${URL_API}/functions/v1/delete-user`, { method: 'POST', headers: { origin: ASAL, authorization: `Bearer ${jwt}` }, body: JSON.stringify({ userId }) }));
  return [r.status, (await r.json()).error?.code ?? null];
};
const staf = await masuk('admin', 'adminkuat1');

test('hanya staf, bukan akun sendiri, dan bukan akun yang sudah dipakai', async () => {
  const jwt = await masuk('tutorsatu', 'tutorkuat1');
  assert.deepEqual(await hapus(idAdmin, jwt), [403, 'FORBIDDEN']);
  assert.deepEqual(await hapus(idAdmin, staf), [403, 'FORBIDDEN']);
  assert.deepEqual(await hapus('bukan-id', staf), [400, 'VALIDATION']);
  const r = await s.u.admin(`insert into requests (tutor_id, type, date_from, date_to, reason) values ($1,'izin','2027-01-11','2027-01-11','Alasan') returning id`, [tutor]);
  assert.deepEqual(await hapus(tutor, staf), [409, 'HAS_HISTORY']);
  assert.ok(s.auth.has(`tutorsatu@${DOMAIN}`));
  await s.u.admin('delete from requests where id = $1', [r[0].id]);
});

test('Auth gagal di tengah: akses tertutup dan Hapus bisa diulang sampai tuntas', async () => {
  s.gagal = (m, j) => (m === 'DELETE' && j.includes('/admin/users/') ? { status: 500, isi: { code: 'x', msg: 'x' } } : null);
  assert.deepEqual(await hapus(tutor, staf), [500, 'UNKNOWN']);
  s.gagal = null;
  assert.equal((await s.u.admin('select * from profiles where id = $1', [tutor])).length, 0);
  assert.deepEqual(await hapus(tutor, staf), [200, null]);
  assert.ok(!s.auth.has(`tutorsatu@${DOMAIN}`));
  assert.deepEqual(await hapus(tutor, staf), [200, null]); // sudah terhapus: tetap aman
});
