// Menguji alur masuk di Chrome dengan server Supabase TIRUAN. Bukan pengganti uji di staging.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { keTiruan, layani } from '../server.js';
import { bukaChrome } from './peramban.js';

const SITUS = 'http://localhost:5599/ontime-teacher/';
const API = 'https://tiruan.supabase.co';
const FOTO = process.env.FOTO; // folder tangkapan layar, opsional
let server, browser, peladen;

before(async () => {
  server = await layani(5599, '/ontime-teacher', keTiruan);
  ({ browser, peladen } = await bukaChrome());
});
after(async () => { server?.close(); server?.closeAllConnections(); await peladen?.kill(); });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function buka({ profil = {}, aturan = {}, konteks = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, ...konteks });
  const page = await ctx.newPage();
  ctx.setDefaultTimeout(5000);
  const catatan = { konsol: [], email: [] };
  const server = {
    password: 'sementara1', putus: false, nonaktif: false, ...aturan,
    profil: { id: '00000000-0000-4000-8000-000000000011', full_name: 'Tutor Contoh', username: 'Mr. Contoh', wa_number: '628120000001', role: 'tutor', must_change_password: false, privacy_ack_at: '2027-01-01T00:00:00Z', ...profil },
  };
  page.on('console', (m) => { if (m.type() === 'error') catatan.konsol.push(m.text()); });
  page.on('pageerror', (e) => catatan.konsol.push(String(e)));
  await ctx.route(`${API}/**`, async (r) => {
    const req = r.request(), jalur = new URL(req.url()).pathname;
    const jawab = (status, isi) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: isi === undefined ? '' : JSON.stringify(isi) });
    if (req.method() === 'OPTIONS') return jawab(200, {});
    if (server.putus) return r.abort();
    if (jalur === '/auth/v1/token') {
      const { email, password } = req.postDataJSON();
      catatan.email.push(email);
      if (password !== server.password) return jawab(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      const exp = Math.floor(Date.now() / 1000) + 3600;
      return jawab(200, { access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: server.profil.id, exp })}.eA`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: { id: server.profil.id, email, aud: 'authenticated' } });
    }
    if (jalur === '/auth/v1/logout') return jawab(204);
    if (jalur === '/rest/v1/profiles') return jawab(200, server.nonaktif ? [] : [server.profil]);
    if (['/rest/v1/rpc/list_my_sessions', '/rest/v1/session_details', '/rest/v1/attendance', '/rest/v1/requests', '/rest/v1/branding'].includes(jalur)) return jawab(200, []);
    if (jalur === '/rest/v1/rpc/acknowledge_privacy') { server.profil.privacy_ack_at = '2027-01-04T00:00:00Z'; return jawab(200, null); }
    if (jalur === '/functions/v1/change-password') {
      const b = req.postDataJSON();
      if (b.currentPassword !== server.password) return jawab(400, { ok: false, data: null, error: { code: 'WRONG_PASSWORD' } });
      server.password = b.newPassword;
      server.profil.must_change_password = false;
      return jawab(200, { ok: true, data: {}, error: null });
    }
    return jawab(404, { message: `tidak ditiru: ${jalur}` });
  });
  const masuk = async (u = 'mr.  CONTOH', p = 'sementara1') => {
    await page.fill('#username', u);
    await page.fill('#password', p);
    await page.click('button[type=submit]');
  };
  const foto = (nama) => FOTO && page.screenshot({ path: `${FOTO}/${nama}.png`, fullPage: true });
  await page.goto(SITUS);
  return { ctx, page, server, catatan, masuk, foto };
}

test('isian kosong dan password salah', async () => {
  const { ctx, page, catatan, masuk, foto } = await buka();
  await foto('masuk-hp');
  await page.click('button[type=submit]');
  assert.equal(await page.textContent('#salah-username'), 'Isi username.');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'username');
  await masuk(undefined, 'salah');
  await page.getByText('Username atau password salah.').waitFor();
  assert.equal(catatan.email[0], 'mr._contoh@ontime-teacher.invalid');
  assert.equal(await page.inputValue('#username'), 'mr.  CONTOH');
  await foto('masuk-salah');
  await ctx.close();
});

test('koneksi putus lalu berhasil', async () => {
  const { ctx, page, server, masuk } = await buka();
  server.putus = true;
  await masuk();
  await page.getByText('Tidak bisa terhubung').waitFor();
  server.putus = false;
  await page.click('button[type=submit]');
  await page.waitForURL('**/beranda.html');
  await ctx.close();
});

test('login pertama: password, privasi, lalu beranda', async () => {
  const { ctx, page, catatan, masuk, foto } = await buka({ profil: { must_change_password: true, privacy_ack_at: null } });
  await masuk();
  await page.waitForURL('**/akun.html');
  await page.getByRole('heading', { name: 'Buat password baru' }).waitFor();
  assert.equal(await page.isVisible('#menu'), false);
  await foto('wajib-ganti');
  await page.goto(`${SITUS}beranda.html`);
  await page.waitForURL('**/akun.html');
  await page.fill('#lama', 'keliru123');
  await page.fill('#baru', 'rahasiabaru');
  await page.fill('#ulang', 'rahasiabaru');
  await page.click('#form-password button');
  await page.getByText('Password lama salah.').waitFor();
  await page.fill('#lama', 'sementara1');
  await page.click('#form-password button');
  await page.getByRole('button', { name: 'Saya mengerti' }).waitFor();
  await foto('privasi');
  await page.getByRole('button', { name: 'Saya mengerti' }).click();
  await page.waitForURL('**/beranda.html');
  await page.getByText('Halo, Tutor Contoh').waitFor();
  await foto('beranda');
  assert.deepEqual(catatan.konsol.filter((k) => !/status of 400/.test(k)), []);
  await ctx.close();
});

test('peran salah diarahkan ke berandanya sendiri', async () => {
  const { ctx, page, masuk } = await buka();
  await masuk();
  await page.waitForURL('**/beranda.html');
  await page.goto(`${SITUS}dasbor.html`);
  await page.waitForURL('**/beranda.html');
  await ctx.close();
});

test('tanpa login dan akun dinonaktifkan', async () => {
  const { ctx, page, server, masuk } = await buka();
  await page.goto(`${SITUS}akun.html`);
  await page.waitForURL('**/index.html?alasan=sesi');
  await masuk();
  await page.waitForURL('**/beranda.html');
  await page.getByText('Halo, Tutor Contoh').waitFor(); // pemuatan pertama harus selesai dulu
  server.nonaktif = true;
  await page.reload();
  await page.getByText('Akun tidak aktif').waitFor();
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((x) => x !== 'ontime-teacher-logo')), []); // logo bukan data pengguna
  await ctx.close();
});

test('mode gelap tersimpan dan keluar di semua tab', async () => {
  const { ctx, page, catatan, masuk, foto } = await buka({ profil: { role: 'staff_akademik', full_name: 'Staf Contoh' }, konteks: { viewport: { width: 1200, height: 800 } } });
  await masuk();
  await page.waitForURL('**/dasbor.html');
  await page.goto(`${SITUS}akun.html`);
  await page.getByRole('heading', { name: 'Profil' }).waitFor();
  await foto('akun-terang');
  await page.selectOption('#tema', 'gelap');
  await page.reload();
  await page.getByRole('heading', { name: 'Profil' }).waitFor();
  assert.equal(await page.getAttribute('html', 'data-tema'), 'gelap');
  await foto('akun-gelap');
  const tab = await ctx.newPage();
  await tab.goto(`${SITUS}dasbor.html`);
  await tab.getByText('Halo, Staf Contoh').waitFor();
  await page.click('#keluar');
  await page.waitForURL('**/index.html');
  await tab.waitForURL('**/index.html');
  assert.deepEqual(catatan.konsol, []);
  await ctx.close();
});

test('tidak ada gulir ke samping pada lebar 360 piksel', async () => {
  const { ctx, page, masuk } = await buka();
  await masuk();
  await page.waitForURL('**/beranda.html');
  for (const h of ['beranda', 'akun', '404']) {
    await page.goto(`${SITUS}${h}.html`);
    await page.locator('h1').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), h);
  }
  await ctx.close();
});

const HP = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};
const PASANG = 'Pasang aplikasi di HP';

test('pasang aplikasi: petunjuk sesuai HP, dan tidak tampil di komputer atau bila sudah terpasang', async () => {
  for (const [hp, ada, tidak] of [['iphone', 'Bagikan', 'titik tiga di kanan atas'], ['android', 'titik tiga di kanan atas', 'Bagikan']]) {
    const { ctx, page, catatan, foto } = await buka({ konteks: { userAgent: HP[hp] } });
    await page.waitForTimeout(500);
    await foto(`pasang-${hp}-tombol`);
    await page.getByRole('button', { name: PASANG }).click();
    const kotak = page.locator('#dialog-pasang');
    await kotak.getByText(ada).first().waitFor();
    assert.ok(!(await kotak.innerText()).includes(tidak), hp);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.waitForTimeout(300);
    await foto(`pasang-${hp}`);
    await page.getByRole('button', { name: 'Mengerti' }).click();
    assert.equal(await kotak.isVisible(), false);
    assert.deepEqual(catatan.konsol, []);
    await ctx.close();
  }
  const pc = await buka();
  assert.equal(await pc.page.isVisible('#pasang'), false);
  await pc.ctx.close();
  const terpasang = await buka({ konteks: { userAgent: HP.iphone } });
  await terpasang.page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await terpasang.page.reload();
  assert.equal(await terpasang.page.isVisible('#pasang'), false);
  await terpasang.ctx.close();
});

test('pasang aplikasi di Android: memakai tawaran Chrome, sekali, lalu tombolnya hilang setelah terpasang', async () => {
  const { ctx, page } = await buka({ konteks: { userAgent: HP.android } });
  await page.evaluate(() => {
    window.__minta = 0;
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { window.__minta += 1; };
    window.dispatchEvent(e);
    window.__ditahan = e.defaultPrevented;
  });
  const tombol = page.getByRole('button', { name: PASANG });
  await tombol.click();
  assert.deepEqual(await page.evaluate(() => [window.__minta, window.__ditahan, document.getElementById('dialog-pasang').open]), [1, true, false]);
  await tombol.click(); // tawaran ditolak: petunjuk manual
  assert.equal(await page.isVisible('#dialog-pasang'), true);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await page.getByText('Aplikasi terpasang.').waitFor();
  assert.equal(await page.isVisible('#pasang'), false);
  assert.equal(await page.isVisible('#dialog-pasang'), false);
  await ctx.close();
});
