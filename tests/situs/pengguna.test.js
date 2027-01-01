// PG-011 di Chrome, dengan Edge Function asli dan database dari migrasi. Auth ditiru.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkanPeramban } from './peramban.js';

const k = siapkanPeramban(5598);
const { SITUS } = k;
async function bukaDaftar(lebar) {
  const b = await k.bukaStaf('pengguna', lebar);
  await b.page.locator('#baris tr').first().waitFor();
  return b;
}
const isi = async (page, { nama, user, wa }) => {
  await page.click('#tambah');
  await page.fill('#fullName', nama);
  await page.fill('#username', user);
  await page.fill('#waNumber', wa);
  await page.click('#simpan-akun');
};

test('staf membuat akun, lalu tutor masuk dan mengganti password', async () => {
  const { ctx, page, konsol, foto } = await bukaDaftar();
  await isi(page, { nama: 'T', user: 'a_b', wa: '123' });
  assert.match(await page.textContent('#salah-waNumber'), /tidak valid/);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'fullName');
  await foto('pengguna-form');
  await page.fill('#fullName', '<b>Tutor</b> Baru');
  await page.fill('#username', 'Mr. Baru');
  await page.fill('#waNumber', '0812 3456 7890');
  await page.click('#simpan-akun');
  await page.locator('#dialog-password[open]').waitFor();
  const sandi = await page.textContent('#sekali-password');
  assert.match(sandi, /^\w{12}$/);
  await foto('pengguna-password');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#dialog-password'), true);
  await page.click('#salin');
  await page.getByText('Tersalin').waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), sandi);
  await page.getByRole('button', { name: 'Selesai' }).click();
  await page.waitForFunction(() => document.getElementById('sekali-password').textContent === '');
  const baris = page.locator('#baris tr', { hasText: '<b>Tutor</b> Baru' }); // tampil sebagai teks, bukan HTML
  await baris.waitFor();
  assert.match(await baris.innerText(), /\+6281234567890/);
  assert.match(await baris.innerText(), /Belum ganti password awal/);
  assert.equal(await page.locator('#baris tr', { hasText: 'Staf Utama' }).getByRole('button', { name: /Reset/ }).count(), 0);
  await foto('pengguna-desktop');
  assert.deepEqual(konsol, []);
  await ctx.close();

  const t = await k.buka(360);
  await t.masuk('mr. baru', sandi);
  await t.page.getByRole('heading', { name: 'Buat password baru' }).waitFor();
  await t.page.fill('#lama', sandi);
  await t.page.fill('#baru', 'rahasiabaru');
  await t.page.fill('#ulang', 'rahasiabaru');
  await t.page.click('#form-password button');
  await t.page.getByRole('button', { name: 'Saya mengerti' }).click();
  await t.page.waitForURL('**/beranda.html');
  await t.page.goto(`${SITUS}pengguna.html`);
  await t.page.waitForURL('**/beranda.html');
  await t.ctx.close();
});

test('username ganda, ubah, reset, dan nonaktifkan', async () => {
  const { ctx, page, konsol, foto } = await bukaDaftar();
  await isi(page, { nama: 'Tutor Dua', user: 'dua', wa: '081200000002' });
  await page.getByRole('button', { name: 'Selesai' }).click();
  await isi(page, { nama: 'Tutor Lain', user: 'DUA', wa: '081200000003' });
  await page.getByText('Username sudah dipakai.').waitFor();
  assert.equal(await page.inputValue('#fullName'), 'Tutor Lain');
  await page.click('#batal-akun');
  await page.getByRole('button', { name: 'Ubah: Tutor Dua' }).click();
  assert.equal(await page.inputValue('#username'), 'dua');
  assert.equal(await page.isVisible('#role'), false);
  await page.fill('#username', 'a_b');
  await page.click('#simpan-akun');
  await page.getByText('Hanya huruf, angka, titik, dan spasi').waitFor();
  await page.fill('#username', 'Admin');
  await page.click('#simpan-akun');
  await page.getByText('Username sudah dipakai.').waitFor();
  await page.fill('#fullName', 'Tutor Kedua');
  await page.fill('#username', 'Ms Kedua');
  await foto('ubah-username');
  await page.click('#simpan-akun');
  await page.getByText('Username baru: Ms Kedua').waitFor();
  await page.locator('#baris').getByText('Ms Kedua').waitFor();
  await page.getByRole('button', { name: 'Reset password: Tutor Kedua' }).click();
  await page.locator('#dialog-konfirmasi [value=batal]').click();
  assert.equal(await page.isVisible('#dialog-password'), false);
  await page.getByRole('button', { name: 'Reset password: Tutor Kedua' }).click();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await page.locator('#dialog-password[open]').waitFor();
  await page.getByRole('button', { name: 'Selesai' }).click();
  await page.getByRole('button', { name: 'Nonaktifkan: Tutor Kedua' }).click();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await page.getByRole('button', { name: 'Aktifkan: Tutor Kedua', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Nonaktifkan: Staf Utama' }).click();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await page.getByText('Minimal harus ada satu Staff Akademik aktif.').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('koneksi putus saat membuat akun tidak menghilangkan isian', async () => {
  const { ctx, page } = await bukaDaftar();
  k.putus = '/functions/v1/create-user';
  await isi(page, { nama: 'Tutor Putus', user: 'putus', wa: '081200000009' });
  await page.getByText('Koneksi terputus sebelum ada jawaban').waitFor();
  k.putus = null;
  assert.equal(await page.inputValue('#username'), 'putus');
  await page.click('#simpan-akun');
  await page.locator('#dialog-password[open]').waitFor();
  await ctx.close();
});

test('cari, saring, halaman, tampilan HP, dan akses dicabut', async () => {
  for (let i = 10; i < 40; i++) {
    const [{ id }] = await k.s.u.admin('insert into auth.users (id) values (gen_random_uuid()) returning id');
    await k.s.u.admin(`insert into profiles (id, full_name, username, wa_number) values ($1,$2,$3,'628120000001')`, [id, `Contoh ${i}`, `contoh ${i}`]);
  }
  const { ctx, page, foto } = await bukaDaftar(360);
  await page.getByText(/Halaman 1 dari 2/).waitFor();
  await foto('pengguna-hp');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click('#berikutnya');
  await page.getByText(/Halaman 2 dari 2/).waitFor();
  await page.fill('#cari', 'contoh 1');
  await page.waitForFunction(() => document.querySelectorAll('#baris tr').length === 10);
  await page.fill('#cari', '%",role.eq.(x)');
  await page.getByText('Tidak ada akun yang cocok.').waitFor();
  await page.fill('#cari', '');
  await page.selectOption('#saring-peran', 'staff_akademik');
  await page.waitForFunction(() => document.querySelectorAll('#baris tr').length === 1);
  assert.equal(await page.isVisible('#menu'), false);
  await page.getByRole('button', { name: 'Menu' }).click();
  await foto('menu-hp');
  await page.getByRole('link', { name: 'Pengguna', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Tutup menu' }).click();
  await k.s.u.admin('update profiles set is_active = false where id = $1', [k.idAdmin]);
  await page.selectOption('#saring-peran', '');
  await page.reload();
  await page.getByText('Akun tidak aktif').waitFor();
  await ctx.close();
});
