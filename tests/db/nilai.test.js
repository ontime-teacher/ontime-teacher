// Nilai siswa: kolom dari jadwal, siapa boleh mengisi, ujian Speaking bergantian, pengganti, berhenti, pindah kelas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan } from './siapkan.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = id(1), S1 = id(11), S2 = id(12), G = id(13), L = id(14);
const { admin, sebagai, jam, cron } = await siapkan();
await jam('2027-01-02T10:00+08');
for (const [n, nama, peran] of [[S, 'Staf', 'staff_akademik'], [S1, 'Tutor Satu', 'tutor'], [S2, 'Tutor Dua', 'tutor'], [G, 'Tutor Grammar', 'tutor'], [L, 'Tutor Lain', 'tutor']]) {
  await admin('insert into auth.users (id) values ($1)', [n]);
  await admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password) values ($1,$2,$3,'628110000001',$4,false)`, [n, nama, `akun${n.slice(-2)}`, peran]);
}
const gagal = (janji, pola) => assert.rejects(janji, (e) => { assert.match(`${e.code} ${e.message}`, pola); return true; });
// PIM 4 pekan mulai Senin 4 Jan 2027; ISM menempel pada periode yang sama
const [{ id: P }] = await sebagai(S, `insert into periods (name, start_date, end_date, program) values ('PIM 4 Jan','2027-01-04','2027-01-29','pim') returning id`);
const slot = Object.fromEntries((await admin(`select program || name k, id from lesson_slots`)).map((r) => [r.k, r.id]));
const ruang = (await admin('select id from rooms order by name')).map((r) => r.id);
await sebagai(S, 'select save_schedules($1,$2)', [P, [
  { slot_id: slot.intensiveI, room_id: ruang[0], tutor_id: S1, subject: 'Speaking 1', class_code: 'TAM-A1' },
  { slot_id: slot.intensiveII, room_id: ruang[0], tutor_id: S2, subject: 'Speaking 2', class_code: 'TAM-A1' },
  { slot_id: slot.intensiveIV, room_id: ruang[0], tutor_id: G, subject: 'Grammar', class_code: 'TAM-A1' },
  { slot_id: slot.intensiveIV, room_id: ruang[1], tutor_id: S1, subject: 'Grammar', class_code: 'TAM-A2' },
  { slot_id: (await admin(`select id from lesson_slots where program = 'ism' order by start_time limit 1`))[0].id, room_id: ruang[2], tutor_id: L, subject: 'Speaking', class_code: 'ISM-A1' },
]]);
await sebagai(S, 'select activate_period($1)', [P]);
await sebagai(S, 'select add_students($1,$2)', [P, [['Ani', 'TAM-A1'], ['Beni', 'TAM-A1'], ['Cici', 'TAM-A2'], ['Ani', 'ISM-A1']].map(([full_name, class_code]) => ({ full_name, class_code }))]);
const ikut = Object.fromEntries((await admin('select s.full_name || e.class_code k, e.id from enrollments e join students s on s.id = e.student_id')).map((r) => [r.k, r.id]));
const ANI = ikut['AniTAM-A1'], BENI = ikut['BeniTAM-A1'];
const ambil = async (uid, pel, kelas = 'TAM-A1') => (await sebagai(uid, 'select get_grades($1,$2,$3) g', [P, kelas, pel]))[0].g;
const simpan = (uid, pel, rows, kelas = 'TAM-A1') => sebagai(uid, 'select save_grades($1,$2,$3,$4) n', [P, kelas, pel, rows]);
const n = (enrollment_id, kind, date, score) => ({ enrollment_id, kind, date, score });
const kolom = (g, pekan) => g.columns.filter((c) => c.week === pekan).map((c) => `${c.kind} ${c.date}${c.can_fill ? ' isi' : ''}`);

test('daftar kelas: tutor hanya melihat kelas dan pelajarannya, staf melihat semua', async () => {
  const daftar = async (uid) => (await sebagai(uid, 'select * from list_grade_classes()')).map((r) => `${r.class_code} ${r.subject_name}`);
  assert.deepEqual(await daftar(S1), ['TAM-A1 Speaking 1', 'TAM-A2 Grammar']);
  assert.equal((await daftar(S)).length, 5);
  await gagal(sebagai(id(999), 'select * from list_grade_classes()'), /42501/);
  await gagal(ambil(G, 'speaking 1'), /42501/);
  await gagal(ambil(S1, 'grammar'), /42501/); // Grammar TAM-A1 milik tutor lain
  await gagal(simpan(L, 'grammar', [n(ANI, 'harian', '2027-01-05', 75)]), /42501/);
  assert.deepEqual(await sebagai(S1, 'select * from grades'), []);
  await gagal(sebagai(S, `insert into grades (enrollment_id, subject, kind, graded_on, score) values ($1,'grammar','harian','2027-01-05',1)`, [ANI]), /42501/);
});

test('kolom mengikuti jadwal: Senin pertama terpisah, tanggal yang belum tiba terkunci', async () => {
  await jam('2027-01-05T20:00+08');
  const g = await ambil(S1, 'speaking 1');
  assert.deepEqual(kolom(g, 1), ['awal 2027-01-04 isi', 'harian 2027-01-05 isi', 'harian 2027-01-06', 'harian 2027-01-07', 'ujian 2027-01-08']);
  assert.deepEqual(kolom(g, 2), ['harian 2027-01-11', 'harian 2027-01-12', 'harian 2027-01-13', 'harian 2027-01-14', 'ujian 2027-01-15']);
  assert.deepEqual([...new Set(g.columns.map((c) => c.week))], [1, 2, 3, 4]);
  assert.deepEqual(g.students.map((x) => x.full_name), ['Ani', 'Beni']);
  const ism = await ambil(L, 'speaking', 'ISM-A1');
  assert.deepEqual(kolom(ism, 1), ['harian 2027-01-04 isi', 'harian 2027-01-05 isi', 'harian 2027-01-06', 'harian 2027-01-07', 'ujian 2027-01-08']); // ISM langsung belajar
});

test('simpan, ubah, kosongkan; di luar 0-100 atau kolom terkunci membatalkan semuanya', async () => {
  await simpan(S1, 'speaking 1', [n(ANI, 'awal', '2027-01-04', 70), n(ANI, 'harian', '2027-01-05', 75), n(BENI, 'harian', '2027-01-05', 50)]);
  for (const [baris, pola] of [[n(ANI, 'harian', '2027-01-06', 80), /GRADE_LOCKED/], [n(ANI, 'harian', '2027-01-05', 101), /23514/], [n(ANI, 'harian', '2027-01-05', -1), /23514/],
    [n(ikut['CiciTAM-A2'], 'harian', '2027-01-05', 80), /GRADE_LOCKED/], [n(ANI, 'lain', '2027-01-05', 80), /GRADE_LOCKED/], [n(ANI, 'ujian', '2027-01-05', 80), /GRADE_LOCKED/]]) {
    await gagal(simpan(S1, 'speaking 1', [n(BENI, 'harian', '2027-01-05', 99), baris]), pola);
  }
  await gagal(simpan(S1, 'speaking 1', []), /VALIDATION/);
  let g = await ambil(S1, 'speaking 1');
  assert.deepEqual(g.students.map((x) => x.scores), [{ 'awal|2027-01-04': 70, 'harian|2027-01-05': 75 }, { 'harian|2027-01-05': 50 }]);
  await simpan(S1, 'speaking 1', [n(ANI, 'harian', '2027-01-05', 78), n(ANI, 'awal', '2027-01-04', null), n(BENI, 'harian', '2027-01-05', 50)]);
  g = await ambil(S1, 'speaking 1');
  assert.deepEqual(g.students[0].scores, { 'harian|2027-01-05': 78 });
  // Log hanya mencatat perubahan, bukan pengisian pertama atau nilai yang sama
  const log = await admin(`select actor_id, action, old_value, new_value from audit_logs where entity = 'grades' order by created_at, action desc`);
  assert.deepEqual(log.map((x) => [x.actor_id, x.action]).sort(), [[S1, 'delete'], [S1, 'update']]);
  assert.deepEqual(log.find((x) => x.action === 'update').new_value, { score: 78 });
  assert.equal((await sebagai(S, 'select * from grade_details')).length, 2);
});

test('ujian Speaking bergantian dan nilai harian pasangannya hanya dikirim sebagai rata-rata', async () => {
  await simpan(S2, 'speaking 2', [n(ANI, 'harian', '2027-01-05', 71)]);
  await jam('2027-01-07T20:00+08'); // Kamis: pertemuan terakhir pekan itu, ujian terbuka
  await simpan(S2, 'speaking 2', [n(ANI, 'harian', '2027-01-06', 72)]);
  assert.match(kolom(await ambil(S1, 'speaking 1'), 1).at(-1), /ujian 2027-01-08 isi/);
  assert.match(kolom(await ambil(S2, 'speaking 2'), 1).at(-1), /ujian 2027-01-08$/);
  await simpan(S1, 'speaking 1', [n(ANI, 'ujian', '2027-01-08', 80)]);
  await gagal(simpan(S2, 'speaking 2', [n(ANI, 'ujian', '2027-01-08', 60)]), /GRADE_LOCKED/);
  const dua = (await ambil(S2, 'speaking 2')).students[0], satu = (await ambil(S1, 'speaking 1')).students[0];
  assert.equal(dua.scores['ujian|2027-01-08'], 80); // satu ujian bersama
  assert.equal(dua.scores['harian|2027-01-05'], 71);
  assert.deepEqual([satu.partner, dua.partner], [{ 1: 72 }, { 1: 78 }]); // (71+72)/2 = 71,5 menjadi 72
  await jam('2027-01-14T20:00+08');
  await gagal(simpan(S1, 'speaking 1', [n(ANI, 'ujian', '2027-01-15', 60)]), /GRADE_LOCKED/);
  await simpan(S2, 'speaking 2', [n(ANI, 'ujian', '2027-01-15', 66)]);
});

test('pengganti mengisi hanya pertemuan yang dia gantikan; sesi batal tidak punya kolom', async () => {
  const sesi = async (t) => (await admin(`select id from class_sessions where class_code = 'TAM-A1' and subject = 'Grammar' and session_date = $1`, [t]))[0].id;
  await sebagai(S, 'select set_substitute($1,$2,$3)', [await sesi('2027-01-18'), L, 'Sakit']);
  await sebagai(S, 'select cancel_sessions($1,$2)', ['Libur nasional', [await sesi('2027-01-19')]]);
  await jam('2027-01-21T20:00+08');
  assert.deepEqual(kolom(await ambil(L, 'grammar'), 3), ['harian 2027-01-18 isi', 'harian 2027-01-20', 'harian 2027-01-21', 'ujian 2027-01-22']);
  assert.deepEqual(kolom(await ambil(G, 'grammar'), 3), ['harian 2027-01-18', 'harian 2027-01-20 isi', 'harian 2027-01-21 isi', 'ujian 2027-01-22 isi']);
  assert.deepEqual(kolom(await ambil(S, 'grammar'), 3).filter((x) => x.endsWith('isi')).length, 4);
  await simpan(L, 'grammar', [n(ANI, 'harian', '2027-01-18', 74)]);
  await simpan(S, 'grammar', [n(ANI, 'harian', '2027-01-18', 73)]);
});

test('pengingat Jumat: satu pesan per tutor yang nilainya kosong, tanpa nama siswa, tidak ganda', async () => {
  await jam('2027-01-22T16:00+08');
  const pesan = () => admin(`select p.username, w.body, w.expires_at > uji.now() berlaku from whatsapp_logs w join profiles p on p.id = w.recipient_id where w.type = 'pengingat_nilai' order by 1`);
  await simpan(S, 'grammar', [n(ikut['CiciTAM-A2'], 'harian', '2027-01-19', 70)], 'TAM-A2');
  await cron('enqueue_grade_reminders');
  const isi = await pesan();
  assert.deepEqual(isi.map((x) => x.username), ['akun11', 'akun12', 'akun13', 'akun14']);
  assert.match(isi[0].body, /^Halo Tutor Satu, nilai minggu ini masih ada yang kosong: TAM-A1 Exam Speaking \(2\), TAM-A1 Speaking 1 \(8\), TAM-A2 Exam Grammar \(1\), TAM-A2 Grammar \(3\)\. Mohon/);
  assert.match(isi[1].body, /: TAM-A1 Speaking 2 \(8\)\./); // pekan ganjil: ujiannya milik Speaking 1
  assert.match(isi[2].body, /TAM-A1 Exam Grammar \(2\), TAM-A1 Grammar \(4\)/); // Senin diganti, Selasa batal
  assert.match(isi[3].body, /ISM-A1 Exam Speaking \(1\), ISM-A1 Speaking \(4\), TAM-A1 Grammar \(1\)/); // Beni, pada hari yang digantikan
  assert.ok(isi.every((x) => x.berlaku && !/Ani|Beni|Cici/.test(x.body)));
  await cron('enqueue_grade_reminders');
  assert.equal((await pesan()).length, 4);
  // Semua terisi: tidak ada pesan. Pekan lalu yang kosong tidak ditagih lagi.
  await admin(`delete from whatsapp_logs where type = 'pengingat_nilai'`);
  await simpan(S, 'speaking 2', [ANI, BENI].flatMap((s) => ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21'].map((t) => n(s, 'harian', t, 70))));
  await cron('enqueue_grade_reminders');
  assert.deepEqual((await pesan()).map((x) => x.username), ['akun11', 'akun13', 'akun14']);
  const [job] = await admin(`select schedule from cron.job where jobname = 'ott-nilai'`);
  assert.equal(job.schedule, '0,15,30 8 * * 5');
});

test('rekap: semua kelas beserta tutor pengisi dan nilainya, hanya untuk staf', async () => {
  const [{ r }] = await sebagai(S, 'select get_grade_recap($1) r', [P]);
  assert.deepEqual(r.map((x) => [x.class_code, x.students.map((s) => s.full_name)]), [['ISM-A1', ['Ani']], ['TAM-A1', ['Ani', 'Beni']], ['TAM-A2', ['Cici']]]);
  const a1 = r[1];
  assert.equal(a1.students[0].scores['speaking|ujian|2027-01-08'], 80);
  assert.equal(a1.students[0].scores['speaking 1|harian|2027-01-05'], 78);
  assert.deepEqual(a1.columns.filter((c) => c.date === '2027-01-18').map((c) => [c.name, c.group, c.tutors]), [['Grammar', 'grammar', ['Tutor Lain']], ['Speaking 1', 'speaking', ['Tutor Satu']], ['Speaking 2', 'speaking', ['Tutor Dua']]]);
  await gagal(sebagai(G, 'select get_grade_recap($1)', [P]), /42501/);
});

test('berhenti dan pindah kelas: nilai lama ikut, nilai setelah berhenti terkunci', async () => {
  await sebagai(S, `update enrollments set stopped_on = '2027-01-20' where id = $1`, [BENI]);
  await admin(`delete from grades where enrollment_id = $1 and subject = 'speaking 2' and graded_on < '2027-01-20'`, [BENI]);
  await gagal(simpan(G, 'grammar', [n(BENI, 'harian', '2027-01-20', 70)]), /GRADE_LOCKED/);
  await gagal(simpan(G, 'grammar', [n(BENI, 'ujian', '2027-01-22', 70)]), /GRADE_LOCKED/);
  await simpan(L, 'grammar', [n(BENI, 'harian', '2027-01-18', 70)]);
  assert.deepEqual((await ambil(S2, 'speaking 2')).students[1].partner, { 1: 50, 3: 0 }); // pekan 3 sesudah berhenti dihitung 0
  await sebagai(S, 'select update_enrollment($1,$2,$3,$4,null,null)', [ANI, 'Ani', 'P', 'TAM-A2']);
  const g = await ambil(S1, 'grammar', 'TAM-A2');
  assert.deepEqual(g.students.map((x) => [x.full_name, x.scores]), [['Ani', { 'harian|2027-01-18': 73 }], ['Cici', { 'harian|2027-01-19': 70 }]]);
  await gagal(simpan(G, 'grammar', [n(ANI, 'harian', '2027-01-21', 70)]), /GRADE_LOCKED/);
});

test('setelah periode berakhir tutor hanya melihat, staf masih bisa memperbaiki; siswa dihapus maka nilainya ikut', async () => {
  await jam('2027-01-29T23:00+08'); // hari terakhir masih boleh
  await simpan(G, 'grammar', [n(BENI, 'harian', '2027-01-13', 76)]);
  await jam('2027-01-30T00:30+08');
  assert.ok((await ambil(G, 'grammar')).columns.every((c) => !c.can_fill));
  await gagal(simpan(G, 'grammar', [n(BENI, 'harian', '2027-01-13', 77)]), /GRADE_LOCKED/);
  await simpan(S, 'grammar', [n(BENI, 'harian', '2027-01-13', 77)]);
  const sebelum = (await admin('select count(*)::int c from grades'))[0].c;
  await sebagai(S, 'delete from enrollments where id = $1', [ANI]);
  assert.ok((await admin('select count(*)::int c from grades'))[0].c < sebelum);
  assert.equal((await admin('select 1 from grades where enrollment_id = $1', [ANI])).length, 0);
  await jam('2027-06-30T10:00+08');
  assert.deepEqual(await sebagai(G, 'select * from list_grade_classes()'), []);
});

test('jadwal tidak mulai Senin: DC tanpa kolom awal, pekan dihitung dari Senin pertama', async () => {
  await jam('2027-07-01T10:00+08');
  const [{ id: q }] = await admin(`insert into periods (name, start_date, end_date, program) values ('Tanpa program','2027-07-02','2027-07-16',null) returning id`);
  await sebagai(S, 'select save_schedules($1,$2)', [q, [{ slot_id: slot.intensiveII, room_id: ruang[0], tutor_id: S1, subject: 'Speaking 1', class_code: 'DC-SMA1' }]]);
  await sebagai(S, 'select activate_period($1)', [q]);
  const [{ g }] = await sebagai(S1, 'select get_grades($1,$2,$3) g', [q, 'DC-SMA1', 'speaking 1']);
  assert.deepEqual(g.columns.map((c) => [c.kind, c.date, c.week]).filter((c) => c[0] !== 'harian' || c[1] === '2027-07-05'), [['harian', '2027-07-05', 1], ['ujian', '2027-07-09', 1], ['ujian', '2027-07-16', 2]]);
  await jam('2027-07-15T20:00+08');
  const [{ g: h }] = await sebagai(S1, 'select get_grades($1,$2,$3) g', [q, 'DC-SMA1', 'speaking 1']);
  assert.ok(h.columns.every((c) => c.can_fill)); // tanpa pasangan Speaking 2, semua ujian milik Speaking 1
});
