// npm run pulihkan -- <file> [--ke=<ref proyek baru>]
// Tanpa --ke hanya latihan di memori. Dengan --ke mengisi proyek Supabase baru yang belum punya akun.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buka, sqlPulih } from './cadangan.js';
import { latihan } from './latihan.js';
import { supabase, tanya } from './terminal.js';

const [jalur] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const ke = process.argv.find((a) => a.startsWith('--ke='))?.slice(5);
if (!jalur || (ke && !/^[a-z]{20}$/.test(ke))) { console.error('Cara pakai: npm run pulihkan -- <file> [--ke=<ref proyek baru>]'); process.exit(1); }

let cadangan;
try { cadangan = buka(readFileSync(jalur), await tanya('Kata sandi cadangan: ', true)); } catch (e) { console.error(e.message); process.exit(1); }
for (const [t, n] of await latihan(cadangan)) console.log(`  ${t.padEnd(24)} ${n}`);
console.log(`Cadangan ${cadangan.dibuat} dari proyek ${cadangan.proyek} utuh dan bisa dipulihkan.`);

if (ke) {
  if (await tanya(`Ketik ${ke} untuk mengisi proyek itu: `) !== ke) { console.error('Dibatalkan.'); process.exit(1); }
  const folder = mkdtempSync(join(tmpdir(), 'ontime-pulih-'));
  try {
    writeFileSync(join(folder, 'pulih.sql'), sqlPulih(cadangan), { mode: 0o600 });
    supabase(['db', 'query', `--remote=${ke}`, '--yes', '--file', join(folder, 'pulih.sql')]);
    console.log('Selesai. Isi ulang Vault dan rahasia Edge Function, lalu uji login.');
  } finally { rmSync(folder, { recursive: true }); }
}
