import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

export async function tanya(teks, rahasia = false) {
  if (!process.stdin.isTTY) throw new Error('Jalankan perintah ini langsung di Terminal.');
  process.stdout.write(teks);
  const keluar = rahasia ? new Writable({ write: (_a, _b, selesai) => selesai() }) : process.stdout;
  const r = createInterface({ input: process.stdin, output: keluar, terminal: true });
  const jawab = await r.question('');
  r.close();
  if (rahasia) process.stdout.write('\n');
  return jawab;
}

export const supabase = (argumen) =>
  execFileSync('npx', ['supabase@3.8.0', ...argumen], { maxBuffer: 2 ** 29, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
