// PG-012 dan PG-014 di Chrome dengan database dari migrasi.
import test from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import { bacaIsianTitik, bacaTitik } from '../../site/js/lib/geolocation.js';
import { siapkanPeramban } from './peramban.js';

const k = siapkanPeramban(5597);
const db = (sql, p) => k.s.u.admin(sql, p);
const lanjut = (page) => page.locator('#dialog-konfirmasi [value=lanjut]').click();

/** Memindai QR yang tampil di layar dari pikselnya, seperti kamera. */
async function pindai(page, pilih = '#gambar-qr svg') {
  const { data, w } = await page.evaluate(async (s) => {
    const svg = document.querySelector(s).cloneNode(true);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('width', 300);
    svg.setAttribute('height', 300);
    const img = new Image();
    img.src = `data:image/svg+xml,${encodeURIComponent(svg.outerHTML)}`;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 300, height: 300 });
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 300, 300);
    return { data: [...x.getImageData(0, 0, 300, 300).data], w: 300 };
  }, pilih);
  return jsQR(Uint8ClampedArray.from(data), w, w)?.data;
}

test('titik lokasi dibaca dari salinan Google Maps', () => {
  assert.deepEqual(bacaTitik('-5.1476651234, 119.432732'), { lat: -5.147665, lng: 119.432732 });
  assert.deepEqual(bacaTitik('(-5.1, 119.5)'), { lat: -5.1, lng: 119.5 });
  for (const x of ['119.4, -5.1', '-5,14', 'abc', '-5.1', '-5,147, 119,432']) assert.equal(bacaTitik(x), null, x);
});

test('tautan Google Maps: memakai pin tempat, menolak titik tengah layar', () => {
  const dasar = 'https://www.google.com/maps/place/Contoh/@-5.2,119.6,17z';
  assert.deepEqual(bacaIsianTitik(`${dasar}/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-5.1476651!4d119.4327321!16s`).titik, { lat: -5.147665, lng: 119.432732 });
  assert.deepEqual(bacaIsianTitik('https://www.google.com/maps?q=-5.1,119.5&z=19').titik, { lat: -5.1, lng: 119.5 });
  assert.match(bacaIsianTitik(dasar).salah, /Klik kanan/);
  assert.match(bacaIsianTitik('https://maps.app.goo.gl/abc').salah, /Klik kanan/);
});

