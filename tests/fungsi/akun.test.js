// Kode Edge Function asli + supabase-js asli + aturan database asli; Auth ditiru.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAIN, PUBLIK, URL_API, tiruanSupabase } from '../tiruan-supabase.js';
import * as fungsiValidasi from '../../supabase/functions/_shared/validasi.ts';
import * as nomorSitus from '../../site/js/lib/nomor.js';
import * as usernameSitus from '../../site/js/lib/username.js';

const ASAL = 'http://localhost:5500';
const s = await tiruanSupabase({ asal: [ASAL] });
const idAdmin = await s.adminPertama();
const log = [];
console.error = (...a) => log.push(a.join(' '));

const masuk = async (username, password) => {
  const r = await s.layani(`${URL_API}/auth/v1/token`, { method: 'POST', headers: { apikey: PUBLIK }, body: JSON.stringify({ email: fungsiValidasi.alamatInternal(username, DOMAIN), password }) });
  return (await r.json()).access_token ?? null;
};
const panggil = async (nama, isi, jwt, kepala = {}) => {
  const r = await s.fungsi[nama](new Request(`${URL_API}/functions/v1/${nama}`, {
    method: 'POST', headers: { origin: ASAL, ...(jwt ? { authorization: `Bearer ${jwt}` } : {}), ...kepala }, body: typeof isi === 'string' ? isi : JSON.stringify(isi),
  }));
  const j = await r.json();
  return { status: r.status, kode: j.error?.code ?? null, kepala: r.headers, ...j };
};
const profil = async (id) => (await s.u.admin('select * from profiles where id = $1', [id]))[0];
const staf = await masuk('admin', 'adminkuat1');
const baru = (o = {}) => ({ fullName: 'Tutor Satu', username: 'Mr.  Satu', waNumber: '0812-0000-0001', role: 'tutor', ...o });
let tutor;

test('buat akun: nomor diseragamkan, password acak, tidak disimpan di cache', async () => {
  const r = await panggil('create-user', baru(), staf);
  assert.equal(r.status, 200);
  assert.equal(r.kepala.get('cache-control'), 'no-store');
  assert.match(r.data.temporaryPassword, /^[A-HJ-NP-Za-km-z2-9]{12}$/);
  tutor = { ...r.data };
  const p = await profil(r.data.userId);
  assert.deepEqual([p.username, p.wa_number, p.role, p.must_change_password, p.created_by], ['Mr. Satu', '6281200000001', 'tutor', true, idAdmin]);
});

test('TC-005: username ganda ditolak dan validasi per kolom', async () => {
  const jumlah = s.auth.size;
  assert.equal((await panggil('create-user', baru({ username: ' MR. satu ' }), staf)).kode, 'USERNAME_TAKEN');
  const r = await panggil('create-user', { fullName: 'A', username: 'a_b', waNumber: '123', role: 'bos' }, staf);
  assert.equal(r.kode, 'VALIDATION');
  assert.deepEqual(Object.keys(r.error.fieldErrors), ['fullName', 'username', 'waNumber', 'role']);
  assert.equal(s.auth.size, jumlah);
});

test('profil gagal dibuat: akun Auth dihapus lagi', async () => {
  const jumlah = s.auth.size;
  s.gagal = (m, j) => (j.endsWith('service_create_profile') ? { status: 500, isi: { code: 'XX000', message: 'rahasia internal' } } : null);
  const r = await panggil('create-user', baru({ username: 'gagal' }), staf);
  s.gagal = null;
  assert.deepEqual([r.status, r.kode, s.auth.size], [500, 'UNKNOWN', jumlah]);
  assert.doesNotMatch(JSON.stringify(r.error), /rahasia/);
});

test('TC-006: tutor, akun yang belum ganti password, API key saja, dan tanpa login ditolak', async () => {
  const jwt = await masuk('mr. satu', tutor.temporaryPassword);
  for (const f of ['create-user', 'reset-password', 'set-user-active']) {
    assert.equal((await panggil(f, baru(), jwt)).kode, 'FORBIDDEN', f);
    assert.equal((await panggil(f, baru())).kode, 'SESSION_EXPIRED', f);
    assert.equal((await panggil(f, baru(), PUBLIK, { apikey: PUBLIK })).kode, 'SESSION_EXPIRED', f);
  }
});

