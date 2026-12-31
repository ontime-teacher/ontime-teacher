// PG-009 di Chrome dengan database dari migrasi (TC-013 sampai TC-016).
import test from 'node:test';
import assert from 'node:assert/strict';
import { periksaJadwal } from '../../site/js/lib/jadwal.js';
import { lamaHari, tambahHari } from '../../site/js/lib/tanggal.js';
import { siapkanPeramban } from './peramban.js';

const k = siapkanPeramban(5596, isiTutor);
const db = (sql, p) => k.s.u.admin(sql, p);
const lanjut = (page) => page.locator('#dialog-konfirmasi [value=lanjut]').click();
const kini = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10);
const mulai = tambahHari(kini, 1);
const id = {};

async function isiTutor() {
  for (const [i, nama] of ['Tutor Satu', 'Tutor Dua', 'Tutor Tiga'].entries()) {
    const [{ id: x }] = await db('insert into auth.users (id) values (gen_random_uuid()) returning id');
    await db(`insert into profiles (id, full_name, username, wa_number, must_change_password) values ($1,$2,$3,$4,false)`,
      [x, nama, nama.toLowerCase(), `62812000000${i}`]);
    id[nama] = x;
  }
}

const kolom = (page, nama, n) => page.getByLabel(`${nama}, baris ${n}`, { exact: true });
async function isiBaris(page, n, { jam, ruang, tutor, mapel }) {
  if (jam) await kolom(page, 'Jam', n).selectOption({ label: jam });
  if (ruang) await kolom(page, 'Ruangan', n).selectOption({ label: ruang });
  if (tutor) await kolom(page, 'Tutor', n).selectOption({ label: tutor });
  if (mapel) await kolom(page, 'Mata pelajaran', n).fill(mapel);
}
const simpan = async (page) => {
  await page.click('#simpan');
  await page.waitForFunction(() => document.getElementById('toast').textContent === 'Jadwal tersimpan');
  await page.waitForFunction(() => document.getElementById('simpan').disabled);
  await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
};
const I = '08.00-09.30 Intensive I', II = '09.30-11.00 Intensive II';

test('aturan bentrok: jam yang bersambung tidak bentrok, yang bertumpuk bentrok', () => {
  const slot = (x, a, b) => [x, { id: x, program: 'intensive', name: x, start_time: a, end_time: b, is_active: true }];
  const acuan = {
    slots: new Map([slot('a', '08:00:00', '09:30:00'), slot('b', '09:30:00', '11:00:00'), slot('c', '09:00:00', '10:00:00')]),
    rooms: new Map([['r1', { name: 'R1', is_active: true, adaTitik: true }], ['r2', { name: 'R2', is_active: true, adaTitik: false }]]),
    tutors: new Map([['t', { full_name: 'T', is_active: true }], ['x', { full_name: 'X', is_active: false }]]),
  };
  const b = (slot_id, room_id, tutor_id) => ({ slot_id, room_id, tutor_id, subject: 'Grammar' });
  assert.deepEqual(periksaJadwal([b('a', 'r1', 't'), b('b', 'r1', 't')], acuan), [{}, {}]);
  const [h1, h2] = periksaJadwal([b('a', 'r1', 't'), b('c', 'r1', 't')], acuan);
  for (const h of [h1, h2]) { assert.match(h.tutor_id, /Bentrok/); assert.match(h.room_id, /Bentrok/); }
  const [h3] = periksaJadwal([b('a', 'r2', 'x')], acuan);
  assert.match(h3.room_id, /Titik lokasi/);
  assert.match(h3.tutor_id, /nonaktif/);
  assert.equal(lamaHari('2027-01-11', tambahHari('2027-01-11', 29)), 30);
});

