// PG-010 di Chrome dengan database dari migrasi (TC-017 dan TC-018).
import test from 'node:test';
import assert from 'node:assert/strict';
import { hariIni, hariMengajarLain, tambahHari, tanggalSah } from '../../site/js/lib/tanggal.js';
import { siapkanPeramban } from './peramban.js';

const T1 = hariMengajarLain(hariIni(), 1), T2 = hariMengajarLain(T1, 1);
const id = {};
const k = siapkanPeramban(5595, async (x) => {
  const db = x.s.u.admin;
  for (const [i, nama] of ['Tutor Satu', 'Tutor Dua', 'Tutor Tiga'].entries()) {
    [{ id: id[nama] }] = await db('insert into auth.users (id) values (gen_random_uuid()) returning id');
    await db(`insert into profiles (id, full_name, username, wa_number, must_change_password) values ($1,$2,$3,$4,false)`,
      [id[nama], nama, nama.toLowerCase(), `62812000000${i}`]);
  }
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji',$1,$2) returning id`, [T1, tambahHari(T1, 13)]);
  for (const [jam, ruang, tutor, mapel] of [['I', 'Ruang 1', 'Tutor Satu', 'Grammar'], ['I', 'Ruang 3', 'Tutor Dua', 'Speaking'], ['II', 'Ruang 1', 'Tutor Satu', 'Writing']]) {
    await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
      select $1, l.id, r.id, $2, $3 from lesson_slots l, rooms r where l.name = $4 and r.name = $5`, [p, id[tutor], mapel, jam, ruang]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select activate_period($1)', [p]);
});
const db = (sql, p) => k.s.u.admin(sql, p);
async function buka(tanggal, lebar) {
  const b = await k.bukaStaf('sesi', lebar);
  await b.page.goto(`${k.SITUS}sesi.html?tanggal=${tanggal}`);
  await b.page.locator('#baris tr').first().waitFor();
  return b;
}
const baris = (page, mapel) => page.locator('#baris tr', { hasText: mapel });
const toast = (page, teks) => page.locator('#toast', { hasText: teks }).waitFor();

test('tanggal: hari mengajar berikutnya melewati Jumat sampai Minggu', () => {
  assert.equal(hariMengajarLain('2026-12-31', 1), '2027-01-04'); // Kamis ke Senin
  assert.equal(hariMengajarLain('2027-01-04', -1), '2026-12-31');
  assert.ok(tanggalSah('2027-01-04'));
  for (const x of ['2027-02-30', 'x', null, '2027-1-4']) assert.equal(tanggalSah(x), false, x);
});

test('pengganti: bentrok ditolak, tersimpan untuk satu sesi, sakit ditolak, lalu kembali ke tutor asal', async () => {
  const { ctx, page, konsol, foto } = await buka(T1);
  assert.equal(await page.locator('#baris tr').count(), 3);
  const ganti = () => baris(page, 'Grammar').getByRole('button', { name: 'Ganti tutor' }).click();
  await ganti();
  await page.locator('#pengganti option', { hasText: 'Tutor Dua (mengajar di Ruang 3)' }).waitFor({ state: 'attached' });
  assert.equal(await page.locator('#pengganti option', { hasText: 'Tutor Satu' }).count(), 0);
  await page.click('#form-ganti [type=submit]');
  await page.getByText('Pilih tutor pengganti.').waitFor();
  await page.selectOption('#pengganti', id['Tutor Dua']);
  await page.click('#form-ganti [type=submit]');
  await page.getByText('Tutor itu sudah mengajar pada jam yang sama.').waitFor();
  await foto('sesi-ganti');
  await page.selectOption('#pengganti', id['Tutor Tiga']);
  await page.fill('#alasan-ganti', 'Keperluan keluarga');
  await page.click('#form-ganti [type=submit]');
  await toast(page, 'Tutor pengganti tersimpan');
  await baris(page, 'Grammar').getByText('Menggantikan Tutor Satu').waitFor();
  assert.equal((await db(`select count(*)::int n from class_sessions where assigned_tutor_id <> original_tutor_id`))[0].n, 1);

  // Tutor Satu sakit: sesi keduanya perlu pengganti, dan ia tidak bisa dipilih lagi
  await k.s.u.sebagai(k.idAdmin, 'select 1');
  await db(`insert into requests (id, tutor_id, type, date_from, date_to, status, reason) values (gen_random_uuid(),$1,'sakit',$2,$2,'tercatat','x')`, [id['Tutor Satu'], T1]);
  await db(`select private.apply_absence(id) from requests`);
  await page.reload();
  await page.getByText('1 sesi perlu tutor pengganti').waitFor();
  await baris(page, 'Writing').getByText('Perlu pengganti').waitFor();
  await foto('sesi');
  await ganti();
  await page.locator('#pengganti option', { hasText: 'Tutor Satu (tutor asal)' }).waitFor({ state: 'attached' });
  await page.selectOption('#pengganti', id['Tutor Satu']);
  await page.click('#form-ganti [type=submit]');
  await page.getByText('Tutor itu sakit atau izin pada tanggal ini.').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('batalkan: satu, beberapa, dan satu tanggal, lalu pulihkan', async () => {
  const { ctx, page, konsol, foto } = await buka(T2);
  await baris(page, 'Speaking').getByRole('button', { name: 'Batalkan' }).click();
  await page.fill('#alasan-batal', 'x');
  await page.click('#form-batal [type=submit]');
  await page.getByText('Isi alasan minimal 3 karakter.').waitFor();
  await page.fill('#alasan-batal', 'Ruangan diperbaiki');
  await page.click('#form-batal [type=submit]');
  await toast(page, '1 sesi dibatalkan');
  await baris(page, 'Speaking').getByText('Ruangan diperbaiki').waitFor();
  await baris(page, 'Speaking').getByRole('button', { name: 'Pulihkan' }).click();
  await toast(page, 'Sesi dipulihkan');

  // Saringan gedung tidak mengecilkan pembatalan satu tanggal
  await baris(page, 'Speaking').getByRole('button', { name: 'Batalkan' }).waitFor();
  await page.selectOption('#gedung', { label: 'Gedung Contoh B' });
  assert.equal(await page.locator('#baris tr').count(), 1);
  await page.click('#batal-semua');
  await page.getByText(/Batalkan semua 3 sesi/).waitFor();
  await foto('sesi-batal');
  await page.click('#tutup-batal');
  await page.selectOption('#gedung', '');

  await page.check('#pilih-semua');
  await page.getByText('3 sesi dipilih').waitFor();
  await baris(page, 'Grammar').getByRole('checkbox').uncheck();
  await page.click('#batal-pilih');
  await page.fill('#alasan-batal', 'Libur');
  await page.click('#form-batal [type=submit]');
  await toast(page, '2 sesi dibatalkan');
  await page.locator('#bilah').waitFor({ state: 'hidden' });
  await page.click('#batal-semua');
  await page.fill('#alasan-batal', 'Libur nasional');
  await page.click('#form-batal [type=submit]');
  await toast(page, '1 sesi dibatalkan');
  await page.locator('#batal-semua').waitFor({ state: 'hidden' });
  const hitung = await db(`select session_date = $1 as t2, count(*) filter (where is_cancelled)::int n from class_sessions group by 1 order by 1`, [T2]);
  assert.deepEqual(hitung, [{ t2: false, n: 0 }, { t2: true, n: 3 }]);

  // Pulihkan ditolak bila tutornya sudah dipakai sesi lain
  await db(`update class_sessions s set assigned_tutor_id = $1, is_cancelled = false, cancel_reason = null where session_date = $2 and subject = 'Speaking'`, [id['Tutor Satu'], T2]);
  await baris(page, 'Grammar').getByRole('button', { name: 'Pulihkan' }).click();
  await toast(page, 'Tidak bisa dipulihkan');
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('sesi lewat dan sudah diabsen, tanggal kosong, putus koneksi, HP 360 px', async () => {
  // Grammar T1: sudah selesai dan diabsen
  await db(`update class_sessions set starts_at = now() - interval '3 hours', ends_at = now() - interval '2 hours' where session_date = $1 and subject = 'Grammar'`, [T1]);
  await db(`insert into attendance (session_id, tutor_id, status, checked_in_at, late_minutes)
    select id, assigned_tutor_id, 'terlambat', starts_at + interval '4 minutes', 4 from class_sessions where session_date = $1 and subject = 'Grammar'`, [T1]);
  const { ctx, page, konsol, foto } = await buka(T1, 360);
  await baris(page, 'Grammar').getByText('terlambat 4 menit').waitFor();
  assert.equal(await baris(page, 'Grammar').getByRole('button', { name: 'Ganti tutor' }).count(), 0);
  await baris(page, 'Grammar').getByRole('button', { name: 'Batalkan' }).click();
  await page.getByText(/1 sesi sudah mulai atau selesai.*1 sesi sudah diabsen/).waitFor();
  await page.click('#tutup-batal');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await baris(page, 'Speaking').getByRole('checkbox').check();
  await foto('sesi-hp');
  k.putus = 'session_details';
  await page.click('#sesudah');
  await page.getByText('Memuat sesi...').waitFor();
  assert.equal(await page.isVisible('#tabel'), false);
  await page.getByText('Tidak bisa terhubung').waitFor({ timeout: 12_000 }); // supabase-js mencoba ulang dulu
  assert.equal(await page.isVisible('#tabel'), false);
  assert.ok(page.url().endsWith(`tanggal=${T2}`));
  k.putus = null;
  await page.click('#ulang');
  await page.locator('#tabel').waitFor();
  const jumat = (() => { let t = T1; while (new Date(`${t}T00:00Z`).getUTCDay() !== 5) t = tambahHari(t, 1); return t; })();
  await page.fill('#tanggal', jumat);
  await page.getByText('Hari mengajar adalah Senin sampai Kamis.').waitFor();

  // Tutor yang masih punya sesi: diarahkan ke Sesi Harian
  await page.goto(`${k.SITUS}pengguna.html`);
  k.s.gagal = null;
  await page.getByRole('button', { name: 'Nonaktifkan: Tutor Dua' }).click();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await page.getByText(/Tutor Dua masih punya \d+ sesi mendatang/).waitFor();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await page.waitForURL('**/sesi.html');
  assert.deepEqual(konsol, []);
  await ctx.close();
});
