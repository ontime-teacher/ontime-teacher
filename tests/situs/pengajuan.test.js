// PG-005, PG-006, PG-008 di Chrome dengan database dari migrasi (TC-031 sampai TC-035, TC-039, TC-053).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { bisaDikoreksi } from '../../site/js/lib/sesi-tutor.js';
import { siapkanPeramban } from './peramban.js';

const T = '2027-01-12';
const KINI = new Date(`${T}T14:00:00+08:00`);
const GAMBAR = fileURLToPath(new URL('../../site/img/ikon-180.png', import.meta.url));
const id = {};
const k = siapkanPeramban(5589, async (x) => {
  const db = x.s.u.admin;
  await x.s.u.jam('2027-01-11T00:00:00+08:00');
  for (const [u, n] of [['tutorsatu', 'Tutor Satu'], ['tutordua', 'Tutor Dua']]) id[u] = await x.s.buatAkun(u, n);
  const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-31') returning id`);
  for (const [jam, tutor, mapel] of [['I', 'tutorsatu', 'Grammar'], ['II', 'tutorsatu', 'Writing'], ['IV', 'tutorsatu', 'Speaking'], ['V', 'tutordua', 'Listening']]) {
    await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
      select $1, l.id, r.id, $2, $3 from lesson_slots l, rooms r where l.name = $4 and r.name = 'Ruang 1'`, [p, id[tutor], mapel, jam]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select activate_period($1)', [p]);
  await x.s.u.jam(KINI.toISOString());
  await db('select private.run_status_tasks()');
});
const db = (sql, p) => k.s.u.admin(sql, p);
const sesi = async (mapel, tanggal = T) => (await db('select id from class_sessions where subject = $1 and session_date = $2', [mapel, tanggal]))[0].id;
const hadir = async (s) => (await db('select status, late_minutes, review_status, review_note from attendance where session_id = $1', [s]))[0];

async function buka(user, alamat, lebar = 360) {
  k.s.kini = +KINI;
  const b = await k.buka(lebar);
  await b.page.clock.install({ time: KINI });
  await b.masuk(user, user === 'admin' ? 'adminkuat1' : 'tutorkuat1');
  await b.page.waitForURL(/(dasbor|beranda)\.html/);
  await b.page.goto(k.SITUS + alamat);
  await b.page.locator('#konten').waitFor();
  return b;
}
const muatLebar = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('batas koreksi mengikuti pengaturan dan status', () => {
  const s = (isi = {}) => ({ is_cancelled: false, is_replaced: false, status: 'tidak_hadir', starts_at: `${T}T08:00:00+08:00`, ends_at: `${T}T09:30:00+08:00`, ...isi });
  const pada = (t) => +new Date(`${t}+08:00`);
  assert.deepEqual([`${T}T07:59:59`, `${T}T08:00:00`, '2027-01-15T09:30:00', '2027-01-15T09:30:01'].map((t) => bisaDikoreksi(s(), 3, pada(t))), [false, true, true, false]);
  for (const isi of [{ is_cancelled: true }, { is_replaced: true }, { status: 'tepat_waktu' }]) assert.equal(bisaDikoreksi(s(isi), 3, pada(`${T}T10:00:00`)), false);
});

test('TC-032, TC-033, TC-039: riwayat, koreksi dengan foto, koneksi putus, lalu disetujui staf', async () => {
  const { ctx, page, konsol, foto } = await buka('tutorsatu', 'riwayat.html');
  await page.locator('#isi').waitFor();
  assert.deepEqual(await page.locator('#angka dd').allTextContents(), ['5', '0', '0', '5', '0', '0%']);
  assert.equal(await page.locator('#daftar li').count(), 6); // termasuk Speaking yang sedang berjalan
  assert.equal(await page.getByText('Listening').count(), 0);
  assert.equal(await page.isDisabled('#bulan-sesudah'), true);
  assert.ok(await muatLebar(page));
  await foto('riwayat-hp');
  await page.click('#bulan-sebelum');
  await page.getByText('Belum ada kelas yang sudah mulai pada bulan ini').waitFor();
  assert.deepEqual(await page.locator('#angka dd').allTextContents(), ['0', '0', '0', '0', '0', '-']);
  await page.click('#bulan-sesudah');
  await page.locator('#daftar li', { hasText: '12 Januari 2027' }).filter({ hasText: 'Grammar' }).getByText('Ajukan koreksi').click();

  const s = await sesi('Grammar');
  await page.locator('#koreksi-isi').waitFor();
  assert.equal(await page.inputValue('#sesi'), s);
  assert.match(await page.textContent('#bantu-jam'), /07\.45.*09\.30/);
  await page.click('#form-koreksi [type=submit]');
  assert.deepEqual(await page.locator('#form-koreksi .salah').allTextContents(), ['', 'Isi jam datang.', 'Isi alasan minimal 5 karakter.', 'Pilih satu foto bukti.']);
  await page.fill('#jam', '09:30');
  await page.fill('#alasan', 'Kamera HP saya rusak');
  await page.setInputFiles('#foto', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('bukan gambar') });
  await page.getByText('Foto ini tidak bisa dibaca').waitFor();
  await page.setInputFiles('#foto', GAMBAR);
  await page.locator('#pratinjau').waitFor();
  await page.click('#form-koreksi [type=submit]');
  await page.getByText('Isi jam antara 07.45 dan sebelum 09.30.').waitFor();
  await page.fill('#jam', '08:10');
  await foto('koreksi-hp');
  assert.ok(await muatLebar(page));

  k.putus = 'submit_correction';
  await page.click('#form-koreksi [type=submit]');
  await page.getByText('Tidak bisa terhubung').waitFor();
  assert.equal(await page.inputValue('#alasan'), 'Kamera HP saya rusak');
  k.putus = null;
  await page.click('#form-koreksi [type=submit]');
  await page.getByText('Pengajuan terkirim. Tunggu keputusan').waitFor();
  const [r, ...lebih] = await db('select * from requests');
  assert.equal(lebih.length, 0);
  assert.deepEqual([r.status, r.session_id, r.photo_path], ['menunggu', s, `${id.tutorsatu}/koreksi/${r.id}.jpg`]);
  assert.equal((await db(`select * from storage.objects where name like '%koreksi%'`)).length, 1);
  assert.equal(k.s.foto.isi.subarray(0, 2).toString('hex'), 'ffd8');
  await page.waitForFunction((x) => ![...document.querySelector('#sesi').options].some((o) => o.value === x), s); // tidak bisa diajukan dua kali
  await page.click('#daftar >> text=Lihat foto');
  await page.waitForFunction(() => document.querySelector('.tempat-foto img')?.naturalWidth > 0);
  assert.equal((await hadir(s)).status, 'tidak_hadir');
  assert.deepEqual(konsol, []);
  await ctx.close();

  const staf = await buka('admin', 'dasbor.html', 1280);
  await staf.page.click('text=Buka Pemeriksaan');
  await staf.page.waitForURL('**/pemeriksaan.html?tab=koreksi');
  const kartu = staf.page.locator('#daftar li');
  assert.match(await kartu.textContent(), /Tutor Satu.*Grammar.*08\.10.*Kamera HP saya rusak/);
  await staf.page.getByText('Koreksi (1)').waitFor();
  await kartu.getByText('Lihat foto').click();
  await staf.page.waitForFunction(() => document.querySelector('.tempat-foto img')?.naturalWidth > 0);
  await staf.foto('pemeriksaan');
  await kartu.getByText('Setujui').click();
  assert.equal(await staf.page.inputValue('#jam'), '08:10');
  await staf.page.fill('#jam', '08:07');
  await staf.page.click('#kirim-putusan');
  await staf.page.getByText('Tidak ada koreksi yang menunggu').waitFor();
  assert.deepEqual(await hadir(s), { status: 'terlambat', late_minutes: 7, review_status: 'disetujui', review_note: null });
  assert.deepEqual(staf.konsol, []);
  await staf.ctx.close();
});

test('TC-031, TC-053: menolak wajib beralasan; yang sudah diputuskan orang lain ditolak', async () => {
  const s = await sesi('Speaking');
  const [{ id: a }] = await db(`insert into attendance (session_id, tutor_id, status, checked_in_at, late_minutes, gps, distance_m, review_status, review_reasons)
    values ($1,$2,'terlambat',uji.now(),30,'di_luar',2400,'perlu_dicek','{di_luar_area,selfie_tidak_ada}') returning id`, [s, id.tutorsatu]);
  const { ctx, page, konsol } = await buka('admin', 'pemeriksaan.html', 360);
  const kartu = page.locator('#daftar li');
  await kartu.waitFor();
  assert.match(await kartu.textContent(), /Di luar area gedung, Selfie tidak ada.*2,4 km.*Selfie tidak ada/);
  assert.ok(await muatLebar(page));
  await kartu.getByText('Tolak').click();
  assert.equal(await page.isVisible('#kolom-jam'), false);
  await page.click('#kirim-putusan');
  await page.getByText('Isi alasan minimal 3 karakter.').waitFor();
  await page.fill('#catatan', 'Bukan di kelas');
  await page.click('#kirim-putusan');
  await page.getByText('Tidak ada absen yang perlu dicek').waitFor();
  assert.deepEqual(await hadir(s), { status: 'tidak_hadir', late_minutes: 0, review_status: 'ditolak', review_note: 'Bukan di kelas' });

  await db(`update attendance set status = 'tepat_waktu', review_status = 'perlu_dicek' where id = $1`, [a]);
  await page.reload();
  await kartu.getByText('Setujui').click();
  await db(`update attendance set review_status = 'disetujui' where id = $1`, [a]);
  await page.click('#kirim-putusan');
  await page.getByText('Data sudah diproses orang lain.').waitFor();
  await page.getByText('Tidak ada absen yang perlu dicek').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('TC-034: lapor sakit dikonfirmasi dulu, menandai kelas, dan memberi tahu staf', async () => {
  const { ctx, page, konsol, foto } = await buka('tutorsatu', 'pengajuan.html?jenis=sakit');
  await page.getByText('Tidak perlu menulis diagnosis.').waitFor();
  await page.fill('#dari', '2027-01-13');
  await page.locator('#dari').dispatchEvent('change');
  assert.equal(await page.inputValue('#sampai'), '2027-01-13');
  await page.fill('#sampai', '2027-01-12');
  await page.click('#kirim-absen');
  await page.getByText('Tidak boleh sebelum tanggal mulai.').waitFor();
  await page.fill('#sampai', '2027-01-13');
  await page.click('#kirim-absen');
  await page.click('#dialog-konfirmasi [value=batal]');
  assert.equal((await db(`select * from requests where type = 'sakit'`)).length, 0);
  await page.click('#kirim-absen');
  await foto('sakit-hp');
  await page.click('#dialog-konfirmasi [value=lanjut]');
  await page.getByText('3 kelas ditandai Sakit. Jangan lupa cari pengganti.').waitFor();
  assert.equal((await hadir(await sesi('Grammar', '2027-01-13'))).status, 'sakit');
  assert.equal((await db(`select * from whatsapp_logs where type = 'sakit'`)).length, 1);
  await page.fill('#dari', '2027-01-13');
  await page.fill('#sampai', '2027-01-13');
  await page.click('#kirim-absen');
  await page.click('#dialog-konfirmasi [value=lanjut]');
  await page.getByText('Sudah ada pengajuan untuk tanggal itu.').waitFor();
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('TC-035: izin menunggu tidak mengubah kelas, terlambat ditolak, dan baru berlaku setelah disetujui', async () => {
  const { ctx, page, konsol } = await buka('tutorsatu', 'pengajuan.html?jenis=izin', 1280);
  await page.fill('#alasan-absen', 'Acara keluarga');
  await page.click('#kirim-absen'); // hari ini: kelas pertama sudah mulai
  await page.getByText('Izin harus diajukan sebelum kelas pertama dimulai.').waitFor();
  await page.fill('#dari', '2027-01-14');
  await page.fill('#sampai', '2027-01-14');
  await page.click('#kirim-absen');
  await page.getByText('Pengajuan terkirim. Jangan lupa cari pengganti.').waitFor();
  const s = await sesi('Grammar', '2027-01-14');
  assert.equal(await hadir(s), undefined);
  const staf = await buka('admin', 'pemeriksaan.html?tab=izin', 1280);
  await staf.page.locator('#daftar li').getByText('Setujui').click();
  await staf.page.click('#kirim-putusan');
  await staf.page.getByText('Tidak ada izin yang menunggu').waitFor();
  assert.equal((await hadir(s)).status, 'izin');
  await page.reload();
  assert.match(await page.locator('#daftar li', { hasText: 'Acara keluarga' }).textContent(), /Izin.*14 Jan 2027.*Disetujui/);
  assert.deepEqual([...konsol, ...staf.konsol], []);
  await staf.ctx.close();
  await ctx.close();
});