test('gedung: tambah, lokasi saya, nama ganda, dan ubah', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('ruangan', 1280, { geolocation: { latitude: -5.1476654, longitude: 119.4327321, accuracy: 12 }, permissions: ['geolocation'] });
  await page.getByRole('heading', { name: 'Gedung Contoh A' }).waitFor();
  await foto('ruangan');
  await page.click('#tambah');
  await page.fill('#nama-gedung', 'Gedung Contoh A');
  await page.fill('#titik', '119.4, -5.1');
  await page.fill('#radius', '5');
  await page.click('#form-gedung [type=submit]');
  assert.match(await page.textContent('#salah-titik'), /latitude lalu longitude/);
  assert.match(await page.textContent('#salah-radius'), /20 sampai 1000/);
  await page.click('#lokasi-saya');
  await page.getByText('Ketelitian sekitar 12 meter.').waitFor();
  assert.equal(await page.inputValue('#titik'), '-5.147665, 119.432732');
  await foto('gedung-form');
  assert.equal(await page.getAttribute('#cek-titik', 'href'), 'https://www.google.com/maps?q=-5.147665,119.432732&z=19');
  await page.fill('#titik', 'salah');
  assert.equal(await page.isVisible('#cek-titik'), false);
  await page.fill('#titik', 'https://www.google.com/maps/place/X/@-5.2,119.6,17z/data=!3d-5.1476651!4d119.4327321');
  assert.equal(await page.inputValue('#titik'), '-5.147665, 119.432732');
  await foto('gedung-form');
  await page.fill('#radius', '80');
  await page.click('#form-gedung [type=submit]');
  await page.getByText('Nama ini sudah dipakai.').waitFor();
  await page.fill('#nama-gedung', 'Gedung Baru');
  await page.click('#form-gedung [type=submit]');
  await page.getByRole('heading', { name: 'Gedung Baru' }).waitFor();
  const [g] = await db(`select latitude::float lat, longitude::float lng, radius_m from buildings where name = 'Gedung Baru'`);
  assert.deepEqual(g, { lat: -5.147665, lng: 119.432732, radius_m: 80 });
  await page.getByRole('button', { name: 'Ubah gedung: Gedung Baru' }).click();
  await page.fill('#titik', '');
  await page.click('#form-gedung [type=submit]');
  await page.getByText('Titik lokasi belum diisi').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('ruangan dan QR: isi terbaca, buat ulang, cetak, dan nonaktif', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('ruangan');
  await page.getByRole('button', { name: 'Tambah ruangan: Gedung Contoh B' }).click();
  await page.fill('#nama-ruangan', 'Ruang 10');
  await page.click('#form-ruangan [type=submit]');
  await page.getByRole('button', { name: 'QR: Ruang 10', exact: true }).click();
  await page.locator('#dialog-qr[open]').waitFor();
  const kode = async () => (await db(`select q.code from room_qr_codes q join rooms r on r.id = q.room_id where r.name = 'Ruang 10'`))[0].code;
  const lama = await kode();
  assert.equal(await pindai(page), `OTT1:${lama}`);
  await foto('qr');
  k.putus = '/rpc/regenerate_room_qr';
  await page.click('#ganti-qr');
  await lanjut(page);
  await page.locator('#info-qr', { hasText: 'Tidak bisa terhubung' }).waitFor();
  k.putus = null;
  await page.click('#ganti-qr');
  await lanjut(page);
  await page.getByText('QR baru sudah berlaku').waitFor();
  const baru = await kode();
  assert.notEqual(baru, lama);
  assert.equal(await pindai(page), `OTT1:${baru}`);
  await page.getByRole('button', { name: 'Tutup' }).click();

  // Cetak: window.print dicegat, lalu PDF-nya dibuat dari isi yang sama
  await page.evaluate(() => { window.print = () => { window.dicetak = true; }; });
  await page.getByRole('button', { name: 'Cetak semua QR: Gedung Contoh B' }).click();
  await page.waitForFunction(() => window.dicetak);
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  assert.equal(pdf.match(/\/Type\s*\/Page\b/g).length, 2);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.isVisible('h1:has-text("Gedung dan Ruangan")'), false);
  assert.equal(await page.locator('.lembar').count(), 2);
  await foto('cetak');
  await page.emulateMedia({ media: 'screen' });

  await page.getByRole('button', { name: 'Nonaktifkan: Ruang 10' }).click();
  await lanjut(page);
  await page.getByText('Ruang 10 dinonaktifkan').waitFor();
  await page.getByRole('button', { name: 'Ubah: Ruang 10' }).waitFor({ state: 'detached' });
  await page.check('#tampil-nonaktif');
  await page.getByRole('button', { name: 'Aktifkan: Ruang 10', exact: true }).click();
  await page.getByText('Ruang 10 diaktifkan').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('pengaturan: batas nilai, simpan, dan dua staf bersamaan', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('pengaturan');
  await page.waitForFunction(() => document.getElementById('open_before_minutes').value === '15');
  await foto('pengaturan');
  await page.fill('#tolerance_minutes', '61');
  await page.fill('#correction_days', '');
  await page.click('#form-pengaturan [type=submit]');
  assert.match(await page.textContent('#salah-tolerance_minutes'), /0 sampai 60/);
  assert.match(await page.textContent('#salah-correction_days'), /1 sampai 30/);
  await page.fill('#correction_days', '3');
  for (const n of ['5', '6']) { // dua kali berturut-turut: versi ikut diperbarui
    await page.fill('#tolerance_minutes', n);
    await page.click('#form-pengaturan [type=submit]');
    await page.waitForFunction(() => document.getElementById('toast').textContent === 'Pengaturan tersimpan');
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
  }
  assert.equal((await db('select tolerance_minutes t from app_settings'))[0].t, 6);
  await db('update app_settings set tolerance_minutes = 9');
  await page.fill('#tolerance_minutes', '1');
  await page.click('#form-pengaturan [type=submit]');
  await page.getByText('baru saja diubah orang lain').waitFor();
  assert.equal(await page.inputValue('#tolerance_minutes'), '9');
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('jam pelajaran: tambah, ubah, nama ganda, bentrok jadwal, dan masih dipakai', async () => {
  // Jadwal aktif: satu tutor memakai jam I dan II berurutan
  const [{ id: tutor }] = await db('insert into auth.users (id) values (gen_random_uuid()) returning id');
  await db(`insert into profiles (id, full_name, username, wa_number, must_change_password) values ($1,'Tutor Uji','tutor uji','628120000001',false)`, [tutor]);
  const mulai = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const akhir = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
  const [{ id: periode }] = await db(`insert into periods (name, start_date, end_date) values ('Uji',$1,$2) returning id`, [mulai, akhir]);
  await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
    select $1, l.id, r.id, $2, 'Grammar' from lesson_slots l, rooms r where l.name in ('I','II') and r.name = 'Ruang 1'`, [periode, tutor]);
  await k.s.u.sebagai(k.idAdmin, 'select activate_period($1)', [periode]);

  const { ctx, page, konsol } = await k.bukaStaf('pengaturan.html?bagian=jam', 360);
  await page.getByRole('button', { name: 'Ubah: Intensive I', exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const ubah = async (nama, isi) => {
    await page.getByRole('button', { name: nama, exact: true }).click();
    for (const [id, v] of Object.entries(isi)) await page.fill(id, v);
    await page.click('#form-jam [type=submit]');
  };
  await ubah('Tambah jam', { '#nama-jam': 'II', '#mulai': '10:00', '#selesai': '09:00' });
  assert.match(await page.textContent('#salah-selesai'), /setelah jam mulai/);
  await page.fill('#selesai', '11:00');
  await page.click('#form-jam [type=submit]');
  await page.getByText('Nama ini sudah dipakai di program yang sama.').waitFor();
  await page.fill('#nama-jam', 'VI');
  await page.click('#form-jam [type=submit]');
  await page.getByRole('button', { name: 'Ubah: Intensive VI', exact: true }).waitFor();
  await ubah('Ubah: Intensive I', { '#selesai': '10:00' });
  await page.getByText('membuat jadwal periode aktif bentrok').waitFor();
  await page.fill('#selesai', '09:30');
  await page.fill('#mulai', '08:15');
  await page.click('#form-jam [type=submit]');
  await page.getByText('08.15-09.30').waitFor();
  const jam = await db(`select distinct to_char(starts_at at time zone 'Asia/Makassar','HH24:MI') j from class_sessions s join lesson_slots l on l.id = s.slot_id where l.name = 'I'`);
  assert.deepEqual(jam, [{ j: '08:15' }]);
  await page.getByRole('button', { name: 'Nonaktifkan: Intensive I', exact: true }).click();
  await lanjut(page);
  await page.getByText(/Masih dipakai \d+ sesi mendatang/).waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});
