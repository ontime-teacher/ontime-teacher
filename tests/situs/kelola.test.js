// Hapus data, tarik pengajuan, dan perbaiki status absen di Chrome dengan database dari migrasi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkanPeramban } from './peramban.js';

const T = '2027-01-12';
const KINI = new Date(`${T}T14:00:00+08:00`);
const id = {};
const k = siapkanPeramban(5587, async (x) => {
  const db = x.s.u.admin;
  await x.s.u.jam('2027-01-11T00:00:00+08:00');
  for (const [u, n] of [['tutorsatu', 'Tutor Satu'], ['tutordua', 'Tutor Dua'], ['salahketik', 'Salah Ketik']]) id[u] = await x.s.buatAkun(u, n);
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-31') returning id`);
  for (const [jam, mapel] of [['I', 'Grammar'], ['II', 'Writing'], ['V', 'Speaking']]) {
    await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
      select $1, l.id, r.id, $2, $3 from lesson_slots l, rooms r where l.name = $4 and r.name = 'Ruang 1'`, [p, id.tutorsatu, mapel, jam]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select activate_period($1)', [p]);
  await x.s.u.jam(`${T}T09:55:00+08:00`);
  await x.s.u.sebagai(x.idAdmin, 'select set_substitute($1,$2)', [(await db(`select id from class_sessions where subject = 'Writing' and session_date = $1`, [T]))[0].id, id.tutordua]);
  await x.s.u.jam(KINI.toISOString());
  await db('select private.run_status_tasks()');
});
const db = (sql, p) => k.s.u.admin(sql, p);
async function buka(user, alamat, lebar = 1280) {
  k.s.kini = +KINI;
  const b = await k.buka(lebar);
  await b.page.clock.install({ time: KINI });
  await b.masuk(user, user === 'admin' ? 'adminkuat1' : 'tutorkuat1');
  await b.page.waitForURL(/(dasbor|beranda)\.html/);
  await b.page.goto(k.SITUS + alamat);
  await b.page.locator('#konten').waitFor();
  return b;
}
const toast = (page, teks) => page.locator('#toast', { hasText: teks }).waitFor();
const lanjut = (page) => page.locator('#dialog-konfirmasi [value=lanjut]').click();
const muatLebar = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('hapus ruangan, jam, dan akun yang belum dipakai; yang dipakai tidak punya tombol Hapus', async () => {
  const { ctx, page, konsol, foto } = await buka('admin', 'ruangan.html');
  const tombol = (n) => page.getByRole('button', { name: n, exact: true });
  await tombol('Hapus: Ruang 3').first().waitFor();
  assert.equal(await tombol('Hapus: Ruang 1').count(), 0);
  assert.equal(await tombol('Hapus: Gedung Contoh A').count(), 0);
  const semula = (await db('select * from rooms')).length;
  await tombol('Hapus: Ruang 3').first().click();
  await page.locator('#dialog-konfirmasi').getByText('tidak bisa dikembalikan').waitFor();
  await foto('hapus-ruangan');
  await lanjut(page);
  await toast(page, 'Ruang 3 dihapus');
  assert.equal((await db('select * from rooms')).length, semula - 1);

  await page.goto(`${k.SITUS}pengaturan.html?bagian=jam`);
  await page.locator('#baris tr').first().waitFor();
  assert.equal(await page.getByRole('button', { name: /^Hapus: / }).count(), (await db('select * from lesson_slots')).length - 3);
  await page.getByRole('button', { name: /^Hapus: / }).first().click();
  await lanjut(page);
  await toast(page, 'dihapus');

  await page.goto(`${k.SITUS}pengguna.html`);
  await tombol('Hapus: Salah Ketik').waitFor();
  for (const n of ['Staf Utama', 'Tutor Satu', 'Tutor Dua']) assert.equal(await tombol(`Hapus: ${n}`).count(), 0, n);
  await tombol('Hapus: Salah Ketik').click();
  await lanjut(page);
  await toast(page, 'Akun Salah Ketik dihapus');
  await page.locator('#baris').getByText('Salah Ketik').waitFor({ state: 'detached' });
  assert.ok(![...k.s.auth.keys()].some((e) => e.startsWith('salahketik')));

  await page.goto(`${k.SITUS}log.html?tab=perubahan`);
  await page.getByText('Dihapus').first().waitFor();
  await page.getByText('Salah Ketik').first().waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('tutor menarik izin lalu mengajukan lagi; yang keburu diputuskan diberi tahu', async () => {
  const { ctx, page, konsol, foto } = await buka('tutorsatu', 'pengajuan.html?jenis=izin', 360);
  const ajukan = async () => {
    await page.fill('#dari', '2027-01-20');
    await page.fill('#sampai', '2027-01-20');
    await page.fill('#alasan-absen', 'Acara keluarga');
    await page.click('#kirim-absen');
  };
  await ajukan();
  const tarik = page.getByRole('button', { name: /^Tarik pengajuan: Izin/ });
  await tarik.waitFor();
  await foto('tarik');
  assert.ok(await muatLebar(page));
  await tarik.click();
  await lanjut(page);
  await toast(page, 'Pengajuan ditarik');
  await page.locator('#daftar').getByText('Ditarik', { exact: true }).waitFor();
  assert.equal(await tarik.count(), 0);
  await ajukan();
  await tarik.waitFor();
  await db(`update requests set status = 'ditolak', decision_note = 'Kelas ujian' where status = 'menunggu'`);
  await tarik.click();
  await lanjut(page);
  await toast(page, 'sudah diputuskan');
  await page.getByText('Kelas ujian').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('staf memperbaiki status: hadir dengan jam, dan tutor yang digantikan', async () => {
  const { ctx, page, konsol, foto } = await buka('admin', `sesi.html?tanggal=${T}`, 360);
  const baris = (m) => page.locator('#baris tr', { hasText: m });
  const simpan = () => page.click('#form-perbaiki [type=submit]');
  await baris('Grammar').getByText('Tidak Hadir').waitFor();
  await baris('Speaking').waitFor();
  assert.equal(await baris('Speaking').getByRole('button', { name: /^Perbaiki/ }).count(), 0); // belum mulai
  await baris('Grammar').getByRole('button', { name: /^Perbaiki/ }).click();
  assert.equal(await page.locator('#kolom-tutor-perbaiki').isVisible(), false);
  await simpan();
  assert.deepEqual(await page.locator('#form-perbaiki .salah').allTextContents(), ['Pilih status yang benar.', '', 'Isi alasan minimal 3 karakter.']);
  await page.selectOption('#status-perbaiki', 'hadir');
  await page.fill('#jam-perbaiki', '10:00');
  await page.fill('#alasan-perbaiki', 'Salah menekan Tolak');
  await simpan();
  await page.getByText('Paling awal 60 menit').waitFor();
  await page.fill('#jam-perbaiki', '08:05');
  await foto('perbaiki');
  assert.ok(await muatLebar(page));
  await simpan();
  await toast(page, 'Status absen diperbaiki');
  await baris('Grammar').getByText('terlambat 5 menit').waitFor();

  await baris('Writing').getByRole('button', { name: /^Perbaiki/ }).click();
  await page.selectOption('#status-perbaiki', 'hadir');
  await page.selectOption('#tutor-perbaiki', id.tutorsatu);
  assert.equal(await page.inputValue('#status-perbaiki'), '');
  assert.equal(await page.locator('#status-perbaiki option[value=hadir]').isDisabled(), true);
  await page.selectOption('#status-perbaiki', 'sakit');
  await page.fill('#alasan-perbaiki', 'Ada surat dokter');
  await simpan();
  await baris('Writing').getByText('Menggantikan Tutor Satu (Sakit)').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();

  const t = await buka('tutorsatu', 'riwayat.html', 360);
  await t.page.getByText('Catatan Staff Akademik: Salah menekan Tolak').waitFor();
  await t.ctx.close();
});
