// Curhat tutor dan tutor camp: hak akses, aturan isi, dan Log.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan } from './siapkan.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = id(1), A = id(11), B = id(12);
const { admin, sebagai, jam } = await siapkan();
await jam('2027-01-02T10:00+08');
for (const [n, nama, peran] of [[S, 'Staf', 'staff_akademik'], [A, 'Tutor A', 'tutor'], [B, 'Tutor B', 'tutor']]) {
  await admin('insert into auth.users (id) values ($1)', [n]);
  await admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password) values ($1,$2,$2,'628110000001',$3,false)`, [n, nama, peran]);
}
const gagal = (janji, pola) => assert.rejects(janji, (e) => { assert.match(`${e.code} ${e.message}`, pola); return true; });
const catat = (uid, tutor, days, a = null, b = null, alasan = 'Kuliah') => sebagai(uid,
  'insert into tutor_unavailability (tutor_id, days, start_time, end_time, private_reason) values ($1,$2,$3,$4,$5) returning id, days', [tutor, days, a, b, alasan]);
const periode = async (nama) => (await sebagai(S, `insert into periods (name, start_date, end_date, program) values ($1,'2027-01-11','2027-02-05','pim') returning id`, [nama]))[0].id;
const camp = (p, daftar, uid = S) => sebagai(uid, 'select set_camp_tutors($1,$2) n', [p, daftar]);
const isiCamp = async (p) => (await admin('select tutor_id from camp_tutors where period_id = $1 order by 1', [p])).map((r) => r.tutor_id);

test('curhat: hanya staf yang bisa membaca dan menulis, isi yang salah ditolak', async () => {
  const [c] = await catat(S, A, [3, 1, 3], '13:00', '15:00');
  assert.deepEqual(c.days, [1, 3]); // diurutkan dan tanpa ganda
  await gagal(catat(A, A, [1]), /42501/);
  await gagal(catat(null, A, [1]), /42501/);
  assert.equal((await sebagai(A, 'select * from tutor_unavailability')).length, 0);
  assert.equal((await sebagai(A, 'update tutor_unavailability set days = $1 returning id', [[1]])).length, 0);
  assert.equal((await sebagai(A, 'delete from tutor_unavailability returning id')).length, 0);
  await gagal(catat(S, S, [1]), /VALIDATION/); // bukan tutor
  for (const [d, a, b, r] of [[[]], [[5]], [[0]], [[1], '13:00'], [[1], '15:00', '13:00'], [[1], null, null, 'x ']]) {
    await gagal(catat(S, A, d, a ?? null, b ?? null, r), /23514/);
  }
});

test('alasan curhat tidak disalin ke Log dan hilang saat dihapus', async () => {
  const [c] = await catat(S, B, [2], null, null, 'Alasan rahasia');
  await sebagai(S, `update tutor_unavailability set private_reason = 'Alasan lain' where id = $1`, [c.id]);
  await sebagai(S, `update tutor_unavailability set until = '2027-02-01' where id = $1`, [c.id]);
  await sebagai(S, 'delete from tutor_unavailability where id = $1', [c.id]);
  const log = await admin('select action, actor_id, old_value, new_value from audit_logs where entity_id = $1 order by id', [c.id]);
  assert.deepEqual(log.map((l) => [l.action, l.actor_id]), [['insert', S], ['update', S], ['delete', S]]);
  assert.doesNotMatch(JSON.stringify(log), /Alasan|private_reason/);
  assert.equal((await admin('select * from tutor_unavailability where id = $1', [c.id])).length, 0);
});

test('tutor camp: diganti sekaligus, ikut tersalin, dan terkunci setelah periode selesai', async () => {
  const p = await periode('PIM 11 Jan');
  assert.equal((await camp(p, [A, B, A]))[0].n, 2);
  assert.equal((await camp(p, [B]))[0].n, 1);
  assert.deepEqual(await isiCamp(p), [B]);
  await gagal(camp(p, [S]), /VALIDATION/);
  await gagal(camp(p, [A], A), /42501|FORBIDDEN/);
  await gagal(camp(id(999), []), /NOT_FOUND/);
  await gagal(sebagai(S, 'insert into camp_tutors (period_id, tutor_id) values ($1,$2)', [p, A]), /42501/); // hanya lewat fungsi
  assert.equal((await sebagai(A, 'select * from camp_tutors')).length, 0);
  assert.equal((await admin('select count(*)::int n from class_sessions'))[0].n, 0); // camp tidak membuat sesi absen

  await camp(p, [A, B]);
  await admin('update profiles set is_active = false where id = $1', [A]);
  const [{ copy_period: salinan }] = await sebagai(S, `select copy_period($1,'PIM 25 Jan','2027-01-25','2027-02-19')`, [p]);
  assert.deepEqual(await isiCamp(salinan), [B]); // tutor nonaktif tidak ikut
  await sebagai(S, 'delete from periods where id = $1', [salinan]);
  assert.deepEqual(await isiCamp(salinan), []);
  await admin(`update periods set status = 'selesai' where id = $1`, [p]);
  await gagal(camp(p, []), /PERIOD_CLOSED/);
  assert.deepEqual(await isiCamp(p), [A, B]);
});
