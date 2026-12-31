// PG-004 di Chrome dengan database dari migrasi (TC-020 sampai TC-026, sebagian TC-052).
// Kamera ditiru dengan video berisi QR sungguhan. Kamera, GPS, dan izin di HP asli tetap harus dicoba langsung.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkanPeramban } from './peramban.js';

const T = '2027-01-12';
const wita = (jam) => new Date(`${T}T${jam}+08:00`);
const GEDUNG = { latitude: -5.1, longitude: 119.5 };
let tutor;
const k = siapkanPeramban(5593, async (x) => {
  const db = x.s.u.admin;
  await x.s.u.jam('2027-01-11T00:00:00+08:00');
  tutor = await x.s.buatAkun('tutorsatu', 'Tutor Satu');
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-31') returning id`);
  for (const [jam, mapel] of [['I', 'Grammar'], ['II', 'Writing']]) {
    await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
      select $1, l.id, r.id, $2, $3 from lesson_slots l, rooms r where l.name = $4 and r.name = 'Ruang 1'`, [p, tutor, mapel, jam]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select activate_period($1)', [p]);
});
const db = (sql, p) => k.s.u.admin(sql, p);
const kosongkan = async () => { await db('delete from attendance'); await db('delete from storage.objects'); };
const kode = async (ruang) => (await db('select q.code from room_qr_codes q join rooms r on r.id = q.room_id where r.name = $1', [ruang]))[0].code;

/** Kamera tiruan: menampilkan isi window.__qr (kamera belakang) atau wajah sederhana (kamera depan). */
function kameraTiruan() {
  const w = window;
  w.__kamera = { minta: [], aktif: 0, tolak: null };
  navigator.mediaDevices.getUserMedia = async ({ video }) => {
    const arah = video.facingMode.ideal;
    w.__kamera.minta.push(arah);
    if (w.__kamera.tolak) throw new DOMException('x', w.__kamera.tolak);
    const c = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const g = c.getContext('2d');
    const gambar = () => {
      g.fillStyle = arah === 'user' ? '#d9b38c' : '#888';
      g.fillRect(0, 0, 640, 480);
      if (arah === 'user') { g.fillStyle = '#333'; g.fillRect(240, 180, 30, 30); g.fillRect(370, 180, 30, 30); g.fillRect(260, 320, 120, 15); }
      else if (w.__qr) g.drawImage(w.__qr, 170, 90, 300, 300);
    };
    gambar();
    const jeda = setInterval(gambar, 60);
    const aliran = c.captureStream(15);
    w.__kamera.aktif += 1;
    const [trek] = aliran.getTracks();
    const asli = trek.stop.bind(trek);
    trek.stop = () => { if (trek.readyState === 'live') w.__kamera.aktif -= 1; clearInterval(jeda); asli(); };
    return aliran;
  };
}
const aktif = (page) => page.evaluate(() => window.__kamera.aktif);
async function tunjukkan(page, isi) {
  await page.evaluate(async (teks) => {
    if (!teks) { window.__qr = null; return; }
    const { default: qrcode } = await import('./js/vendor/qrcode-generator.js');
    const q = qrcode(0, 'M');
    q.addData(teks);
    q.make();
    const img = new Image();
    img.src = q.createDataURL(6, 24);
    await img.decode();
    window.__qr = img;
  }, isi);
}

async function buka(jam, { lokasi = GEDUNG, izin = ['geolocation'] } = {}) {
  await k.s.u.jam(wita(jam).toISOString());
  k.s.kini = +wita(jam);
  const b = await k.buka(360, { permissions: izin, ...(lokasi ? { geolocation: { ...lokasi, accuracy: 10 } } : {}) });
  await b.ctx.addInitScript(kameraTiruan);
  await b.page.clock.install({ time: wita(jam) });
  await b.masuk('tutorsatu', 'tutorkuat1');
  await b.page.waitForURL('**/beranda.html');
  await b.page.locator('#isi').waitFor();
  return b;
}
async function pindai(page, isi) {
  await page.goto(`${k.SITUS}absen.html`);
  await page.click('#mulai');
  await page.getByText('Arahkan kamera').waitFor();
  await page.getByText('Lokasi terbaca.').or(page.getByText('Izin lokasi ditolak')).waitFor();
  await tunjukkan(page, isi);
}

test('absen pertama: dari beranda, pindai, selfie, lalu hasil; sesi kedua tanpa selfie', async () => {
  const { ctx, page, konsol, foto } = await buka('07:56:10');
  await page.click('#absen');
  await page.waitForURL('**/absen.html');
  await page.click('#mulai');
  await page.getByText('Arahkan kamera').waitFor();
  await page.getByText('Lokasi terbaca.').waitFor();
  await tunjukkan(page, 'https://contoh.id');
  await page.getByText('Ini bukan QR ruangan').waitFor();
  await foto('absen-pindai');
  await tunjukkan(page, `OTT1:${await kode('Ruang 1')}`);
  await page.getByRole('heading', { name: 'Ambil selfie' }).waitFor();
  assert.match(await page.textContent('#selfie-absen'), /07\.56/);
  assert.match(await page.textContent('#sisa'), /^Sisa waktu [45]\.\d\d$/);
  await page.waitForFunction(() => !document.getElementById('ambil').disabled);
  assert.deepEqual(await page.evaluate(() => window.__kamera.minta), ['environment', 'user']);
  assert.equal(await aktif(page), 1);
  await page.click('#ambil');
  await page.locator('#kirim-foto').waitFor();
  assert.equal(await aktif(page), 0);
  await foto('absen-selfie');
  await page.click('#ulangi-foto');
  await page.waitForFunction(() => !document.getElementById('ambil').disabled);
  await page.click('#ambil');
  await page.click('#kirim-foto');
  await page.getByRole('heading', { name: 'Absen berhasil' }).waitFor();
  assert.equal(await page.textContent('#hasil-status'), 'Tepat Waktu');
  assert.equal(await page.textContent('#hasil-jam'), '07.56');
  assert.equal(await page.textContent('#hasil-lokasi'), 'Di dalam area, 0 m');
  assert.equal(await page.isVisible('#hasil-cek'), false);
  await foto('absen-hasil');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const [a] = await db('select id, status, review_status, selfie_path from attendance');
  assert.deepEqual(a, { id: a.id, status: 'tepat_waktu', review_status: 'tidak_perlu', selfie_path: `${tutor}/selfie/${a.id}.jpg` });
  assert.deepEqual([...k.s.foto.isi.subarray(0, 2)], [0xff, 0xd8]); // benar-benar JPEG
  assert.ok(k.s.foto.isi.length > 1000 && k.s.foto.isi.length <= 307200);

  // Pindai ulang: catatan pertama tidak berubah
  await pindai(page, `OTT1:${await kode('Ruang 1')}`);
  await page.getByRole('heading', { name: 'Sudah tercatat' }).waitFor();
  assert.equal((await db('select count(*)::int n from attendance'))[0].n, 1);
  await k.s.u.jam(wita('09:33:00').toISOString());
  await pindai(page, `OTT1:${await kode('Ruang 1')}`);
  await page.getByRole('heading', { name: 'Absen berhasil' }).waitFor();
  assert.equal(await page.textContent('#hasil-telat'), 'Terlambat 3 menit');
  assert.equal(await aktif(page), 0);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('ditolak: terlalu awal, ruangan salah, QR lama, tidak ada kelas', async () => {
  await kosongkan();
  const { ctx, page, konsol, foto } = await buka('07:44:59');
  await pindai(page, `OTT1:${await kode('Ruang 1')}`);
  await page.getByText('Absen dibuka pukul 07.45.').waitFor();
  await k.s.u.jam(wita('07:50:00').toISOString());
  await page.click('#coba-lagi');
  await page.getByText('Arahkan kamera').waitFor();
  await tunjukkan(page, `OTT1:${await kode('Ruang 2')}`);
  await page.getByText('Ruangan salah. Kelas Anda di Ruang 1, Gedung Contoh A.').waitFor();
  await foto('absen-salah');
  await pindai(page, 'OTT1:kodelama');
  await page.getByText('QR tidak dikenal atau sudah diganti').waitFor();
  await k.s.u.jam(wita('20:00:00').toISOString());
  await pindai(page, `OTT1:${await kode('Ruang 1')}`);
  await page.getByRole('heading', { name: 'Belum ada kelas yang bisa diabsen' }).waitFor();
  assert.equal((await db('select count(*)::int n from attendance'))[0].n, 0);
  assert.equal(await aktif(page), 0);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('koneksi putus: tidak pernah tampil berhasil, Coba Lagi tidak membuat absen kedua', async () => {
  await kosongkan();
  const { ctx, page, konsol } = await buka('08:04:00', { lokasi: { latitude: -5.11, longitude: 119.5 } });
  // Permintaan sampai ke server, tetapi jawabannya hilang
  let hilang = true;
  const asli = k.s.layani;
  k.s.layani = async (url, opsi) => {
    const j = await asli(url, opsi);
    if (hilang && url.includes('/rpc/check_in')) { hilang = false; k.putus = null; return Promise.resolve(new Response('', { status: 599 })); }
    return j;
  };
  await pindai(page, `OTT1:${await kode('Ruang 1')}`);
  await page.getByRole('heading', { name: 'Absen belum terkirim' }).waitFor();
  assert.equal((await db('select count(*)::int n from attendance'))[0].n, 1);
  k.putus = '/rpc/check_in';
  await page.click('#coba-lagi');
  await page.getByText('Tidak bisa terhubung').waitFor();
  k.putus = null;
  await page.click('#coba-lagi');
  await page.getByRole('heading', { name: 'Ambil selfie' }).waitFor();
  assert.equal((await db('select count(*)::int n from attendance'))[0].n, 1);

  // Selfie: foto sampai, pencatatannya terputus, lalu diulang
  await page.waitForFunction(() => !document.getElementById('ambil').disabled);
  await page.click('#ambil');
  k.putus = '/rpc/attach_selfie';
  await page.click('#kirim-foto');
  await page.locator('#pesan-selfie', { hasText: 'Tidak bisa terhubung' }).waitFor();
  k.putus = null;
  await page.click('#kirim-foto');
  await page.locator('[data-layar=hasil]').waitFor();
  assert.equal(await page.textContent('#hasil-status'), 'Terlambat');
  assert.match(await page.textContent('#hasil-lokasi'), /Di luar area, 1,1 km/);
  assert.match(await page.textContent('#hasil-cek'), /perlu dicek Staff Akademik karena lokasi di luar area/);
  assert.ok((await db('select selfie_path from attendance'))[0].selfie_path);
  k.s.layani = asli;
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('izin lokasi ditolak, kamera ditolak, aplikasi ditinggalkan, dan selfie lewat batas', async () => {
  await kosongkan();
  const { ctx, page, konsol, foto } = await buka('07:58:00', { lokasi: null, izin: [] });
  await page.goto(`${k.SITUS}absen.html`);
  await page.evaluate(() => { window.__kamera.tolak = 'NotAllowedError'; });
  await page.click('#mulai');
  await page.getByText('Izin kamera ditolak').waitFor();
  assert.equal(await page.isVisible('#gagal-izin'), true);
  await foto('absen-izin');
  await page.evaluate(() => { window.__kamera.tolak = null; });
  await page.click('#coba-lagi');
  await page.getByText('Arahkan kamera').waitFor();
  const sembunyi = (ya) => page.evaluate((x) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: x });
    document.dispatchEvent(new Event('visibilitychange'));
  }, ya);
  await sembunyi(true);
  assert.equal(await aktif(page), 0);
  await sembunyi(false);
  await page.getByText('sempat ditinggalkan').first().waitFor();

  await pindai(page, `OTT1:${await kode('Ruang 1')}`);
  await page.getByRole('heading', { name: 'Ambil selfie' }).waitFor();
  await page.waitForFunction(() => !document.getElementById('ambil').disabled);
  await sembunyi(true);
  assert.equal(await aktif(page), 0);
  await sembunyi(false);
  await page.click('#nyalakan');
  await page.waitForFunction(() => !document.getElementById('ambil').disabled);
  await page.clock.runFor(5 * 60_000 + 2000);
  await page.getByText('Batas waktu selfie sudah lewat.').waitFor();
  assert.match(await page.textContent('#hasil-cek'), /lokasi tidak terbaca dan selfie tidak terkirim/);
  assert.equal(await aktif(page), 0);
  const [a] = await db('select gps, review_status, selfie_path from attendance');
  assert.deepEqual(a, { gps: 'tidak_terbaca', review_status: 'perlu_dicek', selfie_path: null });
  assert.deepEqual(konsol, []);
  await ctx.close();
});
