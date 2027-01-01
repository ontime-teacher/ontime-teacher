// PG-013 di Chrome dengan database dari migrasi (TC-036, TC-037).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KOLOM_REKAP, keCsv, keLembar } from '../../site/js/lib/rekap.js';
import { siapkanPeramban } from './peramban.js';

const KINI = new Date('2027-02-03T12:00:00+08:00');
const id = {};
const k = siapkanPeramban(5590, async (x) => {
  const db = x.s.u.admin;
  await x.s.u.jam('2027-01-11T00:00:00+08:00');
  for (const [u, n] of [['satu', '=Tutor Satu'], ['dua', 'Tutor "Dua"; Kedua']]) id[u] = await x.s.buatAkun(`tutor${u}`, n);
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-02-04') returning id`);
  for (const [jam, t, mapel] of [['I', 'satu', 'Grammar'], ['II', 'dua', 'Writing']]) {
    await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
      select $1, l.id, r.id, $2, $3 from lesson_slots l, rooms r where l.name = $4 and r.name = 'Ruang 1'`, [p, id[t], mapel, jam]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select activate_period($1)', [p]);
  const s = await db(`select id, starts_at from class_sessions where subject = 'Grammar' order by starts_at`);
  // Dua sakit; salah satunya digantikan tutor dua
  for (const i of [0, 1]) await db(`insert into attendance (session_id, tutor_id, status) values ($1,$2,'sakit')`, [s[i].id, id.satu]);
  await x.s.u.sebagai(x.idAdmin, 'select set_substitute($1,$2,$3)', [s[1].id, id.dua, null]);
  const absen = (i, status, telat, cek = 'tidak_perlu') => db(`insert into attendance (session_id, tutor_id, status, checked_in_at, late_minutes, review_status)
    values ($1,$2,$3,$4::timestamptz + $5 * interval '1 minute',$5,$6)`, [s[i].id, id.satu, status, s[i].starts_at, telat, cek]);
  await absen(2, 'tepat_waktu', 0);
  await absen(3, 'terlambat', 4);
  await absen(4, 'terlambat', 11, 'perlu_dicek');
  await x.s.u.sebagai(x.idAdmin, `select cancel_sessions(p_reason => 'Libur', p_session_ids => array[$1::uuid])`, [s[5].id]);
  await x.s.u.jam(KINI.toISOString());
  await db('select private.run_status_tasks()');
});

async function buka(alamat, lebar = 1280) {
  k.s.kini = +KINI;
  const b = await k.buka(lebar, { acceptDownloads: true });
  await b.page.clock.install({ time: KINI });
  await b.masuk('admin', 'adminkuat1');
  await b.page.waitForURL('**/dasbor.html');
  await b.page.goto(k.SITUS + alamat);
  return b;
}
const angka = (page, nama) => page.locator('#baris tr', { hasText: nama }).locator('td').allTextContents();

test('TC-036: angka benar dan setiap angka sama dengan jumlah sesi di rinciannya', async () => {
  const { ctx, page, konsol, foto } = await buka('rekap.html?bulan=2027-01');
  await page.locator('#hasil').waitFor();
  // 11-28 Januari: 12 hari mengajar. Satu batal, satu digantikan, jadi tutor satu bertugas 10 sesi.
  assert.deepEqual(await angka(page, 'Tutor Satu'), ['=Tutor Satu', '10', '1', '2', '15', '6', '2', '0', '1', '0', '11,1%', '1']);
  assert.deepEqual(await angka(page, 'Kedua'), ['Tutor "Dua"; Kedua', '13', '0', '0', '0', '13', '0', '0', '0', '1', '0%', '0']);
  await page.getByText('1 absen masih perlu dicek, jadi angka di bawah masih bisa berubah.').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await foto('rekap');
  const tombol = page.locator('.tombol-angka');
  const n = await tombol.count();
  assert.ok(n > 8);
  for (let i = 0; i < n; i += 1) {
    const label = await tombol.nth(i).getAttribute('aria-label');
    const isi = Number(await tombol.nth(i).textContent());
    await tombol.nth(i).click();
    await page.locator('#tabel-rincian').waitFor();
    assert.equal(await page.locator('#baris-rincian tr').count(), label.startsWith('Menit') ? 2 : isi, label);
    if (label.startsWith('Terlambat')) { assert.match(await page.textContent('#baris-rincian'), /terlambat 4 menit.*terlambat 11 menit/); await foto('rekap-rincian'); }
    await page.click('#tutup-rincian');
  }
  await page.selectOption('#program', 'ism');
  await page.getByText('Belum ada sesi yang selesai untuk pilihan ini').waitFor();
  assert.equal(await page.isDisabled('#xlsx'), true);
  await page.selectOption('#program', '');
  await page.selectOption('#tutor', id.dua);
  await page.waitForFunction(() => document.querySelectorAll('#baris tr').length === 1);
  await page.click('#bulan-sesudah');
  await page.waitForFunction(() => document.querySelector('#baris td:nth-child(2)')?.textContent === '3');
  assert.match(page.url(), /bulan=2027-02&tutor=/);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('TC-037: unduhan sama dengan yang tampil dan nama tidak menjadi rumus', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'rekap-uji-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const { ctx, page, konsol, foto } = await buka(`rekap.html?bulan=2027-01&tutor=${id.satu}`, 360);
  await page.locator('#hasil').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await foto('rekap-hp');
  const unduh = async (tombol) => {
    const [u] = await Promise.all([page.waitForEvent('download'), page.click(tombol)]);
    const jalur = join(folder, u.suggestedFilename());
    await u.saveAs(jalur);
    return [u.suggestedFilename(), jalur];
  };
  const [csv, jalurCsv] = await unduh('#csv');
  assert.equal(csv, 'rekap-ontime-teacher-2027-01.csv');
  const baris = readFileSync(jalurCsv, 'utf8').split('\r\n');
  assert.equal(baris[0], `\uFEFF"Nama";${KOLOM_REKAP.map(([, j]) => `"${j}"`).join(';')}`);
  assert.deepEqual(baris.slice(1), [`"'=Tutor Satu";10;1;2;15;6;2;0;1;0;11,1;1`, '']);
  const [xlsx, jalurXlsx] = await unduh('#xlsx');
  assert.equal(xlsx, 'rekap-ontime-teacher-2027-01.xlsx');
  const isi = (f) => execFileSync('unzip', ['-p', jalurXlsx, f]).toString();
  const lembar = isi('xl/worksheets/sheet1.xml');
  assert.doesNotMatch(lembar, /<f>|<f /);
  assert.match(lembar + isi('xl/sharedStrings.xml'), />=Tutor Satu</);
  assert.match(lembar, /<v>11\.1<\/v>/);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('CSV dan lembar: awalan rumus, tanda kutip, dan persentase kosong', () => {
  const r = (full_name) => ({ full_name, ...Object.fromEntries(KOLOM_REKAP.map(([x]) => [x, 0])), on_time_pct: null });
  for (const awal of ['=', '+', '-', '@', '\t', '\r', '\n']) assert.ok(keCsv([r(`${awal}A`)]).includes(`"'${awal}A";0`), JSON.stringify(awal));
  assert.ok(keCsv([r('A "B"; C')]).includes('"A ""B""; C";0;0;0;0;0;0;0;0;0;"";0'));
  assert.deepEqual([keLembar([r('=A')])[1][0], keLembar([r('=A')])[1][10]], [{ value: '=A', type: String }, null]);
});
