// Data siswa: hak akses, impor sekaligus, siswa lama, pindah kelas, berhenti, dan hapus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan } from './siapkan.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = id(1), A = id(11);
const { admin, sebagai, jam, cron } = await siapkan();
await jam('2027-01-02T10:00+08');
for (const [n, nama, peran] of [[S, 'Staf', 'staff_akademik'], [A, 'Tutor A', 'tutor']]) {
  await admin('insert into auth.users (id) values ($1)', [n]);
  await admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password) values ($1,$2,$2,'628110000001',$3,false)`, [n, nama, peran]);
}
const gagal = (janji, pola) => assert.rejects(janji, (e) => { assert.match(`${e.code} ${e.message}`, pola); return true; });
const periode = async (nama, a, b) => (await sebagai(S, `insert into periods (name, start_date, end_date, program) values ($1,$2,$3,'pim') returning id`, [nama, a, b]))[0].id;
const P1 = await periode('PIM 11 Jan', '2027-01-11', '2027-02-05'), P2 = await periode('PIM 8 Feb', '2027-02-08', '2027-03-05');
const siswa = (full_name, class_code = 'PIM-A1', isi = {}) => ({ student_id: null, full_name, gender: null, class_code, pt_grammar: null, pt_speaking: null, ...isi });
const tambah = async (p, rows, uid = S) => (await sebagai(uid, 'select add_students($1,$2) n', [p, rows]))[0].n;
const cari = (nama, uid = S) => sebagai(uid, 'select * from find_students($1)', [nama]);
const isi = (p) => admin('select e.id, s.id siswa, s.full_name, s.gender, e.class_code, e.pt_grammar, e.pt_speaking, e.stopped_on from enrollments e join students s on s.id = e.student_id where period_id = $1 order by s.full_name, e.class_code', [p]);
const ubah = (e, nama, kelas, uid = S) => sebagai(uid, 'select update_enrollment($1,$2,$3,$4,$5,$6)', [e, nama, 'L', kelas, 50, 60]);

test('tambah banyak sekaligus: dirapikan, dan satu baris salah membatalkan semuanya', async () => {
  assert.equal(await tambah(P1, [siswa('  Budi   Santoso ', 'pim - a1', { gender: 'L', pt_grammar: 45, pt_speaking: 60 }), siswa('Citra', 'PIM-A1'), siswa('CITRA', 'ISM-A1')]), 3);
  const d = await isi(P1);
  assert.deepEqual(d.map((x) => [x.full_name, x.gender, x.class_code, x.pt_grammar, x.pt_speaking]),
    [['Budi Santoso', 'L', 'PIM-A1', 45, 60], ['Citra', null, 'ISM-A1', null, null], ['Citra', null, 'PIM-A1', null, null]]);
  assert.equal(d[1].siswa, d[2].siswa); // satu orang, dua kelas
  for (const [salah, pola] of [[siswa('X'), /23514/], [siswa('Dedi', ' '), /23502/], [siswa('Dedi', 'PIM-A1', { gender: 'Z' }), /23514/],
    [siswa('Dedi', 'PIM-A1', { pt_grammar: 101 }), /23514/], [siswa('Eko', 'PIM-A1'), /STUDENT_EXISTS/], [siswa('Dedi', 'PIM-A1', { student_id: id(99) }), /NOT_FOUND/]]) {
    await gagal(tambah(P1, [siswa('Eko'), salah]), pola);
  }
  await gagal(tambah(P1, []), /VALIDATION/);
  await gagal(tambah(P1, Array.from({ length: 501 }, (_, i) => siswa(`Siswa ${i}`))), /VALIDATION/);
  await gagal(tambah(id(99), [siswa('Eko')]), /NOT_FOUND/);
  assert.equal((await isi(P1)).length, 3);
  assert.equal((await admin('select count(*)::int n from students'))[0].n, 2);
});

test('tutor dan tamu tidak bisa membaca atau mengubah data siswa', async () => {
  const [d] = await isi(P1);
  for (const t of ['students', 'enrollments']) {
    assert.equal((await sebagai(A, `select * from ${t}`)).length, 0);
    await gagal(sebagai(null, `select * from ${t}`), /42501/);
  }
  await gagal(tambah(P1, [siswa('Eko')], A), /42501|FORBIDDEN/);
  await gagal(tambah(P1, [siswa('Eko')], null), /42501/);
  await gagal(cari(['Citra'], A), /42501|FORBIDDEN/);
  await gagal(ubah(d.id, 'Lain', 'PIM-A2', A), /42501|FORBIDDEN/);
  assert.equal((await sebagai(A, 'delete from enrollments returning id')).length, 0);
  assert.equal((await sebagai(A, `update enrollments set stopped_on = '2027-01-12' returning id`)).length, 0);
  await gagal(sebagai(S, `update enrollments set class_code = 'X'`), /42501/); // hanya lewat fungsi
  await gagal(sebagai(S, `insert into students (full_name) values ('Eko')`), /42501/);
});

test('siswa lama tersambung ke periode berikutnya', async () => {
  const [l, ...sisa] = await cari(['budi  SANTOSO', 'Tidak Ada']);
  assert.equal(sisa.length, 0);
  assert.deepEqual([l.full_name, l.period_name, l.class_code], ['Budi Santoso', 'PIM 11 Jan', 'PIM-A1']);
  await tambah(P2, [siswa('Budi Santoso', 'PIM-B1', { student_id: l.student_id, gender: 'P' })]);
  const [b] = await isi(P2);
  assert.deepEqual([b.siswa, b.gender], [l.student_id, 'L']); // jenis kelamin yang sudah ada tidak ditimpa
  assert.equal((await cari(['Budi Santoso']))[0].class_code, 'PIM-B1'); // yang terbaru
  await tambah(P2, [siswa('Budi Santoso', 'PIM-A2')]); // orang lain yang namanya sama
  assert.equal((await cari(['Budi Santoso'])).length, 2);
});

test('pindah kelas, berhenti, lalu ikut lagi', async () => {
  const [b, c1, c2] = await isi(P1);
  await ubah(b.id, ' Budi  S. ', 'pim-a2');
  const [n] = await isi(P1);
  assert.deepEqual([n.id, n.full_name, n.class_code, n.pt_grammar, n.pt_speaking], [b.id, 'Budi S.', 'PIM-A2', 50, 60]);
  await gagal(ubah(c1.id, 'Citra', c2.class_code), /STUDENT_EXISTS/);
  await gagal(ubah(id(99), 'Citra', 'PIM-A1'), /NOT_FOUND/);
  const henti = (t) => sebagai(S, 'update enrollments set stopped_on = $2 where id = $1 returning id', [b.id, t]);
  await gagal(henti('2027-02-06'), /STOP_DATE_INVALID/);
  await gagal(henti('2027-01-10'), /STOP_DATE_INVALID/);
  assert.equal((await henti('2027-01-20')).length, 1);
  assert.equal((await henti(null)).length, 1);
});

test('hapus: orangnya hilang hanya bila tidak terdaftar di mana pun, dan periode berisi siswa dilindungi', async () => {
  await gagal(sebagai(S, 'delete from periods where id = $1', [P1]), /PERIOD_HAS_STUDENTS/);
  const [b] = await isi(P1);
  await sebagai(S, 'delete from enrollments where id = $1', [b.id]);
  assert.equal((await admin('select 1 from students where id = $1', [b.siswa])).length, 1); // masih ada di P2
  for (const x of await isi(P1)) await sebagai(S, 'delete from enrollments where id = $1', [x.id]);
  assert.deepEqual((await admin('select full_name from students order by 1')).map((x) => x.full_name), ['Budi S.', 'Budi Santoso']);
  await sebagai(S, 'delete from periods where id = $1', [P1]);
  assert.ok((await admin(`select 1 from audit_logs where entity = 'enrollments' and actor_id = $1`, [S])).length > 5);
});

test('pembersihan harian tetap menghapus periode lama beserta siswanya', async () => {
  await jam('2029-03-10T02:00+08');
  await cron('run_daily_tasks');
  assert.equal((await admin('select count(*)::int n from students'))[0].n, 0);
  assert.equal((await admin('select count(*)::int n from enrollments'))[0].n, 0);
});
