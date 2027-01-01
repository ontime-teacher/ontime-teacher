// PG-003 di Chrome dengan database dari migrasi (TC-019).
import test from 'node:test';
import assert from 'node:assert/strict';
import { absenTerbuka, sesiTerdekat } from '../../site/js/lib/sesi-tutor.js';
import { siapkanPeramban } from './peramban.js';

// Jam tetap: Selasa 12 Januari 2027. Database dan browser memakai jam yang sama.
const T = '2027-01-12';
const wita = (jam, tanggal = T) => new Date(`${tanggal}T${jam}:00+08:00`);
const id = {};
const k = siapkanPeramban(5594, async (x) => {
  const db = x.s.u.admin;
  await x.s.u.jam(wita('07:00', '2027-01-11').toISOString());
  for (const [u, n] of [['tutorsatu', 'Tutor Satu'], ['tutordua', 'Tutor Dua'], ['tutortiga', 'Tutor Tiga']]) id[u] = await x.s.buatAkun(u, n);
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-31') returning id`);
  for (const [jam, tutor, mapel] of [['I', 'tutorsatu', 'Grammar'], ['II', 'tutorsatu', 'Writing'], ['IV', 'tutorsatu', 'Speaking'], ['V', 'tutordua', 'Listening']]) {
    await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
      select $1, l.id, r.id, $2, $3 from lesson_slots l, rooms r where l.name = $4 and r.name = 'Ruang 1'`, [p, id[tutor], mapel, jam]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select activate_period($1)', [p]);
});
const db = (sql, p) => k.s.u.admin(sql, p);
const sesi = async (mapel, tanggal = T) => (await db('select id from class_sessions where subject = $1 and session_date = $2', [mapel, tanggal]))[0].id;

async function buka(jam, user = 'tutorsatu', lebar = 360) {
  await k.s.u.jam(wita(jam).toISOString());
  k.s.kini = +wita(jam);
  const b = await k.buka(lebar);
  await b.page.clock.install({ time: wita(jam) });
  await b.masuk(user, 'tutorkuat1');
  await b.page.waitForURL('**/beranda.html');
  await b.page.locator('#isi').waitFor();
  return b;
}

test('sesi terdekat melewati yang batal, digantikan, sudah absen, sakit, dan selesai', () => {
  const s = (x, isi = {}) => ({ x, is_cancelled: false, is_replaced: false, status: 'belum_absen', opens_at: wita('07:45'), starts_at: wita('08:00'), ends_at: wita('09:30'), ...isi });
  const daftar = [s(1, { is_cancelled: true }), s(2, { is_replaced: true }), s(3, { status: 'terlambat' }), s(4, { status: 'sakit' }), s(5, { ends_at: wita('08:30') }), s(6)];
  assert.equal(sesiTerdekat(daftar, +wita('08:30')).x, 6);
  assert.equal(sesiTerdekat(daftar, +wita('09:30')), null);
  assert.deepEqual(['07:44', '07:45', '09:29', '09:30'].map((j) => absenTerbuka(s(0), +wita(j))), [false, true, true, false]);
});

test('tiga sesi urut, yang terdekat menonjol, dan tombol terbuka tepat waktu', async () => {
  const { ctx, page, konsol, foto } = await buka('07:40');
  assert.deepEqual(await page.locator('#hari-ini strong').allTextContents(), ['08.00-09.30 Grammar', '09.45-11.15 Writing', '13.00-14.30 Speaking']);
  assert.match(await page.locator('.sesi-terdekat').textContent(), /Grammar/);
  assert.equal(await page.textContent('#terdekat-judul'), 'Kelas berikutnya');
  assert.equal(await page.textContent('#absen'), 'Dibuka pukul 07.45');
  assert.equal(await page.isDisabled('#absen'), true);
  assert.equal(await page.getByText('Listening').count(), 0); // sesi tutor lain
  const kotak = await page.locator('#absen').boundingBox();
  assert.ok(kotak.y + kotak.height < 800 - 56, 'tombol absen terlihat tanpa menggulir');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await foto('beranda-hp');
  await page.clock.runFor(5 * 60_000 + 16_000);
  assert.equal(await page.textContent('#absen'), 'Absen Sekarang');
  await page.clock.runFor(16 * 60_000);
  assert.equal(await page.textContent('#terdekat-judul'), 'Kelas sedang berlangsung');
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('digantikan, dibatalkan, sudah absen, dan sebagai pengganti', async () => {
  await k.s.u.jam(wita('07:00').toISOString());
  await k.s.u.sebagai(k.idAdmin, 'select set_substitute($1,$2)', [await sesi('Writing'), id.tutordua]);
  await k.s.u.sebagai(k.idAdmin, 'select cancel_sessions($1,$2)', ['Libur', [await sesi('Speaking')]]);
  await db(`insert into attendance (session_id, tutor_id, status, checked_in_at, late_minutes) values ($1,$2,'terlambat',$3,4)`, [await sesi('Grammar'), id.tutorsatu, wita('08:04').toISOString()]);
  const satu = await buka('08:10', 'tutorsatu', 1280);
  const teks = await satu.page.locator('#hari-ini li').allTextContents();
  assert.match(teks[0], /Absen 08\.04, terlambat 4 menit.*Terlambat/);
  assert.match(teks[1], /Digantikan$/);
  assert.match(teks[2], /Dibatalkan$/);
  assert.equal(await satu.page.textContent('#terdekat-hari'), 'Rabu, 13 Januari 2027');
  assert.equal(await satu.page.textContent('#absen'), 'Dibuka Rabu pukul 07.45');
  await satu.foto('beranda-pc');
  assert.deepEqual(satu.konsol, []);
  await satu.ctx.close();

  const dua = await buka('08:10', 'tutordua');
  assert.deepEqual(await dua.page.locator('#hari-ini strong').allTextContents(), ['09.45-11.15 Writing', '14.45-16.15 Listening']);
  assert.equal(await dua.page.isVisible('#terdekat-ganti'), true);
  await dua.ctx.close();
});

test('tanpa sesi, dan gagal memuat lalu Muat Ulang', async () => {
  const { ctx, page, konsol, foto } = await buka('08:10', 'tutortiga');
  await page.getByText('Tidak ada kelas hari ini').waitFor();
  await page.getByText('Belum ada kelas terjadwal').waitFor();
  assert.equal(await page.isVisible('#terdekat'), false);
  await foto('beranda-kosong');
  k.putus = 'list_my_sessions';
  await page.reload();
  await page.getByText('Tidak bisa terhubung').waitFor();
  assert.equal(await page.isVisible('#isi'), false);
  k.putus = null;
  await page.click('#ulang');
  await page.getByText('Tidak ada kelas hari ini').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});
