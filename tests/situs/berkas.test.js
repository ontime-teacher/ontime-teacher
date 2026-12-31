import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const SITUS = new URL('../../site/', import.meta.url);
const semua = readdirSync(SITUS, { recursive: true }).filter((f) => /\.(html|js|css|webmanifest)$/.test(f));
const baca = (f) => readFileSync(new URL(f, SITUS), 'utf8');

test('TC-049: tidak ada pola rahasia di file situs', () => {
  for (const f of semua) assert.doesNotMatch(baca(f), /sb_secret_[A-Za-z0-9]{8}|eyJhbGciOi[\w-]{20,}|FONNTE_TOKEN|CRON_SECRET/, f);
});

test('TC-050: tidak ada tautan yang diawali "/" di HTML', () => {
  for (const f of semua.filter((x) => x.endsWith('.html'))) assert.doesNotMatch(baca(f), /(src|href)="\//, f);
});

test('kontras teks minimal 4,5:1 di kedua mode', () => {
  const [terang, gelap] = baca('css/tokens.css').split(":root[data-tema='gelap']");
  const luminans = (hex) => {
    const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const kontras = (a, b) => { const [x, y] = [luminans(a), luminans(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const [mode, css] of [['terang', terang], ['gelap', gelap]]) {
    const w = Object.fromEntries([...css.matchAll(/--([\w-]+): (#[0-9a-f]+)/g)].map((m) => [m[1], m[2]]));
    for (const teks of ['teks', 'teks-2', 'merah-teks', 'tepat', 'terlambat', 'tidak-hadir', 'sakit-izin', 'perlu-dicek']) {
      for (const dasar of ['latar', 'permukaan']) assert.ok(kontras(w[teks], w[dasar]) >= 4.5, `${mode} ${teks}/${dasar}`);
    }
    assert.ok(kontras('#ffffff', w.utama) >= 4.5, `${mode} tombol`);
  }
});
