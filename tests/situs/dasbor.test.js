// PG-007 di Chrome dengan database dari migrasi (TC-038).
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkanPeramban } from './peramban.js';

const T = '2027-01-12', BESOK = '2027-01-13';
const wita = (jam, t = T) => new Date(`${t}T${jam}:00+08:00`);
const id = {};
const k = siapkanPeramban(5592, async (x) => {
  const db = x.s.u.admin;
  await x.s.u.jam(wita('00:00', '2027-01-11').toISOString());
  for (const [u, n] of [['tutorsatu', 'Tutor Satu'], ['tutordua', 'Tutor Dua'], ['tutortiga', 'Tutor Tiga']]) id[u] = await x.s.buatAkun(u, n);
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-31') returning id`);
  for (const [jam, ruang, tutor, mapel] of [['I', 'Ruang 1', 'tutorsatu', 'Grammar'], ['I', 'Ruang 3', 'tutordua', 'Speaking'], ['II', 'Ruang 1', 'tutortiga', 'Writing'], ['IV', 'Ruang 3', 'tutordua', 'Listening']]) {
    await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
      select $1, l.id, r.id, $2, $3 from lesson_slots l, rooms r where l.name = $4 and r.name = $5`, [p, id[tutor], mapel, jam, ruang]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select activate_period($1)', [p]);
  await x.s.u.sebagai(x.idAdmin, `select cancel_sessions('Rapat', array(select id from class_sessions where subject = 'Listening' and session_date = $1))`, [T]);
  // Tutor Tiga sakit hari ini dan besok
  await db(`insert into requests (id, tutor_id, type, date_from, date_to, status, reason) values (gen_random_uuid(),$1,'sakit',$2,$3,'tercatat','x')`, [id.tutortiga, T, BESOK]);
  await db('select private.apply_absence(id) from requests');
});
const db = (sql, p) => k.s.u.admin(sql, p);

async function buka(jam, lebar = 1280) {
  await k.s.u.jam(wita(jam).toISOString());
  k.s.kini = +wita(jam);
  const b = await k.buka(lebar);
  await b.page.clock.install({ time: wita(jam) });
  await b.masuk('admin', 'adminkuat1');
  await b.page.waitForURL('**/dasbor.html');
  await b.page.locator('#isi').waitFor();
  return b;
}
const angka = (page) => page.locator('.angka').evaluateAll((d) => Object.fromEntries(d.map((x) => [x.querySelector('dt').textContent, Number(x.querySelector('dd').textContent)])));
const baris = (page, m) => page.locator('#baris tr', { hasText: m });
const sembunyi = (page, ya) => page.evaluate((x) => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: x });
  document.dispatchEvent(new Event('visibilitychange'));
}, ya);

test('angka, perlu pengganti hari ini dan besok, lalu status berubah sendiri dalam 60 detik', async () => {
  const { ctx, page, konsol, foto } = await buka('08:06');
  assert.deepEqual(await angka(page), { 'Belum Absen': 2, 'Tepat Waktu': 0, Terlambat: 0, 'Tidak Hadir': 0, 'Sakit atau Izin': 1, Dibatalkan: 1 });
  await page.getByText('2 kelas sudah mulai, tetapi tutornya belum absen.').waitFor();
  await baris(page, 'Grammar').getByText('Kelas sudah mulai 6 menit').waitFor();
  const perlu = await page.locator('#perlu-daftar li').allTextContents();
  assert.equal(perlu.length, 2);
  assert.match(perlu[0], /^Hari ini, 09\.45-11\.15Writing.*Tutor Tiga \(Sakit\)/);
  assert.match(perlu[1], /^Rabu, 13 Januari 2027/);
  assert.equal(await page.locator('#perlu-daftar a').nth(1).getAttribute('href'), `./sesi.html?tanggal=${BESOK}`);
  await foto('dasbor');

  // Tutor absen dari HP-nya, di luar area. Dasbor tidak disentuh sama sekali.
  const [{ code }] = await db(`select q.code from room_qr_codes q join rooms r on r.id = q.room_id where r.name = 'Ruang 1'`);
  await k.s.u.sebagai(id.tutorsatu, 'select check_in(gen_random_uuid(), $1, -5.2, 119.5)', [code]);
  await baris(page, 'Speaking').getByRole('link', { name: 'Ganti tutor' }).focus();
  await page.clock.runFor(31_000);
  await baris(page, 'Grammar').getByText('Absen 08.06, terlambat 6 menit').waitFor();
  await baris(page, 'Grammar').getByText('Perlu Dicek').waitFor();
  assert.equal((await angka(page)).Terlambat, 1);
  await page.getByText('Menunggu keputusan Anda, semua tanggal: 1 absen.').waitFor();
  assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? ''), /Ganti tutor: Speaking/);

  // Tab tidak terlihat: berhenti memuat. Terlihat lagi: langsung memuat.
  let minta = 0;
  page.on('request', (r) => { if (r.url().includes('session_details')) minta += 1; });
  await sembunyi(page, true);
  await page.clock.runFor(120_000);
  assert.equal(minta, 0);
  await sembunyi(page, false);
  await page.waitForFunction(() => /08\.0[89]/.test(document.getElementById('terakhir').textContent));
  assert.ok(minta > 0);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('saringan gedung diingat, koneksi putus tetap menampilkan data lama, HP 360 px', async () => {
  const { ctx, page, konsol, foto } = await buka('08:20', 360);
  await page.selectOption('#gedung', { label: 'Gedung Contoh B' });
  assert.equal(await page.locator('#baris tr').count(), 2);
  assert.equal((await angka(page))['Belum Absen'], 1);
  assert.equal(await page.isVisible('#perlu'), false);
  assert.match(page.url(), /\?gedung=/);
  await page.reload();
  await page.locator('#isi').waitFor();
  assert.equal(await page.locator('#baris tr').count(), 2);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await foto('dasbor-hp');
  k.putus = '/rest/v1/';
  await page.click('#segarkan');
  for (let i = 0; i < 12 && !(await page.isVisible('#gagal')); i += 1) await page.clock.runFor(2000); // supabase-js mencoba ulang dulu
  await page.getByText(/Tidak bisa terhubung.*data pukul 08\.2/).waitFor();
  assert.equal(await page.locator('#baris tr').count(), 2);
  k.putus = null;
  await page.click('#ulang');
  await page.locator('#gagal').waitFor({ state: 'hidden' });
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('hari tanpa sesi', async () => {
  await k.s.u.jam(wita('09:00', '2027-01-15').toISOString());
  k.s.kini = +wita('09:00', '2027-01-15');
  const { ctx, page, masuk } = await k.buka();
  await page.clock.install({ time: wita('09:00', '2027-01-15') });
  await masuk('admin', 'adminkuat1');
  await page.getByText('Tidak ada sesi hari ini', { exact: true }).waitFor();
  assert.equal(await page.isVisible('#perlu'), false);
  await ctx.close();
});
