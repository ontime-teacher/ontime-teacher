// Transisi antarhalaman, menu yang langsung tampil, dan toast.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkanPeramban } from './peramban.js';

const k = siapkanPeramban(5585, (x) => x.s.buatAkun('tutorsatu', 'Tutor Satu'));
const catatTransisi = (page) => page.addInitScript(() => {
  addEventListener('pagereveal', (e) => { window.adaTransisi = Boolean(e.viewTransition); });
});

test('pindah menu memakai transisi, dan dimatikan bila perangkat meminta gerakan dikurangi', async () => {
  for (const [reducedMotion, harap] of [['no-preference', true], ['reduce', false]]) {
    const { ctx, page, konsol, masuk } = await k.buka(1280, { reducedMotion });
    await catatTransisi(page);
    await masuk('admin', 'adminkuat1');
    await page.waitForURL('**/dasbor.html');
    for (const n of ['Jadwal', 'Rekap', 'Akun']) {
      await page.locator('#menu').getByText(n, { exact: true }).click();
      await page.waitForURL(`**/${n.toLowerCase()}.html`);
      await page.locator('h1').filter({ visible: true }).waitFor();
      assert.equal(await page.evaluate(() => window.adaTransisi), harap, `${reducedMotion} ${n}`);
      assert.equal(await page.locator('#menu [aria-current]').textContent(), n);
    }
    assert.deepEqual(konsol, []);
    await ctx.close();
  }
});

test('menu tampil sebelum profil selesai dimuat, dan dilupakan setelah keluar', async () => {
  const { ctx, page, masuk, foto } = await k.buka(375);
  await masuk('admin', 'adminkuat1');
  await page.waitForURL('**/dasbor.html');
  await page.locator('#konten').waitFor();
  k.putus = '/rest/v1/profiles';
  await page.goto(`${k.SITUS}rekap.html`);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.locator('#menu').getByText('Jadwal').waitFor();
  await foto('menu-staf-hp');
  k.putus = null;
  await page.goto(`${k.SITUS}akun.html`);
  await page.click('#keluar');
  await page.waitForURL('**/index.html*');
  await masuk('tutorsatu', 'tutorkuat1');
  await page.waitForURL('**/beranda.html');
  await page.locator('#konten').waitFor();
  assert.deepEqual(await page.locator('#menu a').allTextContents(), ['Beranda', 'Riwayat', 'Pengajuan', 'Akun']);
  assert.equal(await page.getByRole('button', { name: 'Menu' }).count(), 0);
  await ctx.close();
});

test('toast: dititipkan ke halaman berikutnya, tampil di atas dialog, dan bisa ditutup', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('jadwal');
  await page.click('#tambah');
  await page.fill('#nama-periode', 'Periode Baru');
  await page.fill('#mulai', '2027-03-01');
  await ctx.setOffline(true);
  await page.click('#form-periode [type=submit]');
  await page.locator('.toast-gagal', { hasText: 'Tidak ada koneksi' }).waitFor();
  assert.equal(await page.locator('#toast').evaluate((t) => t.matches(':popover-open')), true);
  await foto('toast-gagal');
  await ctx.setOffline(false);
  await page.click('#form-periode [type=submit]');
  await page.waitForURL('**/jadwal.html?periode=*');
  await page.locator('#toast', { hasText: 'Periode dibuat, sekarang isi jadwalnya' }).waitFor();
  await page.waitForTimeout(400);
  await foto('toast');
  await page.getByRole('button', { name: 'Hilangkan pemberitahuan' }).click();
  await page.waitForFunction(() => document.getElementById('toast').textContent === '');
  assert.deepEqual(konsol, []);
  await ctx.close();
});
