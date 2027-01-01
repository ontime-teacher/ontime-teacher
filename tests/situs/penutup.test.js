// Semua halaman dalam bentuk yang diterbitkan: aset, mode gelap, sesi habis, dan offline (TC-001, TC-040, TC-050, TC-051).
import test from 'node:test';
import assert from 'node:assert/strict';
import { versikan } from '../../skrip/versi.js';
import { siapkanPeramban } from './peramban.js';

const KINI = new Date('2027-01-12T10:00:00+08:00');
const k = siapkanPeramban(5588, async (x) => {
  const db = x.s.u.admin;
  await x.s.u.jam('2027-01-11T00:00:00+08:00');
  const a = await x.s.buatAkun('tutorsatu', 'Tutor Satu'), b = await x.s.buatAkun('tutordua', 'Tutor Dua');
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-31') returning id`);
  for (const [jam, t] of [['I', a], ['II', a], ['IV', a], ['V', a], ['VI', b]]) {
    await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
      select $1, l.id, r.id, $2, 'Grammar' from lesson_slots l, rooms r where l.name = $3 and r.name = 'Ruang 1'`, [p, t, jam]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select activate_period($1)', [p]);
  await x.s.u.jam(KINI.toISOString());
  await db('select private.run_status_tasks()');
  const s = await db(`select id, starts_at from class_sessions where session_date = '2027-01-12' order by starts_at`);
  await db(`delete from attendance where session_id = any ($1)`, [s.map((r) => r.id)]);
  await db(`insert into attendance (session_id, tutor_id, status, checked_in_at, late_minutes, review_status, review_reasons) values ($1,$2,'terlambat',$3,5,'perlu_dicek','{selfie_tidak_ada}')`, [s[0].id, a, s[0].starts_at]);
  await db(`insert into attendance (session_id, tutor_id, status) values ($1,$2,'sakit')`, [s[2].id, a]);
  await x.s.u.sebagai(x.idAdmin, `select cancel_sessions(p_reason => 'Libur', p_session_ids => array[$1::uuid])`, [s[3].id]);
  await db(`insert into requests (tutor_id, type, status, date_from, date_to, reason) values ($1,'izin','menunggu','2027-01-18','2027-01-19','Acara keluarga'), ($1,'izin','ditolak','2027-01-20','2027-01-20','Acara lain')`, [a]);
  await db(`insert into whatsapp_logs (type, recipient_id, dedupe_key, body, status, attempts, last_error, expires_at) values ('pengingat',$1,'a','x','gagal',3,'x',uji.now()), ('pengingat',$1,'b','x','terkirim',1,null,uji.now())`, [a]);
}, (teks) => versikan(teks, 'uji1234'));

async function buka(user, lebar = 360, konteks = {}) {
  k.s.kini = +KINI;
  const b = await k.buka(lebar, konteks);
  await b.page.clock.install({ time: KINI });
  await b.masuk(user, user === 'admin' ? 'adminkuat1' : 'tutorkuat1');
  await b.page.waitForURL(/(dasbor|beranda)\.html/);
  return b;
}

/** Rasio kontras tiap teks yang terlihat, dihitung dari warna yang benar-benar dipakai browser. */
function teksKurangKontras() {
  const kanvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const angka = (w) => { // lewat canvas, karena color-mix() tidak ditulis browser sebagai rgb()
    kanvas.clearRect(0, 0, 1, 1); kanvas.fillStyle = w; kanvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = kanvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const campur = (a, b, t) => a.map((x, i) => x * t + b[i] * (1 - t));
  const lum = (c) => { const [r, g, b] = c.map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const dasar = (el) => {
    const lapis = [];
    for (let e = el; e; e = e.parentElement) { const w = angka(getComputedStyle(e).backgroundColor); if (w[3]) lapis.push(w); if (w[3] === 1) break; }
    return lapis.reverse().reduce((b, w) => campur(w.slice(0, 3), b, w[3]), [255, 255, 255]);
  };
  const buruk = [];
  let n = 0;
  const jalan = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (jalan.nextNode()) {
    const el = jalan.currentNode.parentElement;
    if (!jalan.currentNode.data.trim() || !el.checkVisibility({ opacityProperty: true }) || el.closest(':disabled, option, [aria-busy=true]')) continue;
    const g = getComputedStyle(el), latar = dasar(el);
    let redup = 1;
    for (let e = el; e; e = e.parentElement) redup *= Number(getComputedStyle(e).opacity);
    const w = angka(g.color);
    const [x, y] = [lum(campur(w.slice(0, 3), latar, w[3] * redup)), lum(latar)].sort((p, q) => q - p);
    const ukuran = parseFloat(g.fontSize), besar = ukuran >= 24 || (ukuran >= 18.66 && Number(g.fontWeight) >= 700);
    const rasio = (x + 0.05) / (y + 0.05);
    n += 1;
    if (rasio < (besar ? 3 : 4.5)) buruk.push(`${jalan.currentNode.data.trim().slice(0, 40)} ${rasio.toFixed(2)}`);
  }
  return { n, buruk };
}

const HALAMAN = {
  admin: ['dasbor', 'pemeriksaan', 'pemeriksaan.html?tab=izin', 'sesi', 'jadwal', 'curhat', 'rekap', 'pengguna', 'ruangan', 'pengaturan', 'pengaturan.html?bagian=jam', 'pengaturan.html?bagian=program', 'pengaturan.html?bagian=logo', 'log', 'log.html?tab=perubahan', 'akun'],
  tutorsatu: ['beranda', 'absen', 'riwayat', 'pengajuan', 'pengajuan.html?jenis=sakit', 'akun', '404'],
};
for (const [user, daftar] of Object.entries(HALAMAN)) {
  for (const tema of ['dark', 'light']) {
    test(`TC-040, TC-050: semua halaman ${user}, tema ${tema}`, async () => {
      const { ctx, page, konsol, foto } = await buka(user, tema === 'dark' ? 360 : 1280, { colorScheme: tema });
      const minta = [], rusak = [];
      page.on('request', (r) => { if (/\.(js|css)(\?|$)/.test(r.url())) minta.push(r.url()); });
      page.on('response', (r) => { if (r.status() >= 400) rusak.push(`${r.status()} ${r.url()}`); });
      for (const h of daftar) {
        await page.goto(k.SITUS + (h.includes('.') ? h : `${h}.html`));
        await page.locator('h1').filter({ visible: true }).first().waitFor();
        await page.waitForLoadState('networkidle');
        assert.equal(await page.getAttribute('html', 'data-tema'), tema === 'dark' ? 'gelap' : 'terang');
        const { n, buruk } = await page.evaluate(teksKurangKontras);
        assert.ok(n > 3, h);
        assert.deepEqual(buruk, [], h);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${h} bergulir ke samping`);
        if (tema === 'light') {
          for (const width of [1024, 768]) { // tablet mendatar dan tegak
            await page.setViewportSize({ width, height: 800 });
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${h} bergulir ke samping di ${width}`);
          }
          await page.setViewportSize({ width: 1280, height: 800 });
        }
        if (tema === 'dark') await foto(`gelap-${h.replace(/\W+/g, '-')}`);
      }
      assert.deepEqual(minta.filter((u) => !u.endsWith('?v=uji1234')), []);
      assert.deepEqual(rusak, []);
      assert.deepEqual(konsol, []);
      await ctx.close();
    });
  }
}

test('TC-051: sesi habis, pembaruan terputus, dan offline', async () => {
  const { ctx, page } = await buka('tutorsatu');
  const habiskan = () => page.evaluate(() => {
    const kunci = Object.keys(localStorage).find((x) => x.endsWith('-auth'));
    const s = JSON.parse(localStorage[kunci]);
    s.expires_at = Math.floor(Date.now() / 1000) - 60;
    localStorage[kunci] = JSON.stringify(s);
  });
  await page.goto(`${k.SITUS}pengajuan.html?jenis=izin`);
  await page.fill('#alasan-absen', 'Acara keluarga');
  await page.fill('#dari', '2027-01-25');
  await page.fill('#sampai', '2027-01-25');
  await ctx.setOffline(true);
  await page.getByText('Tidak ada koneksi', { exact: true }).waitFor();
  await page.click('#kirim-absen');
  await page.getByText('Isian Anda tetap ada').waitFor();
  assert.equal(await page.inputValue('#alasan-absen'), 'Acara keluarga');
  assert.equal((await k.s.u.admin(`select * from requests where date_from = '2027-01-25'`)).length, 0);
  await ctx.setOffline(false);
  await page.click('#kirim-absen');
  await page.getByText('Pengajuan terkirim').waitFor();

  await habiskan();
  await page.goto(`${k.SITUS}beranda.html`); // server menolak pembaruan: token lama tidak berlaku lagi
  await page.waitForURL('**/index.html?alasan=habis');
  await page.getByText('Sesi habis').waitFor();
  await ctx.close();
});

test('versi aset hanya ditambahkan pada tautan relatif', () => {
  const v = (t) => versikan(t, 'a1');
  assert.equal(v(`import { a } from '../x.js'; import './y.js'; await import('../vendor/z.js')`), `import { a } from '../x.js?v=a1'; import './y.js?v=a1'; await import('../vendor/z.js?v=a1')`);
  assert.equal(v('<link href="./css/a.css"><script src="./js/b.js"></script><a href="./rekap.html">'), '<link href="./css/a.css?v=a1"><script src="./js/b.js?v=a1"></script><a href="./rekap.html">');
  assert.equal(v(`from 'https://x.test/a.js'`), `from 'https://x.test/a.js'`);
});
