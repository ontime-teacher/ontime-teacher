import test from 'node:test';
import assert from 'node:assert/strict';
import { alamatInternal, usernameSah } from '../../site/js/lib/username.js';
import { periksaPassword } from '../../site/js/lib/password.js';
import { pilihKonfigurasi } from '../../site/js/config.js';
import { keError } from '../../site/js/errors.js';

test('username dipetakan ke alamat internal (tech spec 5.1)', () => {
  assert.equal(alamatInternal(' Mr.  Budi ', 'x.invalid'), 'mr._budi@x.invalid');
  for (const u of ['Mr Budi', 'mr. budi', 'a.b', 'abc']) assert.ok(usernameSah(u), u);
  for (const u of ['ab', '.abc', 'abc.', 'a_bc', 'a..b', 'x'.repeat(31), '']) assert.ok(!usernameSah(u), u);
});

test('syarat password (BR-002)', () => {
  const cek = (o) => Object.keys(periksaPassword({ lama: 'lama12345', baru: 'baru12345', ulang: 'baru12345', username: 'mr. contoh', ...o }));
  assert.deepEqual(cek({}), []);
  assert.deepEqual(cek({ lama: '' }), ['lama']);
  assert.deepEqual(cek({ baru: 'pendek' }), ['baru']);
  assert.deepEqual(cek({ baru: 'Mr.  Contoh', ulang: 'Mr.  Contoh' }), ['baru']);
  assert.deepEqual(cek({ baru: 'lama12345' }), ['baru']);
  assert.deepEqual(cek({ ulang: 'beda' }), ['ulang']);
});

test('alamat tidak dikenal tidak pernah memakai produksi', () => {
  const pilih = (hostname, pathname) => pilihKonfigurasi({ hostname, pathname })?.storageKey ?? null;
  assert.equal(pilih('localhost', '/'), 'ontime-teacher-staging-auth');
  assert.equal(pilih('x.github.io', '/ontime-teacher-staging/a.html'), 'ontime-teacher-staging-auth');
  assert.equal(pilih('x.github.io', '/ontime-teacher/a.html'), 'ontime-teacher-staging-auth'); // sampai PRODUKSI diisi
  assert.equal(pilih('x.github.io', '/lain/'), null);
  assert.equal(pilih('contoh.com', '/ontime-teacher/'), null);
});

test('error diterjemahkan ke pesan pengguna', (t) => {
  t.mock.method(console, 'warn', () => {});
  const kode = (e, s) => keError(e, s).code;
  assert.equal(kode({ code: '23505', message: 'profiles_username_key_uq' }), 'USERNAME_TAKEN');
  assert.equal(kode({ code: '42501' }), 'FORBIDDEN');
  assert.equal(kode({ code: 'P0001', message: 'ANEH' }), 'UNKNOWN');
  assert.equal(kode({ message: 'TypeError: Failed to fetch' }), 'NETWORK');
  assert.equal(kode(undefined), 'UNKNOWN');
  assert.equal(keError({ code: 'P0001', message: 'TOO_EARLY', details: '{"opens_at":"2027-01-03T23:45:00Z"}' }).message, 'Absen dibuka pukul 07.45.');
  assert.equal(keError({ code: 'P0001', message: 'WRONG_ROOM', details: '{"room_name":"A","building_name":"B"}' }).message, 'Ruangan salah. Kelas Anda di A, B.');
});
