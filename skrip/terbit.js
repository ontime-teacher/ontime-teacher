// Menerbitkan folder site/ dari commit terakhir ke branch gh-pages (tech spec 11.3 dan 11.4).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { versikan } from './versi.js';

const AKAR = fileURLToPath(new URL('../', import.meta.url));
const git = (argumen, env = {}) => execFileSync('git', argumen, { cwd: AKAR, env: { ...process.env, ...env } }).toString().trim();
const hentikan = (pesan) => { console.error(pesan); process.exit(1); };

if (git(['status', '--porcelain'])) hentikan('Masih ada perubahan yang belum di-commit.');
if (git(['branch', '--show-current']) !== 'main') hentikan('Terbitkan hanya dari branch main.');
git(['fetch', '-q', 'origin']);
if (git(['rev-parse', 'HEAD']) !== git(['rev-parse', 'origin/main'])) hentikan('Push branch main dulu.');

const versi = git(['rev-parse', '--short', 'HEAD']);
const folder = mkdtempSync(join(tmpdir(), 'ontime-terbit-'));
try {
  execFileSync('tar', ['-x', '-C', folder], { input: execFileSync('git', ['archive', 'HEAD:site'], { cwd: AKAR, maxBuffer: 1e8 }) });
  for (const f of readdirSync(folder, { recursive: true }).filter((x) => /\.(html|js)$/.test(x) && !x.includes('vendor'))) {
    writeFileSync(join(folder, f), versikan(readFileSync(join(folder, f), 'utf8'), versi));
  }
  const env = { GIT_INDEX_FILE: join(folder, '..', `ontime-indeks-${process.pid}`), GIT_WORK_TREE: folder };
  try {
    git(['add', '-A', '-f', '.'], { ...env, GIT_DIR: join(AKAR, '.git') });
    const pohon = git(['write-tree'], env);
    const induk = git(['rev-parse', 'origin/gh-pages']);
    if (pohon === git(['rev-parse', `${induk}^{tree}`])) hentikan('Tidak ada yang berubah sejak penerbitan terakhir.');
    const commit = git(['commit-tree', pohon, '-p', induk, '-m', `Terbit ${versi}`]);
    git(['push', '-q', 'origin', `${commit}:refs/heads/gh-pages`]);
  } finally { rmSync(env.GIT_INDEX_FILE, { force: true }); }
  console.log(`Versi ${versi} dikirim. GitHub Pages biasanya selesai dalam 1-2 menit.`);
} finally { rmSync(folder, { recursive: true }); }
