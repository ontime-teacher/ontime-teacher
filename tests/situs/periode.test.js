// Kembalikan ke Draf dan Akhiri lebih awal di Chrome dengan database dari migrasi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkanPeramban } from './peramban.js';

const k = siapkanPeramban(5586, async (x) => {
  const db = x.s.u.admin;
  await x.s.u.jam('2027-01-08T10:00:00+08:00');
  const t = await x.s.buatAkun('tutorsatu', 'Tutor Satu');
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Periode Uji','2027-01-11','2027-01-21') returning id`);
  await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
    select $1, l.id, r.id, $2, 'Grammar' from lesson_slots l, rooms r where l.name = 'I' and r.name = 'Ruang 1'`, [p, t]);
  await x.s.u.sebagai(x.idAdmin, 'select activate_period($1)', [p]);
});
async function buka(waktu, lebar) {
  const kini = new Date(waktu);
  k.s.kini = +kini;
  await k.s.u.jam(kini.toISOString());
  const b = await k.buka(lebar);
  await b.page.clock.install({ time: kini });
  await b.masuk('admin', 'adminkuat1');
  await b.page.waitForURL('**/dasbor.html');
  await b.page.goto(`${k.SITUS}jadwal.html`);
  await b.page.locator('#baris-periode tr').first().waitFor();
  return b;
}
const tombol = (page, n) => page.getByRole('button', { name: `${n}: Periode Uji`, exact: true });
const toast = (page, teks) => page.locator('#toast', { hasText: teks }).waitFor();

test('belum berjalan: kembali ke Draf, lalu bisa diubah dan dihapus', async () => {
  const { ctx, page, konsol, foto } = await buka('2027-01-08T10:00:00+08:00', 1280);
  await tombol(page, 'Kembalikan ke Draf').waitFor();
  for (const n of ['Akhiri lebih awal', 'Hapus', 'Ubah']) assert.equal(await tombol(page, n).count(), 0, n);
  await tombol(page, 'Kembalikan ke Draf').click();
  await foto('periode-draf');
  await page.locator('#dialog-konfirmasi [value=batal]').click();
  assert.equal((await k.s.u.admin('select * from class_sessions')).length, 8);
  await tombol(page, 'Kembalikan ke Draf').click();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await toast(page, 'kembali menjadi Draf, 8 sesi dihapus');
  await tombol(page, 'Hapus').waitFor();
  await tombol(page, 'Ubah').waitFor();
  assert.equal(await tombol(page, 'Kembalikan ke Draf').count(), 0);
  await k.s.u.sebagai(k.idAdmin, 'select activate_period(id) from periods');
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('sudah berjalan: akhiri lebih awal dengan alasan, tampilan HP', async () => {
  const { ctx, page, konsol, foto } = await buka('2027-01-12T12:00:00+08:00', 360);
  await tombol(page, 'Akhiri lebih awal').waitFor();
  assert.equal(await tombol(page, 'Kembalikan ke Draf').count(), 0);
  await tombol(page, 'Akhiri lebih awal').click();
  await page.click('#form-akhiri [type=submit]');
  await page.getByText('Isi alasan minimal 3 karakter.').waitFor();
  await page.fill('#alasan-akhiri', 'Program berhenti');
  await foto('periode-akhiri');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click('#form-akhiri [type=submit]');
  await toast(page, 'diakhiri, 6 sesi dibatalkan');
  await page.locator('#baris-periode').getByText('Selesai', { exact: true }).waitFor();
  await page.locator('#baris-periode').getByText('11 Jan 2027 - 12 Jan 2027').waitFor();
  assert.equal(await tombol(page, 'Akhiri lebih awal').count(), 0);
  assert.deepEqual(konsol, []);
  await ctx.close();
});