test('TC-003/004: ganti password', async () => {
  const jwt = await masuk('mr. satu', tutor.temporaryPassword);
  const lain = await masuk('mr. satu', tutor.temporaryPassword);
  const ganti = (currentPassword, newPassword) => panggil('change-password', { currentPassword, newPassword }, jwt);
  assert.equal((await ganti('salah1234', 'rahasiabaru')).kode, 'WRONG_PASSWORD');
  for (const p of ['pendek', 'MR.  SATU', tutor.temporaryPassword, 'é'.repeat(40)]) assert.equal((await ganti(tutor.temporaryPassword, p)).kode, 'VALIDATION', p);
  assert.equal((await profil(tutor.userId)).must_change_password, true);
  assert.equal((await ganti(tutor.temporaryPassword, 'rahasiabaru')).status, 200);
  assert.equal((await profil(tutor.userId)).must_change_password, false);
  assert.equal(await masuk('mr. satu', tutor.temporaryPassword), null);
  assert.equal((await panggil('change-password', {}, lain)).kode, 'SESSION_EXPIRED');
  assert.equal((await panggil('create-user', baru(), jwt)).kode, 'FORBIDDEN'); // tutor aktif tetap bukan staf
});

test('TC-007: reset password menutup akses walau langkah Auth gagal', async () => {
  assert.equal((await panggil('reset-password', { userId: idAdmin }, staf)).kode, 'USE_CHANGE_PASSWORD');
  assert.equal((await panggil('reset-password', { userId: 'x' }, staf)).kode, 'VALIDATION');
  s.gagal = (m, j) => (m === 'PUT' && j.startsWith('/auth/v1/admin') ? { status: 500, isi: {} } : null);
  assert.equal((await panggil('reset-password', { userId: tutor.userId }, staf)).status, 500);
  s.gagal = null;
  assert.equal((await profil(tutor.userId)).must_change_password, true);
  const r = await panggil('reset-password', { userId: tutor.userId }, staf);
  assert.ok(await masuk('mr. satu', r.data.temporaryPassword));
});

test('TC-008: nonaktifkan, aktifkan, dan staf terakhir', async () => {
  const atur = (userId, active) => panggil('set-user-active', { userId, active }, staf);
  assert.equal((await atur(idAdmin, false)).kode, 'LAST_STAFF');
  assert.equal((await atur(tutor.userId, 'false')).kode, 'VALIDATION');
  assert.deepEqual((await atur(tutor.userId, false)).data, { active: false });
  assert.equal([...s.auth.values()].find((a) => a.id === tutor.userId).blokir, true);
  assert.equal((await atur(tutor.userId, true)).status, 200);
  s.gagal = (m, j) => (j.endsWith('service_set_user_active') ? { status: 400, isi: { code: 'P0001', message: 'HAS_FUTURE_SESSIONS', details: '{"count": 3}' } } : null);
  assert.deepEqual((await atur(tutor.userId, false)).error.detail, { count: 3 });
  s.gagal = null;
});

test('CORS, metode, isi rusak, dan gangguan Auth', async () => {
  const pra = (origin) => s.fungsi['create-user'](new Request(URL_API, { method: 'OPTIONS', headers: { origin } }));
  assert.equal((await pra(ASAL)).headers.get('access-control-allow-origin'), ASAL);
  assert.equal((await pra('https://jahat.example')).headers.get('access-control-allow-origin'), null);
  assert.equal((await panggil('create-user', 'bukan json', staf)).kode, 'VALIDATION');
  s.gagal = (m, j) => (j === '/auth/v1/user' ? { status: 429, isi: { code: 'over_request_rate_limit' } } : null);
  assert.equal((await panggil('create-user', baru(), staf)).kode, 'RATE_LIMITED');
  s.gagal = null;
});

test('log tidak memuat password, nomor, atau pesan internal', () => {
  assert.ok(log.length > 0);
  assert.doesNotMatch(log.join('\n'), /628|rahasia|invalid\b.*@/);
});

test('aturan username dan nomor di situs sama dengan di Edge Function', () => {
  for (const x of ['Mr. Budi', ' a  b ', 'a_b', '.a', 'ab', 'a..b', 'A.B c']) {
    assert.equal(usernameSitus.usernameSah(x), fungsiValidasi.usernameSah(x), x);
    assert.equal(usernameSitus.alamatInternal(x, 'd'), fungsiValidasi.alamatInternal(x, 'd'), x);
  }
  for (const [x, sah] of [['0812 3456-7890', true], ['+62 812 3456 7890', true], ['6281234567890', true], ['812345678', false], ['0812', false]]) {
    assert.equal(nomorSitus.normalkanNomor(x), fungsiValidasi.normalkanNomor(x));
    assert.equal(nomorSitus.nomorSah(nomorSitus.normalkanNomor(x)), sah, x);
    assert.equal(fungsiValidasi.nomorSah(fungsiValidasi.normalkanNomor(x)), sah, x);
  }
});