test('periode baru, bentrok, simpan, aktifkan, tukar tutor, lalu salin', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('jadwal');
  await page.getByText('Belum ada periode').waitFor();
  await page.click('#tambah');
  await page.fill('#nama-periode', 'P');
  await page.fill('#mulai', mulai);
  assert.equal(await page.inputValue('#selesai'), tambahHari(mulai, 29));
  await page.fill('#selesai', tambahHari(mulai, 93));
  await page.click('#form-periode [type=submit]');
  assert.match(await page.textContent('#salah-nama-periode'), /minimal 2/);
  assert.match(await page.textContent('#salah-selesai'), /93 hari/);
  await page.fill('#nama-periode', 'Periode Uji');
  await page.fill('#selesai', tambahHari(mulai, 29));
  await foto('periode-form');
  await page.click('#form-periode [type=submit]');
  await page.waitForURL('**/jadwal.html?periode=*');
  await page.getByText('Belum ada jadwal di periode ini').waitFor();
  const alamat = page.url();
  await page.click('#aktifkan');
  await page.getByText('Isi jadwal dulu sebelum mengaktifkan').waitFor();

  await page.click('#tambah-baris');
  await page.click('#simpan');
  await page.getByText('Pilih tutor.').waitFor();
  await isiBaris(page, 1, { jam: I, ruang: 'Ruang 1', tutor: 'Tutor Satu', mapel: 'Grammar' });
  await page.click('#tambah-baris');
  assert.equal(await kolom(page, 'Jam', 2).locator('option:checked').textContent(), I);
  await isiBaris(page, 2, { ruang: 'Ruang 1', tutor: 'Tutor Satu', mapel: 'Speaking' });
  await page.getByText('Bentrok: tutor ini juga mengajar di Ruang 1, Intensive I.').first().waitFor();
  assert.equal(await page.locator('.bermasalah').count(), 2);
  await page.click('#simpan');
  await page.getByText('Jadwal belum bisa disimpan').waitFor();
  assert.equal((await db('select count(*)::int n from schedules'))[0].n, 0);
  await foto('jadwal-bentrok');
  await isiBaris(page, 2, { ruang: 'Ruang 2', tutor: 'Tutor Dua' });
  await page.click('#tambah-baris');
  await isiBaris(page, 3, { jam: II, ruang: 'Ruang 1', tutor: 'Tutor Satu', mapel: 'Writing' });
  assert.equal(await page.locator('.bermasalah').count(), 0);
  await page.click('#aktifkan');
  await page.getByText('Simpan jadwal dulu').waitFor();
  await simpan(page);
  assert.equal((await db('select count(*)::int n from schedules'))[0].n, 3);

  await page.click('#aktifkan');
  await lanjut(page);
  await page.getByText(/Periode aktif, \d+ sesi dibuat/).waitFor();
  const [s] = await db(`select count(*)::int n, bool_and(extract(isodow from session_date) between 1 and 4) hari from class_sessions`);
  const hariAjar = Array.from({ length: 30 }, (_, i) => new Date(`${tambahHari(mulai, i)}T00:00Z`).getUTCDay()).filter((h) => h >= 1 && h <= 4).length;
  assert.deepEqual(s, { n: hariAjar * 3, hari: true });
  assert.ok((await page.textContent('#toast')).includes(` ${hariAjar * 3} sesi`));
  await page.getByText('Periode sudah aktif.').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Hapus: baris jadwal' }).count(), 0);
  await foto('jadwal-aktif');

  // Menukar tutor dua ruangan dalam satu kali simpan
  await isiBaris(page, 1, { tutor: 'Tutor Dua' });
  await page.getByText(/Bentrok: tutor ini/).first().waitFor();
  await isiBaris(page, 2, { tutor: 'Tutor Satu' });
  await simpan(page);
  const tukar = await db(`select distinct r.name ruang, p.full_name tutor from class_sessions s join rooms r on r.id = s.room_id
    join profiles p on p.id = s.assigned_tutor_id join lesson_slots l on l.id = s.slot_id where l.name = 'I' order by 1`);
  assert.deepEqual(tukar, [{ ruang: 'Ruang 1', tutor: 'Tutor Dua' }, { ruang: 'Ruang 2', tutor: 'Tutor Satu' }]);

  // Salin: tanggal bertumpuk ditolak, lalu berhasil sebagai Draf
  await page.getByText('Kembali ke daftar periode').click();
  await page.getByRole('button', { name: 'Salin: Periode Uji' }).click();
  assert.equal(await page.inputValue('#mulai'), tambahHari(mulai, 30));
  await page.fill('#nama-periode', 'Periode Dua');
  await page.fill('#mulai', tambahHari(mulai, 10));
  await page.click('#form-periode [type=submit]');
  await page.getByText('Tanggal periode bertumpuk').waitFor();
  await page.fill('#mulai', tambahHari(mulai, 30));
  await page.click('#form-periode [type=submit]');
  await page.getByRole('heading', { name: 'Periode Dua' }).waitFor();
  assert.notEqual(page.url(), alamat);
  assert.equal(await page.locator('#baris-jadwal tr').count(), 3);
  assert.equal(await page.textContent('#status'), 'Draf');
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('data berubah di belakang layar: server menolak dan barisnya ditandai', async () => {
  const [{ id: p }] = await db(`select id from periods where name = 'Periode Dua'`);
  const { ctx, page, konsol } = await k.bukaStaf(`jadwal`);
  await page.goto(`${k.SITUS}jadwal.html?periode=${p}`);
  await page.locator('#baris-jadwal tr').first().waitFor();
  await page.click('#tambah-baris');
  await isiBaris(page, 4, { jam: II, ruang: 'Ruang 2', tutor: 'Tutor Tiga', mapel: 'Listening' });
  await db('update profiles set is_active = false where id = $1', [id['Tutor Tiga']]);
  await page.click('#simpan');
  await page.getByText('Tutor ini nonaktif. Pilih tutor lain.').waitFor();
  assert.equal(await kolom(page, 'Mata pelajaran', 4).inputValue(), 'Listening'); // isian tidak hilang
  await isiBaris(page, 4, { tutor: 'Tutor Dua' });
  k.putus = '/rpc/save_schedules';
  await page.click('#simpan');
  await page.getByText('Tidak bisa terhubung').waitFor();
  k.putus = null;
  await simpan(page);
  await page.getByRole('button', { name: 'Hapus: baris jadwal' }).first().click();
  // Meninggalkan halaman dengan perubahan: browser bertanya dulu
  let ditanya = false;
  page.once('dialog', (d) => { ditanya = d.type() === 'beforeunload'; d.dismiss(); });
  await page.getByText('Kembali ke daftar periode').click();
  await page.waitForTimeout(200);
  assert.ok(ditanya);
  await page.click('#batalkan');
  await lanjut(page);
  await page.waitForFunction(() => document.querySelectorAll('#baris-jadwal tr').length === 4);
  await page.getByRole('button', { name: 'Hapus: baris jadwal' }).first().click();
  await simpan(page);
  assert.equal((await db('select count(*)::int n from schedules where period_id = $1', [p]))[0].n, 3);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('HP 360 px, periode selesai hanya bisa dilihat, ubah dan hapus Draf', async () => {
  const [{ id: aktif }] = await db(`select id from periods where name = 'Periode Uji'`);
  const { ctx, page, konsol, foto } = await k.bukaStaf('jadwal', 360);
  const muat = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.getByRole('button', { name: 'Ubah: Periode Dua' }).click();
  await page.fill('#nama-periode', 'Periode Baru');
  await page.click('#form-periode [type=submit]');
  await page.getByRole('button', { name: 'Hapus: Periode Baru' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Hapus: Periode Uji' }).count(), 0);
  assert.ok(await muat());
  await foto('periode-hp');
  await page.getByRole('link', { name: 'Buka jadwal: Periode Baru' }).click();
  await page.locator('#baris-jadwal tr').first().waitFor();
  assert.ok(await muat());
  await foto('jadwal-hp');
  await page.goto(`${k.SITUS}jadwal.html`);
  await page.getByRole('button', { name: 'Hapus: Periode Baru' }).click();
  await lanjut(page);
  await page.getByText('Periode Baru dihapus').waitFor();
  await page.getByRole('button', { name: 'Hapus: Periode Baru' }).waitFor({ state: 'detached' });
  assert.equal((await db('select count(*)::int n from periods'))[0].n, 1);

  await db(`update periods set status = 'selesai' where id = $1`, [aktif]);
  await page.goto(`${k.SITUS}jadwal.html?periode=${aktif}`);
  await page.getByText('hanya bisa dilihat').waitFor();
  assert.equal(await page.isVisible('#simpan'), false);
  assert.equal(await kolom(page, 'Tutor', 1).isDisabled(), true);
  await page.goto(`${k.SITUS}jadwal.html?periode=bukan-id`);
  await page.getByText('Periode ini tidak ditemukan').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});
