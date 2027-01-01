// Rekap Nilai: hitungan, nilai kosong, isi Excel, sambungan ke Input Nilai, dan HP.
import test from 'node:test';
import assert from 'node:assert/strict';
import bacaExcel from 'read-excel-file/node';
import { belumDiisi, hasilPekan, lembarNilai, namaFileNilai, pelajaranKelas } from '../../site/js/lib/rekap-nilai.js';
import { tambahHari } from '../../site/js/lib/tanggal.js';
import { siapkanPeramban } from './peramban.js';

const kini = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10);
const SENIN = tambahHari(kini, 1 - (new Date(`${kini}T00:00:00Z`).getUTCDay() || 7) - 14);
const T = (n) => tambahHari(SENIN, n);
const id = {};
const k = siapkanPeramban(5577, async (x) => {
  const db = x.s.u.admin;
  const satu = await x.s.buatAkun('tutorsatu', 'Tutor Satu'), dua = await x.s.buatAkun('tutordua', 'Tutor Dua');
  [{ id: id.p }] = await db(`insert into periods (name, program, start_date, end_date, status) values ('PIM Kini / Uji','pim',$1,$2,'aktif') returning id`, [SENIN, T(11)]);
  [{ id: id.draf }] = await db(`insert into periods (name, program, start_date, end_date) values ('PIM Draf','pim',$1,$2) returning id`, [T(28), T(53)]);
  for (const [slot, ruang, tutor, mapel, kelas] of [['I', 'Ruang 1', satu, 'Speaking 1', 'TAM-A1'], ['II', 'Ruang 1', dua, 'Speaking 2', 'TAM-A1'], ['IV', 'Ruang 1', satu, 'Grammar', 'TAM-A1'], ['V', 'Ruang 1', dua, 'Grammar', 'SMP/A1']]) {
    const [{ id: j }] = await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject, class_code)
      select $1, l.id, r.id, $2, $3, $4 from lesson_slots l, rooms r where l.name = $5 and l.program = 'intensive' and r.name = $6 returning id`, [id.p, tutor, mapel, kelas, slot, ruang]);
    await db(`insert into class_sessions (schedule_id, period_id, slot_id, room_id, original_tutor_id, assigned_tutor_id, subject, class_code, session_date, starts_at, ends_at, tolerance_minutes)
      select c.id, c.period_id, c.slot_id, c.room_id, c.tutor_id, c.tutor_id, c.subject, c.class_code, d::date, (d::date + l.start_time) at time zone 'Asia/Makassar', (d::date + l.end_time) at time zone 'Asia/Makassar', 0
        from schedules c join lesson_slots l on l.id = c.slot_id, generate_series($2::date + 1, $2::date + 11, interval '1 day') d where c.id = $1 and extract(isodow from d) <= 4`, [j, SENIN]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select add_students($1,$2)', [id.p, [
    { full_name: 'Siswa Satu', gender: 'L', class_code: 'TAM-A1', pt_grammar: 40, pt_speaking: 60 }, { full_name: '=2+2 Siswa', class_code: 'TAM-A1' }, { full_name: 'Siswa Tiga', class_code: 'SMP/A1' }]]);
  const [{ id: e }] = await db(`select e.id from enrollments e join students s on s.id = e.student_id where full_name = 'Siswa Satu'`);
  await db(`update enrollments set stopped_on = $1 where id = (select e.id from enrollments e join students s on s.id = e.student_id where full_name = 'Siswa Tiga')`, [T(7)]);
  const isi = [['speaking 1', 'awal', 0, 70], ['speaking 1', 'harian', 1, 75], ['speaking 1', 'harian', 2, 76], ['speaking 1', 'harian', 3, 78], ['speaking 2', 'harian', 1, 71], ['speaking 2', 'harian', 2, 72], ['speaking', 'ujian', 4, 80],
    ['grammar', 'harian', 1, 50], ['grammar', 'harian', 2, 0]];
  for (const [s, j, n, v] of isi) await db('insert into grades (enrollment_id, subject, kind, graded_on, score) values ($1,$2,$3,$4,$5)', [e, s, j, T(n), v]);
});

test('hitungan rekap: Speaking digabung, kosong dihitung per tutor, nama lembar Excel aman', () => {
  const kol = (subject, kind, date, week, tutors, group = subject) => ({ subject, name: subject, group, kind, date, week, opens_on: date, tutors });
  const kelas = { class_code: 'A/1', students: [{ id: 1, full_name: 'X', stopped_on: null, scores: { 'speaking 1|harian|2027-01-05': 75, 'speaking 2|harian|2027-01-05': 72, 'speaking|ujian|2027-01-08': 80 } }, { id: 2, full_name: 'Y', stopped_on: '2027-01-06', scores: {} }],
    columns: [kol('speaking 1', 'harian', '2027-01-05', 1, ['S'], 'speaking'), kol('speaking 2', 'harian', '2027-01-05', 1, ['D'], 'speaking'), kol('speaking', 'ujian', '2027-01-08', 1, ['S']), kol('grammar', 'harian', '2027-02-05', 5, ['G'])] };
  const [g, s] = pelajaranKelas(kelas);
  assert.deepEqual([g.kunci, s.kunci, s.pekan], ['grammar', 'speaking', [1]]);
  assert.deepEqual(hasilPekan(s, 1, kelas.students[0], '2027-01-10'), { harian: 74, ujian: 80, akhir: 77 }); // (75+72)/2 = 73,5
  assert.deepEqual(hasilPekan(s, 1, kelas.students[1], '2027-01-10'), { harian: null, ujian: 0, akhir: null });
  assert.deepEqual(belumDiisi([kelas], '2027-01-10').map((b) => [b.nama, b.tutors, b.jumlah]), [['speaking 1', ['S'], 1], ['speaking 2', ['D'], 1]]);
  const nama = lembarNilai([kelas, { ...kelas, class_code: 'A?1' }, { ...kelas, class_code: 'Rekap' }, { class_code: 'Kosong', students: [], columns: [] }], '2027-01-10').map((l) => l.sheet);
  assert.deepEqual(nama, ['Rekap', 'A 1', 'A 1 2', 'Rekap 2']);
  assert.equal(namaFileNilai('PIM Kini / Uji'), 'nilai-pim-kini-uji.xlsx');
});

test('halaman rekap, nilai kosong, Excel, dan sambungan antarmenu', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('rekap-nilai');
  await page.locator('#baris').getByText('Siswa Satu').waitFor().catch(() => {});
  await page.selectOption('#kelas', 'TAM-A1');
  await page.selectOption('#pelajaran', 'speaking');
  const baris = page.locator('#baris tr', { hasText: 'Siswa Satu' });
  assert.deepEqual(await page.locator('#kepala th').allTextContents(), ['Nama', 'Minggu 1', 'Minggu 2']);
  assert.match(await baris.locator('td').nth(1).textContent(), /^77Harian 74, Exam 80$/); // (76+72)/2 = 74
  assert.equal(await baris.locator('td').nth(2).textContent(), '-');
  await page.selectOption('#pelajaran', 'grammar');
  assert.match(await baris.locator('td').nth(1).textContent(), /^-Harian 25, Exam -$/);
  await page.selectOption('#pelajaran', 'speaking');
  await foto('rekap-nilai');
  const belum = await page.locator('#belum li').allTextContents();
  assert.ok(belum.some((t) => /TAM-A1, Speaking 1.*diisi Tutor Satu/.test(t)), belum.join('\n'));
  assert.ok(belum.some((t) => /TAM-A1, Exam Speaking.*diisi Tutor Dua/.test(t)) && belum.some((t) => /SMP\/A1, Grammar.*4 nilai kosong/.test(t)), belum.join('\n'));

  const [u] = await Promise.all([page.waitForEvent('download'), page.click('#xlsx')]);
  assert.equal(u.suggestedFilename(), 'nilai-pim-kini-uji.xlsx');
  const potongan = [];
  for await (const b of await u.createReadStream()) potongan.push(b);
  const buku = await bacaExcel(Buffer.concat(potongan));
  assert.deepEqual(buku.map((l) => l.sheet), ['Rekap', 'SMP A1', 'TAM-A1']);
  const [kepala, ...isi] = buku[0].data;
  assert.deepEqual(kepala, ['Kelas', 'Nama', 'L/P', 'PT Grammar', 'PT Speaking', 'Berhenti mulai', 'Grammar Minggu 1', 'Grammar Minggu 2', 'Speaking Minggu 1', 'Speaking Minggu 2']);
  assert.deepEqual(isi.find((b) => b[1] === 'Siswa Satu'), ['TAM-A1', 'Siswa Satu', 'L', 40, 60, null, null, null, 77, null]);
  assert.ok(isi.some((b) => b[1] === '=2+2 Siswa')); // tetap teks, bukan rumus
  const a1 = buku[2].data, satu = a1.find((b) => b[0] === 'Siswa Satu'), mulai = a1[0].indexOf('Speaking, Minggu 1');
  assert.deepEqual(satu.slice(mulai, mulai + 11), [70, 75, 76, 78, null, 71, 72, null, 74, 80, 77]);
  assert.match(a1[1][mulai], /^Speaking 1 .*\(tidak dihitung\)$/);

  await page.getByRole('link', { name: 'Buka nilai: TAM-A1, Exam Speaking, Minggu 2, Tutor Dua' }).click();
  await page.waitForURL('**/nilai.html?*');
  await page.locator('#baris').getByText('Siswa Satu').waitFor();
  assert.equal(await page.locator('#pelajaran option:checked').textContent(), 'Speaking 2');
  assert.equal(await page.locator('#pekan [aria-pressed=true]').textContent(), 'Minggu 2');
  await page.locator('#jalur').getByRole('link', { name: 'Rekap Nilai' }).click();
  await page.selectOption('#periode', { label: 'PIM Draf (Draf, belum aktif)' });
  await page.getByText('PIM Draf belum diaktifkan').waitFor();
  assert.equal(await page.isDisabled('#xlsx'), true);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('HP 360 px', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf(`rekap-nilai.html?periode=${id.p}`, 360, { colorScheme: 'dark' });
  await page.locator('#kelas').selectOption('TAM-A1');
  await page.locator('#pelajaran').selectOption('speaking');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator('#baris').scrollIntoViewIfNeeded();
  await foto('rekap-nilai-hp');
  assert.deepEqual(konsol, []);
  await ctx.close();
});
