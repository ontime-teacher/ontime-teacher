// Server statis untuk pengembangan: http://localhost:5500/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const AKAR = fileURLToPath(new URL('../site/', import.meta.url));
const JENIS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

/** Mengarahkan situs ke Supabase tiruan, agar uji tidak pernah menyentuh proyek asli. */
export const keTiruan = (teks) => teks.replace(/https:\/\/[a-z]{20}\.supabase\.co/g, 'https://tiruan.supabase.co');

/** awalan meniru subfolder GitHub Pages, misalnya "/ontime-teacher". */
export const layani = (port, awalan = '', ganti = (teks) => teks) => new Promise((siap) => {
  const s = createServer(async (req, res) => {
    let jalur = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let isi = null;
    if (jalur.startsWith(`${awalan}/`)) {
      jalur = jalur.slice(awalan.length);
      if (jalur.endsWith('/')) jalur += 'index.html';
      const file = normalize(join(AKAR, jalur));
      if (file.startsWith(AKAR.endsWith(sep) ? AKAR : AKAR + sep)) isi = await readFile(file).catch(() => null);
    }
    if (isi && /\.(html|js)$/.test(jalur)) isi = ganti(isi.toString());
    res.writeHead(isi ? 200 : 404, { 'Content-Type': isi ? JENIS[extname(jalur)] ?? 'application/octet-stream' : JENIS['.html'], 'Cache-Control': 'no-store' });
    res.end(isi ?? (await readFile(join(AKAR, '404.html'))));
  });
  s.listen(port, '127.0.0.1', () => siap(s));
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await layani(5500);
  console.log('Buka http://localhost:5500/');
}
