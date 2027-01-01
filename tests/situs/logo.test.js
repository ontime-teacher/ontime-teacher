// Menu Ganti logo di Pengaturan, dan logo di halaman masuk serta di perangkat lain.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkanPeramban } from './peramban.js';

const k = siapkanPeramban(5584, (x) => x.s.buatAkun('tutorsatu', 'Tutor Satu'));
const src = (page, s) => page.locator(s).getAttribute('src');
const toast = (page, teks) => page.locator('#toast', { hasText: teks }).waitFor();
const gambar = (page, lebar, tinggi, jenis) => page.evaluate(([w, h, j]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.fillStyle = '#1b7a3d'; x.fillRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
  return c.toDataURL(j).split(',')[1];
}, [lebar, tinggi, jenis]).then((b) => Buffer.from(b, 'base64'));

test('ganti logo, tampil di halaman masuk dan akun lain, lalu kembali ke ikon jam', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('pengaturan.html?bagian=logo');
  assert.equal(await src(page, '.merek img'), './img/logo.png');
  assert.equal(await page.isVisible('#logo-bawaan'), false);

  await page.setInputFiles('#file-logo', { name: 'a.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  await page.getByText('Pilih gambar PNG, JPG, atau WebP.').waitFor();
  await page.setInputFiles('#file-logo', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('bukan gambar') });
  await page.getByText('Gambar ini tidak bisa dibaca').waitFor();
  assert.equal(await page.isDisabled('#form-logo [type=submit]'), true);

  await page.setInputFiles('#file-logo', { name: 'logo.jpg', mimeType: 'image/jpeg', buffer: await gambar(page, 2000, 1000, 'image/jpeg') });
  await page.getByAltText('Pratinjau logo baru, belum disimpan').waitFor();
  assert.equal(await src(page, '.merek img'), './img/logo.png'); // belum disimpan
  await page.click('#form-logo [type=submit]');
  await toast(page, 'Logo tersimpan');
  const logo = await src(page, '.merek img');
  assert.match(logo, /^data:image\/png;base64,/);
  assert.deepEqual(await page.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); return [i.width, i.height]; }, logo), [640, 320]);
  await page.waitForTimeout(400);
  await foto('logo-pengaturan');

  // Perangkat lain: belum login, lalu masuk sebagai tutor
  const lain = await k.buka(360);
  await lain.page.goto(k.SITUS);
  await lain.page.locator('.logo-masuk.logo-kustom').waitFor();
  assert.equal(await src(lain.page, '.logo-masuk'), logo);
  await lain.page.waitForTimeout(400);
  await lain.foto('logo-masuk');
  await lain.masuk('tutorsatu', 'tutorkuat1');
  await lain.page.waitForURL('**/beranda.html');
  await lain.page.locator('#konten').waitFor();
  assert.equal(await src(lain.page, '.merek img'), logo);
  assert.ok(await lain.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await lain.foto('logo-tutor');

  await page.goto(`${k.SITUS}log.html?tab=perubahan`);
  await page.getByText('Logo: Ikon jam menjadi Logo baru').waitFor();
  await page.goto(`${k.SITUS}pengaturan.html?bagian=logo`);
  await page.click('#logo-bawaan');
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await toast(page, 'Logo kembali ke ikon jam');
  assert.equal(await src(page, '.merek img'), './img/logo.png');
  assert.equal(await page.isVisible('#logo-bawaan'), false);

  // Perangkat lain ikut berubah setelah jeda pemeriksaan lewat
  await lain.page.evaluate(() => { const d = JSON.parse(localStorage['ontime-teacher-logo']); d.dicek = 0; localStorage['ontime-teacher-logo'] = JSON.stringify(d); });
  await lain.page.reload();
  await lain.page.locator('.merek img:not(.logo-kustom)').waitFor();
  assert.deepEqual([...konsol, ...lain.konsol], []);
  await lain.ctx.close();
  await ctx.close();
});

/** Kotak warna di dalam logo: kiri merah, kanan biru. */
const duaWarna = (page) => page.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 800; c.height = 400;
  const x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 400, 400); x.fillStyle = '#0000ff'; x.fillRect(400, 0, 400, 400);
  return c.toDataURL('image/png').split(',')[1];
}).then((b) => Buffer.from(b, 'base64'));
const baca = (page, s) => page.evaluate(async (u) => {
  const i = new Image(); i.src = u; await i.decode();
  const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
  const x = c.getContext('2d'); x.drawImage(i, 0, 0);
  const titik = (a, b) => [...x.getImageData(Math.floor(i.width * a), Math.floor(i.height * b), 1, 1).data].join();
  return { ukuran: [i.width, i.height], kiri: titik(0.05, 0.5), kanan: titik(0.95, 0.5), atas: titik(0.5, 0.02) };
}, s);
const MERAH = '255,0,0,255', BIRU = '0,0,255,255', KOSONG = '0,0,0,0';

test('sesuaikan logo: bentuk, perbesar, geser, batal, lalu atur lagi yang sudah tersimpan', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('pengaturan.html?bagian=logo', 360);
  const kini = async () => baca(page, await src(page, '#pratinjau-logo'));
  await page.setInputFiles('#file-logo', { name: 'logo.png', mimeType: 'image/png', buffer: await duaWarna(page) });
  await page.getByAltText('Pratinjau logo baru, belum disimpan').waitFor();
  assert.deepEqual(await kini(), { ukuran: [640, 320], kiri: MERAH, kanan: BIRU, atas: BIRU });

  await page.getByRole('button', { name: 'Persegi' }).click();
  assert.equal(await page.getAttribute('[data-bentuk=persegi]', 'aria-pressed'), 'true');
  assert.deepEqual(await kini(), { ukuran: [320, 320], kiri: MERAH, kanan: BIRU, atas: KOSONG }); // seluruh gambar muat
  await page.locator('#zoom-logo').fill('2');
  assert.equal((await kini()).atas, BIRU); // bingkai sudah penuh
  const kotak = await page.locator('#kanvas-logo').boundingBox();
  await page.mouse.move(kotak.x + 20, kotak.y + 50);
  await page.mouse.down();
  await page.mouse.move(kotak.x + kotak.width + 200, kotak.y + 50, { steps: 4 });
  await page.mouse.up();
  const merah = { ukuran: [320, 320], kiri: MERAH, kanan: MERAH, atas: MERAH };
  assert.deepEqual(await kini(), merah); // hanya bagian kiri, dan tidak bisa digeser keluar bingkai
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await foto('logo-atur-hp');
  await page.click('#form-logo [type=submit]');
  await toast(page, 'Logo tersimpan');
  assert.deepEqual(await baca(page, await src(page, '.merek img')), merah);

  await page.getByRole('button', { name: 'Sesuaikan logo ini' }).click();
  await page.locator('#zoom-logo').fill('3');
  await page.locator('#kanvas-logo').press('ArrowLeft');
  await page.getByRole('button', { name: 'Atur ulang' }).click();
  assert.equal(await page.inputValue('#zoom-logo'), '1');
  await page.getByRole('button', { name: 'Batal', exact: true }).click();
  assert.equal(await page.isVisible('#atur-logo'), false);
  assert.deepEqual(await kini(), merah);
  assert.deepEqual(konsol, []);
  await ctx.close();
});
