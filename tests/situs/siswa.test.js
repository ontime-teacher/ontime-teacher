// Menu Siswa: membaca Excel, tambah, siswa lama, pindah kelas, berhenti, impor, dan hak akses.
import test from 'node:test';
import assert from 'node:assert/strict';
import tulisExcel from 'write-excel-file/node';
import bacaExcel from 'read-excel-file/node';
import { bacaLembar, bacaPt, periksaSiswa } from '../../site/js/lib/siswa.js';
import { tambahHari } from '../../site/js/lib/tanggal.js';
import { siapkanPeramban } from './peramban.js';

const kini = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10);
const id = {};
const k = siapkanPeramban(5574, async (x) => {
  const db = x.s.u.admin;
  id.tutor = await x.s.buatAkun('tutorsatu', 'Tutor Satu');
  const periode = async (nama, a, b, status) => (await db(`insert into periods (name, program, start_date, end_date, status) values ($1,'pim',$2,$3,$4) returning id`, [nama, tambahHari(kini, a), tambahHari(kini, b), status]))[0].id;
  id.lama = await periode('PIM Lama', -40, -15, 'selesai');
  id.kini = await periode('PIM Kini', -3, 22, 'aktif');
  id.nanti = await periode('PIM Nanti', 11, 36, 'draf');
  await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject, class_code)
    select $1, l.id, r.id, $2, 'Grammar', 'TAM-A1' from lesson_slots l, rooms r where l.name = 'IV' and r.name = 'Ruang 1'`, [id.kini, id.tutor]);
  await x.s.u.sebagai(x.idAdmin, 'select add_students($1,$2)', [id.lama, [{ full_name: 'Siswa Lanjut', gender: 'P', class_code: 'TAM-A1' }, { full_name: 'Siswa Ulang', class_code: 'TAM-A1' }]]);
});
const db = (sql, p) => k.s.u.admin(sql, p);
const isi = (p) => db('select s.id siswa, s.full_name, s.gender, e.class_code, e.pt_grammar g, e.pt_speaking sp, e.stopped_on is not null henti from enrollments e join students s on s.id = e.student_id where period_id = $1 order by 2, 4', [p]);
const KEPALA = ['Nama', 'Jenis Kelamin', 'Kelas', 'PT Grammar', 'PT Speaking'];
const excel = async (baris, sheet = 'Siswa') => ({ name: 'siswa.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer: await (await tulisExcel(baris.map((b) => b.map((v) => (v === null ? null : { value: v, type: typeof v === 'number' ? Number : String }))), { sheet })).toBuffer() });

test('membaca lembar: judul kolom bebas urutan, baris kosong dilewati, lembar yang salah ditolak', () => {
  const r = bacaLembar([{ sheet: 'Petunjuk', data: [['Nama file dan Kelas']] }, { sheet: 'Siswa', data: [['DATA SISWA'], ['No', 'KELAS', 'Nama Siswa', 'L/P', 'PT SPEAKING'], [1, 'tam-a1', 'Ani', 'P', 60], [null, ' ', null], [2, 'TAM-A1', 'Beni']] }]);
  assert.deepEqual(r.baris.map((b) => [b.nomor, b.full_name, b.gender, b.class_code, b.pt_grammar, b.pt_speaking]), [[3, 'Ani', 'P', 'tam-a1', null, 60], [5, 'Beni', null, 'TAM-A1', null, null]]);
  assert.match(bacaLembar([{ sheet: 'X', data: [['Halo']] }]).pesan, /tidak ditemukan/);
  assert.match(bacaLembar([{ sheet: 'Siswa', data: [KEPALA] }]).pesan, /belum berisi siswa/);
  assert.match(bacaLembar([{ sheet: 'Siswa', data: [KEPALA, ...Array(501).fill(['A B', 'L', 'X'])] }]).pesan, /501 siswa/);
  assert.deepEqual([null, '-', ' ', 0, '47,5', '100', 101, -1, 'abc'].map(bacaPt), [null, null, null, 0, 48, 100, undefined, undefined, undefined]);
});

test('memeriksa baris: kesalahan, peringatan, dobel, dan yang sudah terdaftar', () => {
  const b = (nomor, full_name, gender, class_code, pt_grammar = null, pt_speaking = null) => ({ nomor, full_name, gender, class_code, pt_grammar, pt_speaking });
  const h = periksaSiswa([b(2, ' Ani  Sari ', 'Laki-laki', 'tam - a1', 40, 60), b(3, 'ani sari', 'F', 'ISM-A1', 0, 80), b(4, 'ANI SARI', 'L', 'TAM-A1'), b(5, '', 'X', '', 200, 'abc'), b(6, 'Beni', 'm', 'TAM-A1')],
    [{ full_name: 'Beni', class_code: 'TAM-A1' }], new Set(['TAM-A1']));
  assert.deepEqual([h[0].full_name, h[0].gender, h[0].class_code, h[0].salah, h[0].ingat], ['Ani Sari', 'L', 'TAM-A1', [], []]);
  assert.deepEqual([h[1].gender, h[1].salah, h[1].ingat], ['P', [], ['Kelas ISM-A1 belum ada di jadwal.', 'PT Speaking biasanya 50-70.']]);
  assert.deepEqual(h[2].salah, ['Sama dengan baris 2.']);
  assert.equal(h[3].salah.length, 5);
  assert.deepEqual([h[4].sudah, h[4].gender], [true, 'L']);
});

test('tambah, siswa lama, pindah kelas, berhenti, ikut lagi, hapus', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('siswa');
  const simpan = () => page.click('#form-siswa [type=submit]');
  const toast = async (t) => { await page.locator('#toast', { hasText: t }).waitFor(); await page.evaluate(() => { document.getElementById('toast').textContent = ''; }); };
  await page.getByText('Belum ada siswa di periode ini').waitFor();
  assert.equal(await page.locator('#periode option:checked').textContent(), 'PIM Kini'); // yang sedang berjalan
  await page.click('#tambah');
  await page.fill('#grammar', '101');
  await simpan();
  assert.deepEqual((await page.locator('#form-siswa .salah').allTextContents()).filter(Boolean), ['Isi nama minimal 2 karakter.', 'Isi kode kelas.', 'Isi angka 0 sampai 100.']);
  await page.fill('#nama', 'Siswa Baru');
  await page.selectOption('#gender', 'L');
  await page.fill('#kode', 'tam - a2');
  await page.getByText('Kelas ini belum ada di jadwal').waitFor();
  await page.fill('#kode', 'tam - a1');
  await page.fill('#grammar', '45');
  await page.fill('#speaking', '75');
  await page.getByText('PT Speaking biasanya 50-70.').waitFor();
  await page.fill('#speaking', '60');
  await foto('siswa-form');
  await simpan();
  await toast('Siswa tersimpan');
  assert.deepEqual((await isi(id.kini)).map(({ siswa, ...x }) => x), [{ full_name: 'Siswa Baru', gender: 'L', class_code: 'TAM-A1', g: 45, sp: 60, henti: false }]);

  // Nama yang sama persis di kelas yang sama: ditawarkan sebagai siswa lama, lalu ditolak karena sudah ada
  await page.click('#tambah');
  await page.fill('#nama', 'siswa lanjut');
  await page.fill('#kode', 'TAM-B1');
  await simpan();
  await page.getByText('Nama ini pernah terdaftar').waitFor();
  assert.equal(await page.locator('#sambung option:checked').textContent(), 'Siswa lama: TAM-A1, PIM Lama');
  await foto('siswa-lama');
  await simpan();
  await toast('Siswa tersimpan');
  const lanjut = (await isi(id.kini)).find((x) => x.full_name === 'Siswa Lanjut');
  assert.equal(lanjut.siswa, (await isi(id.lama)).find((x) => x.full_name === 'Siswa Lanjut').siswa);
  await page.click('#tambah');
  await page.fill('#nama', 'Siswa Baru');
  await page.fill('#kode', 'TAM-A1');
  await simpan();
  await page.getByText('Nama ini pernah terdaftar').waitFor();
  await simpan();
  await page.getByText('Siswa Baru sudah ada di kelas itu.').waitFor();
  await page.click('#batal-siswa');

  // Pindah kelas
  await page.getByRole('button', { name: 'Ubah: Siswa Baru, TAM-A1' }).click();
  assert.equal(await page.inputValue('#speaking'), '60');
  await page.fill('#kode', 'TAM-A2');
  await simpan();
  await toast('Siswa tersimpan');
  await page.locator('#baris tr', { hasText: 'Siswa Baru' }).getByText('Belum ada di jadwal').waitFor();

  // Berhenti dan ikut lagi
  await page.getByRole('button', { name: 'Berhenti: Siswa Baru' }).click();
  assert.equal(await page.inputValue('#tanggal'), kini);
  await page.fill('#tanggal', tambahHari(kini, 60));
  await page.click('#form-berhenti [type=submit]');
  await page.locator('#salah-tanggal', { hasText: 'Pilih tanggal' }).waitFor();
  await page.fill('#tanggal', kini);
  await foto('siswa-berhenti');
  await page.click('#form-berhenti [type=submit]');
  await toast('Siswa ditandai berhenti');
  assert.equal(await page.textContent('#ringkas'), '2 siswa, 1 berhenti');
  await foto('siswa-daftar');
  await page.getByRole('button', { name: 'Ikut lagi: Siswa Baru' }).click();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await toast('Siswa kembali aktif');
  assert.equal(await page.textContent('#ringkas'), '2 siswa');

  // Saringan
  await page.fill('#cari', 'LANJUT');
  assert.equal(await page.locator('#baris tr').count(), 1);
  await page.selectOption('#kelas', 'TAM-A2');
  await page.getByText('Tidak ada siswa yang cocok').waitFor();
  await page.fill('#cari', '');
  await page.getByRole('button', { name: 'Hapus: Siswa Baru' }).click();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await toast('Siswa dihapus');
  assert.equal((await db(`select 1 from students where full_name = 'Siswa Baru'`)).length, 0);

  // Log menyebut nama siswa, termasuk yang sudah dihapus
  await page.goto(`${k.SITUS}log.html?tab=perubahan`);
  await page.locator('#baris').getByText('Kelas siswa').first().waitFor();
  const log = await page.textContent('#baris');
  for (const t of ['Siswa Baru', 'Siswa Lanjut, TAM-B1', 'Kode kelas: TAM-A1 menjadi TAM-A2', 'Berhenti mulai: kosong menjadi']) assert.ok(log.includes(t), t);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('impor: template, file salah, baris bermasalah, siswa lama, lalu simpan sekaligus', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf(`siswa.html?periode=${id.kini}`);
  await page.click('#impor');
  const [unduhan] = await Promise.all([page.waitForEvent('download'), page.click('#template')]);
  assert.equal(unduhan.suggestedFilename(), 'template-siswa.xlsx');
  const potongan = [];
  for await (const b of await unduhan.createReadStream()) potongan.push(b);
  const templat = Buffer.concat(potongan);
  const lembar = await bacaExcel(templat);
  assert.deepEqual(lembar.map((l) => l.sheet), ['Siswa', 'Petunjuk']);
  assert.deepEqual(lembar[0].data, [KEPALA]);
  assert.match(JSON.stringify(lembar[1].data), /TAM-A1/);

  const pilih = (f) => page.setInputFiles('#berkas', f);
  const pesan = (t) => page.locator('#pesan-impor', { hasText: t }).waitFor();
  await pilih({ name: 'template-siswa.xlsx', mimeType: 'x/y', buffer: templat });
  await pesan('belum berisi siswa');
  await pilih({ name: 'daftar.csv', mimeType: 'text/csv', buffer: Buffer.from('a') });
  await pesan('berakhiran .xlsx');
  await pilih({ name: 'rusak.xlsx', mimeType: 'x/y', buffer: Buffer.from('bukan excel') });
  await pesan('tidak bisa dibaca');
  await pilih(await excel([KEPALA, ['Siswa Satu', 'L', 'TAM-A1', 50, 60], ['', 'L', 'TAM-A1', 300, 60]]));
  await pesan('1 baris perlu diperbaiki');
  assert.equal(await page.isDisabled('#simpan-impor'), true);
  await foto('impor-salah');

  const berkas = await excel([KEPALA, ['Siswa Satu', 'Perempuan', 'tam-a1', 50, 60], ['Siswa Satu', 'P', 'ISM-A1', null, 62], ['Siswa Ulang', 'L', 'TAM-B1', null, null],
    ['Siswa Lanjut', 'P', 'TAM-B1', null, null], ['=1+1 Siswa', 'L', 'TAM-A1', 0, 50]]);
  await pilih(berkas);
  await page.getByText('4 siap diimpor, 1 sudah ada').waitFor();
  const pilihan = page.getByLabel('Siswa lama atau baru: Siswa Ulang');
  assert.equal(await pilihan.locator('option:checked').textContent(), 'Siswa lama: TAM-A1, PIM Lama');
  await foto('impor-periksa');
  await pilihan.selectOption('');
  await page.click('#simpan-impor');
  await page.locator('#toast', { hasText: '4 siswa diimpor' }).waitFor();
  const d = await isi(id.kini);
  assert.deepEqual(d.map((x) => [x.full_name, x.gender, x.class_code, x.g, x.sp]), [['=1+1 Siswa', 'L', 'TAM-A1', 0, 50], ['Siswa Lanjut', 'P', 'TAM-B1', null, null],
    ['Siswa Satu', 'P', 'ISM-A1', null, 62], ['Siswa Satu', 'P', 'TAM-A1', 50, 60], ['Siswa Ulang', 'L', 'TAM-B1', null, null]]);
  assert.equal(d[2].siswa, d[3].siswa);
  assert.notEqual(d[4].siswa, (await isi(id.lama)).find((x) => x.full_name === 'Siswa Ulang').siswa); // dipilih sebagai orang baru

  await page.waitForFunction(() => document.querySelectorAll('#baris tr').length === 5);
  await page.click('#impor');
  await pilih(berkas);
  await pesan('sudah ada di periode ini');
  await page.click('#batal-impor');

  await page.selectOption('#periode', { label: 'PIM Nanti (Draf, belum aktif)' });
  await page.getByText('Belum ada siswa di periode ini').waitFor();
  assert.match(page.url(), new RegExp(id.nanti));
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('HP 360 px, tampilan gelap, periode berisi siswa tidak bisa dihapus, dan tutor ditolak', async () => {
  await k.s.u.sebagai(k.idAdmin, 'select add_students($1,$2)', [id.nanti, [{ full_name: 'Siswa Dengan Nama Yang Sangat Panjang Sekali Sampai Dua Baris', class_code: 'TAM-A1' }]]);
  const { ctx, page, konsol, foto } = await k.bukaStaf(`siswa.html?periode=${id.nanti}`, 360, { colorScheme: 'dark' });
  const muatLebar = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.getByText('Siswa Dengan Nama').waitFor();
  assert.ok(await muatLebar());
  await foto('siswa-hp');
  await page.click('#impor');
  await page.setInputFiles('#berkas', await excel([KEPALA, ['Siswa Hp', 'L', 'TAM-A1', 50, 60]]));
  await page.getByText('1 siap diimpor').waitFor();
  assert.ok(await page.evaluate(() => { const d = document.getElementById('dialog-impor'); return d.scrollWidth <= d.clientWidth; }));
  await foto('impor-hp');
  await page.goto(`${k.SITUS}jadwal.html`);
  await page.getByRole('button', { name: 'Hapus: PIM Nanti' }).click();
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await page.getByText('Periode ini sudah berisi siswa').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();

  const t = await k.buka();
  await t.masuk('tutorsatu', 'tutorkuat1');
  await t.page.waitForURL('**/beranda.html');
  await t.page.goto(`${k.SITUS}siswa.html`);
  await t.page.waitForURL((u) => !u.pathname.endsWith('siswa.html'));
  await t.ctx.close();
});
