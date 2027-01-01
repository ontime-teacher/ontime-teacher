// Logo aplikasi: siapa yang boleh membaca dan mengubah, serta isi yang diterima.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan } from './siapkan.js';

const S = '00000000-0000-4000-8000-000000000001', A = '00000000-0000-4000-8000-000000000011';
const { admin, sebagai } = await siapkan();
for (const [n, nama, peran] of [[S, 'Staf', 'staff_akademik'], [A, 'Tutor', 'tutor']]) {
  await admin('insert into auth.users (id) values ($1)', [n]);
  await admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password) values ($1,$2,$2,'628110000001',$3,false)`, [n, nama, peran]);
}
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const atur = (siapa, logo) => sebagai(siapa, 'select set_logo($1)', [logo]);
const logo = async (siapa) => (await sebagai(siapa, 'select logo from branding'))[0].logo;

test('logo: terbaca tanpa login, hanya staf yang mengubah, hanya gambar yang diterima', async () => {
  assert.equal(await logo(null), null);
  for (const siapa of [null, A]) await assert.rejects(atur(siapa, PNG), { code: '42501' });
  for (const siapa of [null, A, S]) await assert.rejects(sebagai(siapa, 'update branding set logo = null'), { code: '42501' });
  for (const buruk of ['', 'https://contoh.test/a.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', `${PNG}"><b>`, `data:image/png;base64,${'A'.repeat(400_000)}`]) {
    await assert.rejects(atur(S, buruk), { code: '23514' }, buruk.slice(0, 40));
  }
  await atur(S, PNG);
  for (const siapa of [null, A, S]) assert.equal(await logo(siapa), PNG);
  await atur(S, null);
  assert.equal(await logo(null), null);
  assert.deepEqual(await admin(`select actor_id, old_value, new_value from audit_logs where entity = 'branding' order by id`), [
    { actor_id: S, old_value: { logo: 'Ikon jam' }, new_value: { logo: 'Logo baru' } },
    { actor_id: S, old_value: { logo: 'Logo sebelumnya' }, new_value: { logo: 'Ikon jam' } },
  ]);
});

test('logo tetap bisa disimpan setelah memulihkan cadangan lama yang belum punya tabel ini', async () => {
  await admin('delete from branding');
  await atur(S, PNG);
  assert.equal(await logo(null), PNG);
});
