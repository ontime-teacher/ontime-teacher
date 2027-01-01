// Menu Curhat, peringatannya di susunan jadwal, dan tutor camp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { curhatKena, teksCurhat } from '../../site/js/lib/curhat.js';
import { tambahHari } from '../../site/js/lib/tanggal.js';
import { siapkanPeramban } from './peramban.js';

const kini = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10);
const id = {};
const k = siapkanPeramban(5570, async (x) => {
  const db = x.s.u.admin;
  for (const [u, n] of [['tutorsatu', 'Tutor Satu'], ['tutordua', 'Tutor Dua']]) id[u] = await x.s.buatAkun(u, n);
  [{ id: id.p }] = await db(`insert into periods (name, program, start_date, end_date) values ('PIM Uji','pim',$1,$2) returning id`, [tambahHari(kini, 1), tambahHari(kini, 26)]);
  await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject, class_code)
    select $1, l.id, r.id, $2, 'Grammar', 'PIM-A1' from lesson_slots l, rooms r where l.name = 'IV' and r.name = 'Ruang 1'`, [id.p, id.tutorsatu]);
});
const db = (sql, p) => k.s.u.admin(sql, p);
const muatLebar = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('curhat hanya kena bila tutor, jam, hari, dan tanggalnya cocok', () => {
  const slots = new Map([['IV', { program: 'intensive', start_time: '13:00:00', end_time: '14:30:00' }], ['V', { program: 'intensive', start_time: '14:45:00', end_time: '16:15:00' }]]);
  const pim = { program: 'pim', start_date: '2027-01-11', end_date: '2027-02-05' };
  const c = (isi) => ({ tutor_id: 't', days: [1, 2], start_time: '13:30:00', end_time: '14:45:00', until: null, ...isi });
  const kena = (isi, slot_id = 'IV', hari = '2027-01-02', tutor_id = 't') => curhatKena({ slot_id, tutor_id }, pim, { slots }, [c(isi)], hari).length;
  assert.equal(kena(), 1);
  assert.equal(kena({}, 'V'), 0); // selesai tepat saat kelas mulai
  assert.equal(kena({ start_time: null, end_time: null }, 'V'), 1);
  assert.equal(kena({}, 'IV', '2027-01-02', 'lain'), 0);
  assert.equal(kena({ days: [1], until: '2027-01-14' }), 0); // satu-satunya Senin adalah hari welcoming
  assert.equal(kena({ days: [1], until: '2027-01-18' }), 1);
  assert.equal(kena({ until: '2027-01-10' }), 0);
  assert.equal(kena({ days: [4] }, 'IV', '2027-02-05'), 0); // tidak ada Kamis tersisa
  assert.equal(teksCurhat([c({ until: '2027-01-20' }), c({ days: [1, 2, 3, 4], start_time: null })]),
    'Curhat: tidak bisa Senin, Selasa, 13.30-14.45, sampai 20 Jan 2027; Senin sampai Kamis, seharian.');
  assert.equal(teksCurhat([]), '');
});

test('catat, ubah, peringatan di jadwal, tutor camp, lalu hapus', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('curhat');
  const simpan = () => page.click('#form-curhat [type=submit]');
  const toast = (teks) => page.locator('#toast', { hasText: teks }).waitFor();
  await page.getByText('Belum ada curhat').waitFor();
  await page.click('#tambah');
  await simpan();
  assert.deepEqual((await page.locator('#form-curhat .salah').allTextContents()).filter(Boolean),
    ['Pilih tutor.', 'Pilih minimal satu hari.', 'Isi alasan minimal 3 karakter.']);
  await page.selectOption('#tutor', { label: 'Tutor Satu' });
  await page.getByLabel('Selasa').check();
  await page.getByLabel('Kamis').check();
  await page.getByLabel('Jam tertentu').check();
  await page.fill('#mulai', '14:00');
  await page.fill('#selesai', '13:00');
  await page.fill('#alasan', 'Kuliah');
  await page.fill('#sampai', tambahHari(kini, -1));
  await simpan();
  await page.getByText('Jam selesai harus setelah jam mulai.').waitFor();
  await page.getByText('Tanggal ini sudah lewat.').waitFor();
  await page.fill('#selesai', '16:00');
  await page.fill('#sampai', '');
  await foto('curhat-form');
  await simpan();
  await toast('Curhat tersimpan');
  await page.locator('#baris tr', { hasText: 'Selasa, Kamis14.00-16.00' }).getByText('Seterusnya').waitFor();

  await page.getByRole('button', { name: 'Ubah: curhat Tutor Satu' }).click();
  assert.equal(await page.inputValue('#mulai'), '14:00');
  assert.equal(await page.getByLabel('Kamis').isChecked(), true);
  await page.getByLabel('Kamis').uncheck();
  await simpan();
  await page.locator('#baris tr', { hasText: 'Selasa14.00-16.00' }).waitFor();
  await foto('curhat');

  // Jadwal: ada peringatan, tetapi tetap boleh diaktifkan
  await page.goto(`${k.SITUS}jadwal.html?periode=${id.p}`);
  await page.getByText('Curhat: tidak bisa Selasa, 14.00-16.00.').waitFor();
  assert.match(await page.textContent('#ringkas'), /^1 baris, 1 kena curhat$/);
  await page.getByLabel('Tutor, baris 1').selectOption({ label: 'Tutor Dua' });
  await page.getByText('Curhat: tidak bisa').waitFor({ state: 'detached' });

  // Tutor camp: perubahan jadwal yang belum disimpan tidak hilang
  await page.getByText('Belum ada tutor camp').waitFor();
  await page.click('#atur-camp');
  await page.locator('#camp-daftar').getByLabel('Tutor Dua').check();
  await foto('camp-form');
  await page.click('#form-camp [type=submit]');
  await toast('Tutor camp tersimpan');
  assert.equal(await page.textContent('#camp-teks'), 'Tutor Dua');
  assert.equal(await page.getByLabel('Tutor, baris 1').locator('option:checked').textContent(), 'Tutor Dua (camp)');
  assert.match(await page.textContent('#ringkas'), /belum disimpan/);
  await page.getByLabel('Tutor, baris 1').selectOption({ label: 'Tutor Satu' });
  await page.waitForTimeout(400);
  await foto('jadwal-curhat');
  await page.click('#aktifkan');
  await page.getByText('1 baris memakai tutor pada waktu yang dicatat tidak bisa').waitFor();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await page.getByText('Periode sudah aktif.').waitFor();

  await page.goto(`${k.SITUS}log.html?tab=perubahan`);
  await page.locator('#baris').getByText('Tutor camp').first().waitFor();
  const log = await page.textContent('#baris');
  assert.match(log, /Curhat/);
  assert.match(log, /Selasa, Kamis/);
  assert.ok(!log.includes('Kuliah'));
  await foto('log-curhat');

  await page.goto(`${k.SITUS}curhat.html`);
  await page.getByRole('button', { name: 'Hapus: curhat Tutor Satu' }).click();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await page.getByText('Belum ada curhat').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('HP 360 px, curhat yang sudah lewat, dan tutor tidak bisa membuka halamannya', async () => {
  await db(`insert into tutor_unavailability (tutor_id, days, private_reason, until) values ($1,'{1,2,3,4}','Acara keluarga',$2), ($1,'{1}','Kuliah',null)`, [id.tutordua, tambahHari(kini, -3)]);
  const { ctx, page, konsol, foto } = await k.bukaStaf('curhat', 360);
  await page.getByText('Sudah lewat').waitFor();
  assert.match(await page.locator('#baris tr').last().textContent(), /Senin sampai Kamis/); // yang lewat di bawah
  assert.ok(await muatLebar(page));
  await foto('curhat-hp');
  await page.click('#tambah');
  await page.getByLabel('Jam tertentu').check();
  assert.ok(await muatLebar(page));
  await page.waitForTimeout(400);
  await foto('curhat-form-hp');
  k.s.gagal = (m, jalur) => (jalur.endsWith('/tutor_unavailability') ? { status: 400, isi: { code: 'XX000', message: 'x' } } : null);
  await page.reload();
  await page.locator('#gagal').waitFor();
  assert.equal(await page.isDisabled('#tambah'), true);
  k.s.gagal = null;
  await page.click('#ulang');
  await page.getByText('Sudah lewat').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();

  const t = await k.buka(360);
  await t.masuk('tutorsatu', 'tutorkuat1');
  await t.page.waitForURL('**/beranda.html');
  await t.page.goto(`${k.SITUS}curhat.html`);
  await t.page.waitForURL('**/beranda.html');
  await t.ctx.close();
});
