// Menu Input Nilai: rata-rata, simpan otomatis, koneksi putus, kotak terkunci, Speaking bersama, staf, dan HP.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bacaNilai, nilaiPekan, pekanKini, saranUjian } from '../../site/js/lib/nilai.js';
import { tambahHari } from '../../site/js/lib/tanggal.js';
import { siapkanPeramban } from './peramban.js';

const kini = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10);
const hari = new Date(`${kini}T00:00:00Z`).getUTCDay() || 7;
const SENIN = tambahHari(kini, 1 - hari - 14); // dua pekan sudah selesai, pekan ke-3 sedang berjalan
const SELASA = tambahHari(SENIN, 1), RABU = tambahHari(SENIN, 2), KAMIS = tambahHari(SENIN, 3), JUMAT = tambahHari(SENIN, 4);
const id = {};
const k = siapkanPeramban(5576, async (x) => {
  const db = x.s.u.admin;
  id.satu = await x.s.buatAkun('tutorsatu', 'Tutor Satu');
  id.dua = await x.s.buatAkun('tutordua', 'Tutor Dua');
  id.baru = await x.s.buatAkun('tutorbaru', 'Tutor Baru');
  [{ id: id.p }] = await db(`insert into periods (name, program, start_date, end_date, status) values ('PIM Kini','pim',$1,$2,'aktif') returning id`, [SENIN, tambahHari(SENIN, 25)]);
  for (const [slot, ruang, tutor, mapel, kelas] of [['I', 'Ruang 1', id.satu, 'Speaking 1', 'TAM-A1'], ['II', 'Ruang 1', id.dua, 'Speaking 2', 'TAM-A1'], ['IV', 'Ruang 1', id.satu, 'Grammar', 'TAM-A2']]) {
    const [{ id: j }] = await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject, class_code)
      select $1, l.id, r.id, $2, $3, $4 from lesson_slots l, rooms r where l.name = $5 and l.program = 'intensive' and r.name = $6 returning id`, [id.p, tutor, mapel, kelas, slot, ruang]);
    await db(`insert into class_sessions (schedule_id, period_id, slot_id, room_id, original_tutor_id, assigned_tutor_id, subject, class_code, session_date, starts_at, ends_at, tolerance_minutes)
      select c.id, c.period_id, c.slot_id, c.room_id, c.tutor_id, c.tutor_id, c.subject, c.class_code, d::date, (d::date + l.start_time) at time zone 'Asia/Makassar', (d::date + l.end_time) at time zone 'Asia/Makassar', 0
        from schedules c join lesson_slots l on l.id = c.slot_id, generate_series($2::date + 1, $2::date + 25, interval '1 day') d where c.id = $1 and extract(isodow from d) <= 4`, [j, SENIN]);
  }
  await x.s.u.sebagai(x.idAdmin, 'select add_students($1,$2)', [id.p, [['Siswa Satu', 'TAM-A1'], ['Siswa Dua Dengan Nama Panjang Sekali', 'TAM-A1'], ['Siswa Tiga', 'TAM-A1']].map(([full_name, class_code]) => ({ full_name, class_code }))]);
  await db(`update enrollments set stopped_on = $1 where student_id = (select id from students where full_name = 'Siswa Tiga')`, [RABU]);
});
const db = (sql, p) => k.s.u.admin(sql, p);
const nilai = async () => Object.fromEntries((await db('select d.full_name, d.subject, d.kind, d.graded_on::text t, d.score from grade_details d')).map((r) => [`${r.full_name}|${r.subject}|${r.kind}|${r.t}`, r.score]));
const masukTutor = async (nama, lebar, konteks) => {
  const b = await k.buka(lebar, konteks);
  await b.masuk(nama, 'tutorkuat1');
  await b.page.waitForURL('**/beranda.html');
  await b.page.locator('#menu').getByRole('link', { name: 'Nilai', exact: true }).click();
  await b.page.waitForURL('**/nilai.html*');
  b.baris = (n) => b.page.locator('#baris tr', { hasText: n });
  b.kotak = (n, ke) => b.baris(n).locator('td').nth(ke).locator('input'); // 1 = Senin, 5 = Exam
  b.akhir = (n) => b.baris(n).locator('td').last().textContent();
  b.tersimpan = () => b.page.locator('#status', { hasText: 'Semua nilai tersimpan' }).waitFor();
  return b;
};

test('hitungan pekan: kosong diabaikan, berhenti 0, Speaking digabung, dibulatkan tiap langkah', () => {
  assert.deepEqual(['', ' 75 ', '0', '100', '101', '-1', '7a', '75,5'].map(bacaNilai), [null, 75, 0, 100, undefined, undefined, undefined, undefined]);
  const kol = [['awal', '2027-01-04'], ['harian', '2027-01-05'], ['harian', '2027-01-06'], ['harian', '2027-01-07'], ['ujian', '2027-01-08']].map(([kind, date]) => ({ kind, date, week: 1, opens_on: kind === 'ujian' ? '2027-01-07' : date }));
  const hitung = (isi, pasangan, henti = null, hari = '2027-01-08') => nilaiPekan(kol, { stopped_on: henti }, (x) => isi[x.date] ?? null, pasangan, hari);
  assert.deepEqual(hitung({ '2027-01-04': 0, '2027-01-05': 75, '2027-01-06': 76, '2027-01-08': 80 }), { harian: 76, ujian: 80, akhir: 78 }); // 75,5 -> 76
  assert.equal(hitung({ '2027-01-05': 75 }).akhir, null);
  assert.equal(hitung({ '2027-01-08': 80 }).akhir, null);
  assert.equal(hitung({ '2027-01-05': 70, '2027-01-08': 80 }, 75).akhir, 77); // (70+75)/2 = 72,5 -> 73, lalu (73+80)/2 = 76,5 -> 77
  assert.deepEqual(hitung({ '2027-01-05': 75, '2027-01-06': 75 }, undefined, '2027-01-06'), { harian: 25, ujian: 0, akhir: 13 });
  assert.equal(hitung({ '2027-01-05': 75 }, undefined, '2027-01-07', '2027-01-06').harian, 75); // tanggal berhenti belum tiba
  assert.equal(pekanKini(kol, '2027-01-20'), 1);
  assert.equal(saranUjian('pronunciation')[0][1], '60-80');
});

test('tutor mengisi: saran tampil, tersimpan sendiri, rata-rata, kotak terkunci, Enter turun', async () => {
  const t = await masukTutor('tutorsatu');
  await t.baris('Siswa Satu').waitFor();
  assert.deepEqual(await t.page.locator('#kelas option').allTextContents(), ['TAM-A1', 'TAM-A2']);
  assert.deepEqual(await t.page.locator('#pelajaran option').allTextContents(), ['Speaking 1']);
  assert.match(await t.page.textContent('#saran'), /70-79.*50.*60-85/);
  assert.equal(await t.page.locator('#pekan [aria-pressed=true]').textContent(), 'Minggu 3');
  await t.page.getByRole('button', { name: 'Minggu 1' }).click();
  assert.equal(await t.page.locator('#kepala th').count(), 7);
  assert.equal(await t.page.locator('#kepala th').nth(5).textContent(), 'Exam');
  await t.kotak('Siswa Satu', 1).fill('70');
  await t.kotak('Siswa Satu', 2).fill('95'); // di luar saran tetap boleh
  await t.kotak('Siswa Satu', 2).press('Enter');
  assert.match(await t.page.evaluate(() => document.activeElement.getAttribute('aria-label')), /Siswa Tiga/); // urut nama: Dua, Satu, Tiga
  await t.tersimpan();
  await t.kotak('Siswa Satu', 3).fill('75');
  await t.kotak('Siswa Satu', 5).fill('80');
  await t.kotak('Siswa Satu', 5).blur();
  await t.tersimpan();
  assert.equal(await t.akhir('Siswa Satu'), '83'); // (95+75)/2 = 85, lalu (85+80)/2 = 82,5
  const isi = await nilai();
  assert.deepEqual([isi[`Siswa Satu|speaking 1|awal|${SENIN}`], isi[`Siswa Satu|speaking 1|harian|${SELASA}`], isi[`Siswa Satu|speaking|ujian|${JUMAT}`]], [70, 95, 80]);

  // Siswa Tiga berhenti hari Rabu: Rabu, Kamis, dan Exam otomatis 0
  assert.deepEqual(await t.baris('Siswa Tiga').locator('.nilai-tetap').allTextContents(), ['0', '0', '0']);
  await t.page.getByText('Berhenti mulai').waitFor();

  // Angka salah tidak dikirim dan menahan pindah minggu
  await t.kotak('Siswa Satu', 4).fill('175');
  await t.kotak('Siswa Satu', 4).blur();
  await t.page.locator('#status', { hasText: '1 nilai belum tersimpan. Isi angka bulat' }).waitFor();
  await t.foto('nilai-salah');
  await t.page.getByRole('button', { name: 'Minggu 2' }).click();
  await t.page.locator('#toast', { hasText: 'bertanda merah' }).waitFor();
  assert.equal(await t.page.locator('#pekan [aria-pressed=true]').textContent(), 'Minggu 1');
  await t.kotak('Siswa Satu', 4).fill('');
  await t.kotak('Siswa Satu', 4).blur();
  await t.foto('nilai-komputer');

  // Pekan genap: ujian Speaking milik tutor Speaking 2
  await t.page.getByRole('button', { name: 'Minggu 2' }).click();
  assert.equal(await t.kotak('Siswa Satu', 4).count(), 1);
  assert.equal(await t.kotak('Siswa Satu', 5).count(), 0);
  await t.page.getByText('diisi oleh tutor lain').waitFor();
  await t.page.getByRole('button', { name: 'Minggu 4' }).click();
  assert.equal(await t.page.locator('#baris input').count(), 0);
  await t.page.selectOption('#kelas', { label: 'TAM-A2' });
  await t.page.getByText('Belum ada siswa di kelas ini. Hubungi Staff Akademik.').waitFor();
  assert.deepEqual(t.konsol, []);
  await t.ctx.close();
});

test('koneksi putus: nilai tidak hilang, pindah kelas ditahan, lalu tersimpan saat dicoba lagi', async () => {
  const t = await masukTutor('tutorsatu');
  await t.page.getByRole('button', { name: 'Minggu 1' }).click();
  k.putus = 'rpc/save_grades';
  await t.kotak('Siswa Dua', 2).fill('77');
  await t.kotak('Siswa Dua', 2).blur();
  await t.page.locator('#status', { hasText: '1 nilai belum tersimpan. Tidak bisa terhubung' }).waitFor();
  await t.foto('nilai-putus');
  await t.page.selectOption('#kelas', { label: 'TAM-A2' });
  await t.page.locator('#toast', { hasText: 'Nilai belum tersimpan' }).waitFor();
  assert.equal(await t.page.locator('#kelas option:checked').textContent(), 'TAM-A1');
  await t.page.getByRole('button', { name: 'Minggu 2' }).click();
  await t.page.getByRole('button', { name: 'Minggu 1' }).click();
  assert.equal(await t.kotak('Siswa Dua', 2).inputValue(), '77'); // tetap ada meski bolak-balik minggu
  const tanya = t.page.waitForEvent('dialog');
  const tutup = t.page.close({ runBeforeUnload: true });
  const d = await tanya;
  assert.equal(d.type(), 'beforeunload');
  await d.dismiss();
  await tutup;
  k.putus = null;
  await t.page.getByRole('button', { name: 'Simpan lagi' }).click();
  await t.tersimpan();
  assert.equal((await nilai())[`Siswa Dua Dengan Nama Panjang Sekali|speaking 1|harian|${SELASA}`], 77);

  // Siswa dipindah staf saat tutor sedang mengisi: pesan jelas, lalu daftar dimuat ulang
  await db(`update enrollments set class_code = 'TAM-A2' where student_id = (select id from students where full_name like 'Siswa Dua%')`);
  await t.kotak('Siswa Dua', 3).fill('70');
  await t.kotak('Siswa Dua', 3).blur();
  await t.page.getByText('Ada nilai yang sudah tidak bisa diisi').waitFor();
  await t.page.getByRole('button', { name: 'Muat ulang nilai' }).click();
  await t.baris('Siswa Dua').waitFor({ state: 'detached' });
  await db(`update enrollments set class_code = 'TAM-A1' where student_id = (select id from students where full_name like 'Siswa Dua%')`);
  await t.ctx.close();
});

test('tutor pasangan melihat ujian bersama tanpa bisa mengubahnya, di HP 360 px', async () => {
  const t = await masukTutor('tutordua', 360, { colorScheme: 'dark' });
  await t.page.getByRole('button', { name: 'Minggu 1' }).click();
  assert.deepEqual(await t.baris('Siswa Satu').locator('.nilai-tetap').allTextContents(), ['80']);
  assert.equal(await t.akhir('Siswa Satu'), '83'); // harian baru dari Speaking 1
  await t.kotak('Siswa Satu', 2).fill('71');
  await t.kotak('Siswa Satu', 2).blur();
  await t.tersimpan();
  assert.equal(await t.akhir('Siswa Satu'), '79'); // (85+71)/2 = 78, lalu (78+80)/2
  assert.ok(await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // Kelima menu muat tanpa terpotong
  assert.ok(await t.page.evaluate(() => [...document.querySelectorAll('#menu a')].every((a) => a.scrollWidth <= a.clientWidth)));
  await t.page.evaluate(() => scrollTo(0, 0));
  await t.foto('nilai-hp-atas');
  await t.baris('Siswa Satu').scrollIntoViewIfNeeded();
  await t.foto('nilai-hp');
  assert.deepEqual(t.konsol, []);
  await t.ctx.close();
});

test('staf memperbaiki nilai tutor dan perubahannya masuk Log; tutor tanpa kelas mendapat penjelasan', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf(`nilai.html?periode=${id.p}&kelas=TAM-A1&pelajaran=speaking+1`);
  await page.getByRole('button', { name: 'Minggu 1' }).click();
  assert.deepEqual(await page.locator('#pelajaran option').allTextContents(), ['Speaking 1', 'Speaking 2']);
  const kotak = page.locator('#baris tr', { hasText: 'Siswa Satu' }).locator('input').nth(1);
  assert.equal(await kotak.inputValue(), '95');
  await kotak.fill('79');
  await kotak.blur();
  await page.locator('#status', { hasText: 'Semua nilai tersimpan' }).waitFor();
  await foto('nilai-staf');
  await page.goto(`${k.SITUS}log.html?tab=perubahan`);
  await page.locator('#baris').getByText('Nilai siswa').first().waitFor();
  const log = await page.textContent('#baris');
  for (const t of ['Siswa Satu, TAM-A1, speaking 1', 'Nilai: 95 menjadi 79', 'Diisi oleh: Tutor Satu menjadi']) assert.ok(log.includes(t), t);
  assert.deepEqual(konsol, []);
  await ctx.close();
  const t = await masukTutor('tutorbaru', 360);
  await t.page.getByText('Belum ada kelas untuk Anda').waitFor();
  await t.ctx.close();
});

test('satu periode tersambung: Jadwal, Data Siswa, Input Nilai, sebelum dan sesudah diaktifkan', async () => {
  const [{ id: draf }] = await db(`insert into periods (name, program, start_date, end_date) values ('PIM Baru','pim',$1,$2) returning id`, [tambahHari(SENIN, 21), tambahHari(SENIN, 46)]);
  const { ctx, page, konsol, foto } = await k.bukaStaf(`jadwal.html?periode=${draf}`);
  const jalur = (n) => page.locator('#jalur').getByRole('link', { name: n, exact: true }).click();
  const menu = (n) => page.locator('#menu').getByRole('link', { name: n, exact: true }).click();
  const periode = () => page.locator('#periode option:checked').textContent();
  await jalur('Input Nilai');
  await page.getByText('PIM Baru belum punya jadwal').waitFor();
  assert.equal(await periode(), 'PIM Baru (Draf, belum aktif)');
  assert.deepEqual(await page.locator('#menu .terbuka a').allTextContents(), ['Data Siswa', 'Input Nilai', 'Rekap Nilai']);
  await k.s.u.sebagai(k.idAdmin, 'select add_students($1,$2)', [draf, [{ full_name: 'Siswa Empat', class_code: 'PIM-B1' }]]);
  await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject, class_code)
    select $1, l.id, r.id, $2, 'Grammar', 'PIM-B1' from lesson_slots l, rooms r where l.name = 'V' and l.program = 'intensive' and r.name = 'Ruang 2'`, [draf, id.baru]);
  await menu('Data Siswa'); // lewat menu samping pun periodenya terbawa
  await page.getByText('Siswa Empat').waitFor();
  assert.equal(await periode(), 'PIM Baru (Draf, belum aktif)');
  await jalur('Input Nilai');
  await page.getByText('Sudah ada 1 baris jadwal dan 1 siswa').waitFor();
  await foto('nilai-draf');
  await k.s.u.sebagai(k.idAdmin, 'select activate_period($1)', [draf]);
  await page.getByRole('link', { name: 'Buka jadwal' }).click();
  await page.waitForURL(`**/jadwal.html?periode=${draf}`);
  await jalur('Input Nilai');
  await page.locator('#baris').getByText('Siswa Empat').waitFor();
  assert.deepEqual([await periode(), await page.locator('#kelas option').allTextContents()], ['PIM Baru', ['PIM-B1']]);
  await page.selectOption('#periode', { label: 'PIM Kini' });
  await page.locator('#baris').getByText('Siswa Satu').waitFor();
  await foto('nilai-periode');
  await jalur('Data Siswa');
  await page.locator('#baris').getByText('Siswa Satu').waitFor();
  assert.equal(await periode(), 'PIM Kini');
  assert.deepEqual(konsol, []);
  await ctx.close();
});
