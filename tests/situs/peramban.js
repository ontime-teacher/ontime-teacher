// Chrome + situs + Supabase tiruan, dipakai bersama oleh uji halaman.
import { after, before } from 'node:test';
import { chromium } from 'playwright-core';
import { keTiruan, layani } from '../server.js';
import { URL_API, tiruanSupabase } from '../tiruan-supabase.js';

const FOTO = process.env.FOTO; // folder tangkapan layar, opsional

/**
 * Kadang proses halaman Chrome mati saat baru dibuka dan semua uji menunggu tanpa akhir.
 * Jadi Chrome dicoba dulu dengan satu halaman kosong; bila macet, dimatikan dan dibuka ulang.
 */
export async function bukaChrome() {
  for (let ke = 1; ; ke += 1) {
    const peladen = await chromium.launchServer({ channel: 'chrome' });
    let jeda;
    try {
      const browser = await chromium.connect(peladen.wsEndpoint());
      const coba = async () => { const p = await browser.newPage(); await p.evaluate(() => 1); await p.close(); };
      await Promise.race([coba(), new Promise((_, gagal) => { jeda = setTimeout(gagal, 6000, new Error('Chrome macet saat dibuka')); })]);
      return { browser, peladen };
    } catch (e) {
      await peladen.kill();
      if (ke === 3) throw e;
      console.error(`${e.message}, dibuka ulang (${ke})`);
    } finally { clearTimeout(jeda); }
  }
}

/** isi(k): mengisi data awal setelah database siap. */
export function siapkanPeramban(port, isi, ganti = (teks) => teks) {
  const ASAL = `http://localhost:${port}`;
  const SITUS = `${ASAL}/ontime-teacher/`;
  const k = { SITUS, putus: null }; // putus: bagian URL yang diputus
  let server, browser, peladen;
  before(async () => {
    k.s = await tiruanSupabase({ asal: [ASAL] });
    k.idAdmin = await k.s.adminPertama();
    await isi?.(k);
    server = await layani(port, '/ontime-teacher', (teks) => ganti(keTiruan(teks)));
    ({ browser, peladen } = await bukaChrome());
  });
  after(async () => { server?.close(); server?.closeAllConnections(); await peladen?.kill(); });

  k.buka = async (lebar = 1280, konteks = {}) => {
    const ctx = await browser.newContext({ viewport: { width: lebar, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'], ...konteks });
    ctx.setDefaultTimeout(5000);
    const page = await ctx.newPage();
    const konsol = [];
    page.on('pageerror', (e) => konsol.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) konsol.push(m.text()); });
    await ctx.route(`${URL_API}/**`, async (r) => {
      const q = r.request(), url = q.url(), nama = /functions\/v1\/([\w-]+)/.exec(url)?.[1];
      if (k.putus && url.includes(k.putus)) return r.abort();
      const opsi = { method: q.method(), headers: await q.allHeaders(), body: (url.includes('/storage/v1/') ? q.postDataBuffer() : q.postData()) ?? undefined };
      let j;
      if (nama) j = await k.s.fungsi[nama](new Request(url, opsi)); // CORS dari fungsi sendiri
      else if (opsi.method === 'OPTIONS') j = new Response(null, { status: 204 });
      else j = await k.s.layani(url, opsi);
      const h = Object.fromEntries(j.headers);
      if (!nama) Object.assign(h, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' });
      await r.fulfill({ status: j.status, headers: h, body: Buffer.from(await j.arrayBuffer()) });
    });
    const masuk = async (u, p) => {
      await page.goto(SITUS);
      await page.fill('#username', u);
      await page.fill('#password', p);
      await page.click('button[type=submit]');
    };
    const foto = async (n) => {
      if (!FOTO) return;
      // Animasi ditunggu selesai supaya fotonya tidak setengah pudar
      await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime !== Infinity).map((a) => a.finished)));
      await page.screenshot({ path: `${FOTO}/${n}.png` });
    };
    return { ctx, page, konsol, masuk, foto };
  };

  /** Masuk sebagai admin lalu membuka satu halaman. */
  k.bukaStaf = async (halaman, lebar, konteks) => {
    const b = await k.buka(lebar, konteks);
    await b.masuk('admin', 'adminkuat1');
    await b.page.waitForURL('**/dasbor.html');
    await b.page.goto(`${SITUS}${halaman.includes('.') ? halaman : `${halaman}.html`}`);
    await b.page.locator('#konten').waitFor();
    return b;
  };
  return k;
}
