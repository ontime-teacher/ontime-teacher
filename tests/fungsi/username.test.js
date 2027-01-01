// set-username: kode Edge Function asli + aturan database asli.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAIN, PUBLIK, URL_API, tiruanSupabase } from '../tiruan-supabase.js';

const ASAL = 'http://localhost:5500';
const s = await tiruanSupabase({ asal: [ASAL] });
const idAdmin = await s.adminPertama();
const tutor = await s.buatAkun('tutorsatu', 'Tutor Satu');
console.error = () => {};
const masuk = async (u, p) => (await (await s.layani(`${URL_API}/auth/v1/token`, { method: 'POST', headers: { apikey: PUBLIK }, body: JSON.stringify({ email: `${u}@${DOMAIN}`, password: p }) })).json()).access_token ?? null;
const ganti = async (userId, username, jwt) => {
  const r = await s.fungsi['set-username'](new Request(`${URL_API}/functions/v1/set-username`, { method: 'POST', headers: { origin: ASAL, authorization: `Bearer ${jwt}` }, body: JSON.stringify({ userId, username }) }));
  return [r.status, (await r.json()).error?.code ?? null];
};
const staf = await masuk('admin', 'adminkuat1');

const nama = async (id) => (await s.u.admin('select username from profiles where id = $1', [id]))[0].username;

test('username berubah di profil dan login, password tetap, dan tercatat di Log', async () => {
  assert.deepEqual(await ganti(tutor, '  Ms   Ismi ', staf), [200, null]);
  assert.equal(await nama(tutor), 'Ms Ismi');
  assert.ok(await masuk('ms_ismi', 'tutorkuat1'));
  assert.equal(await masuk('tutorsatu', 'tutorkuat1'), null);
  const [log] = await s.u.admin(`select actor_id, old_value, new_value from audit_logs where entity = 'profiles' and action = 'update' order by id desc limit 1`);
  assert.deepEqual(log, { actor_id: idAdmin, old_value: { username: 'tutorsatu' }, new_value: { username: 'Ms Ismi' } });
  assert.deepEqual(await ganti(tutor, 'MS ISMI', staf), [200, null]); // hanya huruf besar-kecil
});

test('ditolak: bukan staf, username terpakai, format salah, akun tidak ada', async () => {
  const jwt = await masuk('ms_ismi', 'tutorkuat1');
  assert.deepEqual(await ganti(tutor, 'lain', jwt), [403, 'FORBIDDEN']);
  assert.deepEqual(await ganti(tutor, 'ADMIN', staf), [409, 'USERNAME_TAKEN']);
  for (const x of ['ab', 'a_b_c', 'x@y.z', '', null]) assert.deepEqual(await ganti(tutor, x, staf), [400, 'VALIDATION']);
  assert.deepEqual(await ganti(crypto.randomUUID(), 'lain', staf), [400, 'NOT_FOUND']);
  await assert.rejects(s.u.sebagai(idAdmin, 'select service_set_username($1,$2,$3)', [idAdmin, tutor, 'lain']), { code: '42501' });
  assert.equal(await nama(tutor), 'MS ISMI');
});

test('Auth gagal di tengah: username lama dikembalikan dan login lama tetap jalan', async () => {
  s.gagal = (m, j) => (m === 'PUT' && j.includes('/admin/users/') ? { status: 500, isi: { code: 'x', msg: 'x' } } : null);
  assert.deepEqual(await ganti(tutor, 'baru', staf), [500, 'UNKNOWN']);
  s.gagal = null;
  assert.equal(await nama(tutor), 'MS ISMI');
  assert.ok(await masuk('ms_ismi', 'tutorkuat1'));
});

test('akun sendiri dan akun nonaktif bisa diganti tanpa memutus login atau membuka blokir', async () => {
  assert.deepEqual(await ganti(idAdmin, 'kepala', staf), [200, null]);
  assert.deepEqual(await ganti(idAdmin, 'admin', staf), [200, null]);
  await s.u.admin('update profiles set is_active = false where id = $1', [tutor]);
  s.auth.get(`ms_ismi@${DOMAIN}`).blokir = true;
  assert.deepEqual(await ganti(tutor, 'Ismi', staf), [200, null]);
  assert.equal(s.auth.get(`ismi@${DOMAIN}`).blokir, true);
});
