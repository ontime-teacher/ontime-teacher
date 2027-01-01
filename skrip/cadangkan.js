// npm run cadangkan [-- --proyek=<ref> --folder=<tujuan>]
// Membaca database (hanya baca), mengunci hasilnya dengan kata sandi, lalu langsung melatih pemulihannya.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { SQL_BACA, TABEL, buka, kunciRapat } from './cadangan.js';
import { latihan } from './latihan.js';
import { supabase, tanya } from './terminal.js';

const ref = process.argv.find((a) => a.startsWith('--proyek='))?.slice(9) ?? readFileSync(new URL('../supabase/.temp/project-ref', import.meta.url), 'utf8').trim();
if (!/^[a-z]{20}$/.test(ref)) throw new Error('Ref proyek tidak benar.');

const sandi = await tanya('Kata sandi cadangan (minimal 12 karakter, tidak terlihat saat diketik): ', true);
if (sandi.length < 12) { console.error('Terlalu pendek.'); process.exit(1); }
if (await tanya('Ulangi kata sandi: ', true) !== sandi) { console.error('Kata sandi tidak sama.'); process.exit(1); }

console.log(`Membaca proyek ${ref}...`);
const keluaran = supabase(['db', 'query', `--remote=${ref}`, '--read-only', SQL_BACA]);
const { isi } = JSON.parse(keluaran.slice(keluaran.indexOf('{'))).rows[0];
if (TABEL.some((t) => !Array.isArray(isi[t])) || !isi['public.app_settings'].length) throw new Error('Isi cadangan tidak lengkap.');

const folder = process.argv.find((a) => a.startsWith('--folder='))?.slice(9) ?? join(homedir(), 'OnTime-Teacher-Cadangan');
mkdirSync(folder, { recursive: true, mode: 0o700 });
const jalur = join(folder, `ontime-${ref.slice(0, 6)}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.cadangan`);
writeFileSync(jalur, kunciRapat({ dibuat: new Date().toISOString(), proyek: ref, tabel: isi }, sandi), { mode: 0o600, flag: 'wx' });

// File dibaca lagi dari disk, sehingga yang diuji adalah file yang benar-benar akan dipakai
const hasil = await latihan(buka(readFileSync(jalur), sandi));
for (const [t, n] of hasil) console.log(`  ${t.padEnd(24)} ${n}`);
console.log(`Cadangan tersimpan dan bisa dipulihkan:\n${jalur}\nFoto tidak ikut. Simpan kata sandinya di tempat terpisah; tanpa itu file tidak bisa dibuka.`);
