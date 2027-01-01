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
    for (const [n, h, induk] of [['Periode dan Jadwal', 'jadwal', 'Jadwal'], ['Rekap', 'rekap', 'Absensi'], ['Pengguna', 'pengguna']]) {
      if (induk) await page.locator('#menu').getByRole('button', { name: induk, exact: true }).click();
      await page.locator('#menu').getByRole('link', { name: n, exact: true }).click();
      await page.waitForURL(`**/${h}.html`);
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
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.locator('#menu').getByRole('button', { name: 'Jadwal', exact: true }).waitFor();
  await page.waitForTimeout(350);
  await foto('menu-staf-hp');
  k.putus = null;
  await page.goto(`${k.SITUS}akun.html`);
  await page.getByRole('button', { name: /^Akun saya/ }).click();
  await page.locator('#akun-daftar').getByRole('button', { name: 'Keluar' }).click();
  await page.waitForURL('**/index.html*');
  await masuk('tutorsatu', 'tutorkuat1');
  await page.waitForURL('**/beranda.html');
  await page.locator('#konten').waitFor();
  assert.deepEqual(await page.locator('#menu a').allTextContents(), ['Beranda', 'Riwayat', 'Nilai', 'Pengajuan', 'Akun']);
  assert.equal(await page.getByRole('button', { name: 'Menu', exact: true }).count(), 0);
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

test('menu samping: submenu, halaman aktif, penunjuk lokasi, dan ringkas yang diingat', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('sesi');
  const menu = page.locator('#menu');
  const induk = (n) => menu.getByRole('button', { name: n, exact: true });
  const anak = (n) => menu.getByRole('link', { name: n, exact: true });
  assert.deepEqual(await menu.locator('.menu-judul').allTextContents(), ['Absensi', 'Akademik', 'Data', 'Sistem']);
  assert.equal(await induk('Absensi').getAttribute('aria-expanded'), 'true');
  assert.equal(await anak('Curhat Tutor').count(), 0); // submenu tertutup tidak terbaca dan tidak bisa difokus
  await induk('Jadwal').click();
  await anak('Curhat Tutor').click();
  await page.waitForURL('**/curhat.html');
  await page.locator('#konten').waitFor();
  assert.equal(await induk('Absensi').getAttribute('aria-expanded'), 'false', 'hanya submenu yang dibuka sendiri yang diingat');
  assert.match(await page.locator('.remah').textContent(), /^DashboardJadwalCurhat Tutor$/);

  for (const [alamat, teks] of [['pemeriksaan.html', 'Pemeriksaan Absen'], ['pemeriksaan.html?tab=izin', 'Izin dan Koreksi'], ['pengaturan.html', 'Aturan Absen'], ['pengaturan.html?bagian=jam', 'Jam Pelajaran'], ['log.html?tab=perubahan', 'Perubahan Data'], ['log.html', 'WhatsApp']]) {
    await page.goto(k.SITUS + alamat);
    await page.locator('#konten').waitFor();
    assert.deepEqual(await menu.locator('[aria-current]').allTextContents(), [teks], alamat);
  }

  const garis = page.getByRole('button', { name: 'Menu', exact: true });
  const lebar = () => page.locator('.kepala').evaluate((e) => Math.round(e.getBoundingClientRect().width));
  await garis.click();
  await page.waitForTimeout(350);
  assert.equal(await lebar(), 80);
  assert.equal(await menu.locator('.submenu').first().isVisible(), false);
  await foto('menu-ringkas');
  await page.goto(`${k.SITUS}rekap.html`);
  await page.locator('#konten').waitFor();
  assert.equal(await lebar(), 80);
  await induk('Jadwal').click(); // submenu perlu tempat, jadi menunya melebar lagi
  await anak('Curhat Tutor').waitFor();
  await page.waitForTimeout(350);
  assert.equal(await lebar(), 272);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('laci menu di HP: fokus masuk, Escape menutup, dan isi halaman tidak bisa disentuh', async () => {
  const { ctx, page, konsol } = await k.bukaStaf('sesi', 375);
  const garis = page.getByRole('button', { name: 'Menu', exact: true });
  await garis.click();
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Tutup menu');
  assert.equal(await page.evaluate(() => document.querySelector('main').inert), true);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  assert.equal(await page.isVisible('#menu'), false);
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Menu');
  await garis.click();
  await page.mouse.click(360, 400);
  await page.waitForTimeout(350);
  assert.equal(await page.isVisible('#menu'), false);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('posisi gulir menu samping tetap saat pindah halaman, dan menu aktif selalu terlihat', async () => {
  const { ctx, page, konsol } = await k.bukaStaf('pengaturan');
  await page.setViewportSize({ width: 1280, height: 520 });
  const gulir = () => page.locator('.kepala').evaluate((e) => Math.round(e.scrollTop));
  const terlihat = () => page.locator('#menu [aria-current]').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  await page.locator('.kepala').evaluate((e) => { e.scrollTop = e.scrollHeight; });
  const awal = await gulir();
  assert.ok(awal > 50, 'menu harus lebih tinggi dari layar');
  for (const n of ['Program', 'Logo', 'Jam Pelajaran']) {
    await page.locator('#menu').getByRole('link', { name: n, exact: true }).click();
    await page.waitForURL(/bagian=/);
    await page.locator('h1', { hasText: n }).waitFor();
    assert.equal(await gulir(), awal, n);
    assert.equal(await terlihat(), true, n);
  }
  await page.evaluate(() => sessionStorage.removeItem('ontime-teacher-gulir'));
  await page.locator('.kepala').evaluate((e) => { e.scrollTop = 0; });
  await page.goto(`${k.SITUS}log.html`); // dibuka dari tautan lain: menu digulir sampai yang aktif terlihat
  await page.locator('#konten').waitFor();
  assert.equal(await terlihat(), true);
  assert.deepEqual(konsol, []);
  await ctx.close();
});
