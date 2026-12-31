// send-whatsapp: kode asli + aturan antrean dari migrasi; Fonnte ditiru sesuai dokumentasinya (TC-029).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buatHandlerCron } from '../../supabase/functions/_shared/cron.ts';
import { kirimAntrean, pengirimFonnte } from '../../supabase/functions/_shared/wa.ts';
import { tiruanSupabase } from '../tiruan-supabase.js';

const s = await tiruanSupabase({ asal: ['http://localhost'] });
const staf = await s.adminPertama();
const log = [];
console.error = (...a) => log.push(a.join(' '));
const db = s.u.admin;
let n = 0;
const antre = (jumlah = 1) => db(`insert into whatsapp_logs (type, recipient_id, dedupe_key, body, expires_at)
  select 'belum_absen', $1, 'uji:' || $2 || ':' || i, 'Pesan rahasia ' || i, uji.now() + interval '1 hour' from generate_series(1, $3::int) i`, [staf, String(n += 1), jumlah]);
const kosongkan = () => db('delete from whatsapp_logs');
const status = async () => Object.fromEntries((await db('select status, count(*)::int n from whatsapp_logs group by 1')).map((r) => [r.status, r.n]));
const jawab = (isi, st = 200) => async () => new Response(typeof isi === 'string' ? isi : JSON.stringify(isi), { status: st });
const SUKSES = { detail: 'success! message in queue', id: ['80367170'], process: 'pending', requestid: 1, status: true, target: ['628110000001'] };

test('pesan dikirim dengan format Fonnte dan dicatat terkirim', async () => {
  await antre();
  const minta = [];
  const kirim = pengirimFonnte({ token: 'TOKENUJI', ambil: async (url, o) => { minta.push([url, o]); return jawab(SUKSES)(); } });
  assert.deepEqual(await kirimAntrean(s.layanan, kirim), { sent: 1, failed: 0 });
  const [[url, o]] = minta;
  assert.equal(url, 'https://api.fonnte.com/send');
  assert.equal(o.headers.Authorization, 'TOKENUJI');
  assert.deepEqual(Object.fromEntries(o.body), { target: '628110000001', message: 'Pesan rahasia 1', countryCode: '62' });
  const [r] = await db('select status, provider_id, attempts, last_error, sent_at is not null as ada from whatsapp_logs');
  assert.deepEqual(r, { status: 'terkirim', provider_id: '80367170', attempts: 1, last_error: null, ada: true });
  assert.deepEqual(await kirimAntrean(s.layanan, kirim), { sent: 0, failed: 0 }); // tidak ganda
});

test('jawaban gagal: HTTP 200 dengan status salah, error HTTP, bukan JSON, batas waktu, dan putus', async () => {
  const hasil = async (ambil, batasMs) => (await pengirimFonnte({ token: 'x', ambil, batasMs })({ id: '1', target: '62811', body: 'x' })).error;
  assert.equal(await hasil(jawab({ Status: false, reason: 'token invalid' })), 'token invalid');
  assert.equal(await hasil(jawab({ status: false, reason: 'target 6281234567890 invalid' })), 'target *** invalid');
  assert.equal(await hasil(jawab({ status: 'true' })), 'JAWABAN_TIDAK_DIKENAL');
  assert.equal(await hasil(jawab('<html>', 502)), 'HTTP_502');
  assert.equal(await hasil(jawab({ status: true }, 500)), 'HTTP_500');
  assert.equal(await hasil(async () => { throw new TypeError('fetch failed'); }), 'TIDAK_TERHUBUNG');
  assert.equal(await hasil((_, { signal }) => new Promise((_ok, no) => { const h = setInterval(() => {}, 5); signal.onabort = () => { clearInterval(h); no(signal.reason); }; }), 20), 'BATAS_WAKTU');
});

test('TC-029: gagal terus berhenti setelah tiga percobaan', async () => {
  await kosongkan();
  await antre();
  const kirim = pengirimFonnte({ token: 'x', ambil: jawab({ status: false, reason: 'device disconnected' }) });
  for (const x of [1, 2, 3]) {
    assert.deepEqual(await kirimAntrean(s.layanan, kirim), { sent: 0, failed: 1 }, `percobaan ${x}`);
    assert.deepEqual(await kirimAntrean(s.layanan, kirim), { sent: 0, failed: 0 }); // menunggu jeda dulu
    await db(`update whatsapp_logs set next_attempt_at = uji.now() where status = 'antre'`);
  }
  const [r] = await db('select status, attempts, last_error from whatsapp_logs');
  assert.deepEqual(r, { status: 'gagal', attempts: 3, last_error: 'device disconnected' });
});

test('daftar nomor uji: nomor lain tidak pernah dihubungi', async () => {
  await kosongkan();
  await antre();
  let dipanggil = 0;
  const ambil = async () => { dipanggil += 1; return jawab(SUKSES)(); };
  await kirimAntrean(s.layanan, pengirimFonnte({ token: 'x', hanyaKe: ['628999'], ambil }));
  assert.equal(dipanggil, 0);
  assert.equal((await db('select last_error e from whatsapp_logs'))[0].e, 'NOMOR_DI_LUAR_DAFTAR_UJI');
  await db('update whatsapp_logs set next_attempt_at = uji.now()');
  await kirimAntrean(s.layanan, pengirimFonnte({ token: 'x', hanyaKe: ['628999', '628110000001'], ambil }));
  assert.equal(dipanggil, 1);
});

test('banyak pesan: berhenti di batas waktu tanpa menghanguskan sisanya', async () => {
  await kosongkan();
  await antre(23);
  let kini = 0;
  const lambat = async () => { kini += 3000; return { ok: true, providerId: '1', error: null }; }; // tiap 5 pesan menambah 15 detik
  assert.deepEqual(await kirimAntrean(s.layanan, lambat, { jam: () => kini }), { sent: 15, failed: 0 });
  assert.deepEqual(await status(), { terkirim: 15, antre: 8 });
  await kirimAntrean(s.layanan, lambat);
  assert.deepEqual(await status(), { terkirim: 23 });
});

test('hanya Cron dengan rahasia yang benar yang diterima', async () => {
  let kerja = 0;
  const h = buatHandlerCron({ nama: 'uji', rahasia: 'rahasia-cron', kerja: async () => { kerja += 1; return { sent: 0, failed: 0 }; } });
  const minta = (kepala, method = 'POST') => h(new Request('https://x.test/', { method, headers: kepala }));
  for (const k of [{}, { 'x-cron-secret': '' }, { 'x-cron-secret': 'salah' }, { authorization: 'Bearer rahasia-cron' }]) assert.equal((await minta(k)).status, 401);
  assert.equal(kerja, 0);
  assert.equal((await minta({ 'x-cron-secret': 'rahasia-cron' }, 'GET')).status, 400);
  const r = await minta({ 'x-cron-secret': 'rahasia-cron', origin: 'http://localhost' });
  assert.deepEqual([r.status, await r.json(), r.headers.get('access-control-allow-origin')], [200, { ok: true, data: { sent: 0, failed: 0 }, error: null }, null]);
  const kosong = buatHandlerCron({ nama: 'uji', rahasia: '', kerja: async () => ({}) });
  assert.equal((await kosong(new Request('https://x.test/', { method: 'POST' }))).status, 401);
  assert.doesNotMatch(log.join(), /rahasia|6281/i);
});
