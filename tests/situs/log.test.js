// PG-015 di Chrome dengan database dari migrasi (TC-042).
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkanPeramban } from './peramban.js';

const KINI = new Date('2027-01-12T10:00:00+08:00');
let tutor, sesi;
const k = siapkanPeramban(5591, async (x) => {
  const { admin: db, sebagai } = x.s.u;
  await x.s.u.jam('2027-01-11T00:00:00+08:00');
  tutor = await x.s.buatAkun('tutorsatu', 'Tutor Satu');
  const dua = await x.s.buatAkun('tutordua', 'Tutor Dua');
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-31') returning id`);
  await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
    select $1, l.id, r.id, $2, 'Grammar' from lesson_slots l, rooms r where l.name = 'IV' and r.name = 'Ruang 1'`, [p, tutor]);
  await sebagai(x.idAdmin, 'select activate_period($1)', [p]);
  await x.s.u.jam(KINI.toISOString());
  [{ id: sesi }] = await db(`select id from class_sessions where session_date = '2027-01-12'`);
  await sebagai(x.idAdmin, 'select set_substitute($1,$2,$3)', [sesi, dua, 'Keperluan keluarga']);
  await sebagai(x.idAdmin, 'update app_settings set tolerance_minutes = 5 where id = 1');
  await db('delete from whatsapp_logs');
  await db(`insert into whatsapp_logs (type, recipient_id, dedupe_key, body, status, attempts, last_error, sent_at, expires_at, created_at) values
    ('pengingat',$1,'a','x','gagal',3,'device disconnected',null,uji.now(),uji.now() - interval '1 hour'),
    ('pengingat',$1,'b','x','dibatalkan',0,'TIDAK_RELEVAN',null,uji.now(),uji.now() - interval '20 days')`, [tutor]);
  await db(`insert into whatsapp_logs (type, recipient_id, dedupe_key, body, status, attempts, sent_at, expires_at, created_at)
    select 'belum_absen', $1, 'c' || i, 'x', 'terkirim', 1, uji.now(), uji.now(), uji.now() - i * interval '1 minute' from generate_series(1, 27) i`, [x.idAdmin]);
});
async function buka(tab, lebar = 1280) {
  k.s.kini = +KINI;
  const b = await k.buka(lebar);
  await b.page.clock.install({ time: KINI });
  await b.masuk('admin', 'adminkuat1');
  await b.page.waitForURL('**/dasbor.html');
  await b.page.goto(`${k.SITUS}log.html${tab}`);
  await b.page.locator('#baris tr').first().waitFor();
  return b;
}

test('pesan gagal: penerima, waktu, percobaan, dan alasan terlihat; saringan dan halaman', async () => {
  const { ctx, page, konsol, foto } = await buka('');
  await page.getByText('Terkirim berarti diterima Fonnte, belum tentu dibaca.').waitFor();
  assert.equal(await page.textContent('#halaman-teks'), 'Halaman 1 dari 2');
  await foto('log-wa');
  await page.click('#sesudah');
  const gagal = page.locator('#baris tr', { hasText: 'Gagal' });
  await gagal.waitFor();
  assert.match(await gagal.textContent(), /09\.00.*Tutor Satu.*Pengingat kelas.*3 kali.*Gagal.*device disconnected/);
  await page.selectOption('#saring', 'gagal');
  await page.waitForFunction(() => document.querySelectorAll('#baris tr').length === 1);
  await page.selectOption('#saring', 'dibatalkan');
  await page.getByText('Tidak ada pesan pada tanggal ini').waitFor();
  await page.fill('#dari', '2026-12-01');
  await page.getByText('Tidak diperlukan lagi').waitFor();
  await page.fill('#sampai', '2026-11-01');
  await page.getByText('Tanggal awal tidak boleh setelah').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('riwayat menyebut pelaku, data, nilai lama dan baru, serta alasan', async () => {
  const { ctx, page, konsol, foto } = await buka('?tab=perubahan', 360);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.selectOption('#saring', 'class_sessions');
  await page.getByText('Alasan: Keperluan keluarga').waitFor();
  const teks = await page.locator('#baris tr', { hasText: 'Keperluan keluarga' }).textContent();
  assert.match(teks, /Staf Utama.*Sesi.*Grammar, 12 Jan 2027 13\.00, Ruang 1.*Diubah.*Tutor bertugas: Tutor Satu menjadi Tutor Dua/);
  await foto('log-hp');
  await page.selectOption('#saring', 'app_settings');
  await page.getByText('Toleransi (menit): 0 menjadi 5').waitFor();
  await page.selectOption('#saring', 'periods');
  await page.getByText('Status: Draf menjadi Aktif').waitFor();
  await page.selectOption('#saring', '');
  await page.waitForFunction(() => document.querySelectorAll('#baris tr').length > 5);
  assert.doesNotMatch(await page.locator('#baris').textContent(), /[0-9a-f]{8}-[0-9a-f]{4}/); // tidak ada kode mentah
  await assert.rejects(k.s.u.sebagai(k.idAdmin, `update audit_logs set reason = 'x'`), /permission denied/);
  await assert.rejects(k.s.u.sebagai(k.idAdmin, 'delete from audit_logs'), /permission denied/);
  assert.deepEqual(konsol, []);
  await ctx.close();
});
