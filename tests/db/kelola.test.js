// Hapus data yang belum dipakai, tarik pengajuan, dan perbaiki status absen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan } from './siapkan.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = id(1), S2 = id(2), A = id(11), B = id(12), C = id(13);
const { admin, sebagai, jam, cron } = await siapkan();
const T = '2027-01-12';
await jam('2027-01-10T10:00+08');
for (const [n, nama, peran] of [[S, 'Staf', 'staff_akademik'], [S2, 'Staf Dua', 'staff_akademik'], [A, 'Tutor A', 'tutor'], [B, 'Tutor B', 'tutor'], [C, 'Tutor C', 'tutor']]) {
  await admin('insert into auth.users (id) values ($1)', [n]);
  await admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password) values ($1,$2,$2,'628110000001',$3,false)`, [n, nama, peran]);
}
const [{ id: p }] = await admin(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-14') returning id`);
for (const slot of ['I', 'II']) {
  await admin(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
    select $1, l.id, r.id, $2, 'Uji' from lesson_slots l, rooms r where l.name = $3 and r.name = 'Ruang 1'`, [p, A, slot]);
}
await sebagai(S, 'select activate_period($1)', [p]);
const satu = async (sql, v) => (await admin(sql, v))[0];
const sesi = async (slot) => (await satu(`select s.id from class_sessions s join lesson_slots l on l.id = s.slot_id where s.session_date = $1 and l.name = $2`, [T, slot])).id;
const gagal = (janji, kode) => assert.rejects(janji, (e) => { assert.match(`${e.code} ${e.message}`, kode); return true; });
const kosong = async (t) => (await sebagai(S, 'select id from list_unused($1)', [t])).map((r) => r.id);
const hapus = (t, x, siapa = S) => sebagai(siapa, 'select delete_unused($1,$2)', [t, x]);
const perbaiki = (s, t, o, siapa = S) => sebagai(siapa, 'select correct_attendance($1,$2,$3,$4,$5)', [s, t, o.alasan ?? 'Salah tekan', o.status ?? null, o.jam ?? null]);
const absen = (s, t) => satu('select status, late_minutes, review_status, reviewed_by, review_note, checked_in_at from attendance where session_id = $1 and tutor_id = $2', [s, t]);

test('ruangan, gedung, dan jam: hanya yang belum dipakai bisa dihapus, dan tercatat di Log', async () => {
  const ruang = await satu(`select id, building_id from rooms where name = 'Ruang 1'`);
  const [g] = await sebagai(S, `insert into buildings (name) values ('Gedung Salah') returning id`);
  const [r] = await sebagai(S, `insert into rooms (building_id, name) values ($1,'Dobel') returning id`, [g.id]);
  const [j] = await sebagai(S, `insert into lesson_slots (program, name, start_time, end_time) values ('ism','Salah','20:00','21:00') returning id`);
  assert.ok((await kosong('rooms')).includes(r.id) && !(await kosong('rooms')).includes(ruang.id));
  assert.ok(!(await kosong('buildings')).includes(g.id));
  await gagal(hapus('rooms', ruang.id), /HAS_HISTORY/);
  await gagal(hapus('buildings', g.id), /HAS_HISTORY/);
  await gagal(hapus('lesson_slots', (await satu(`select id from lesson_slots where name = 'I'`)).id), /HAS_HISTORY/);
  await gagal(hapus('rooms', r.id, A), /42501/);
  await gagal(sebagai(A, `select * from list_unused('rooms')`), /42501/);
  for (const t of ['periods', 'attendance', 'audit_logs', null]) await gagal(hapus(t, r.id), /VALIDATION/);
  await gagal(sebagai(S, 'delete from rooms where id = $1', [r.id]), /42501/);
  await hapus('rooms', r.id);
  await hapus('buildings', g.id);
  await hapus('lesson_slots', j.id);
  assert.equal((await admin('select * from room_qr_codes where room_id = $1', [r.id])).length, 0);
  const log = await admin(`select entity, actor_id, old_value->>'name' as nama from audit_logs where action = 'delete' order by id`);
  assert.deepEqual(log.map((x) => [x.entity, x.actor_id, x.nama]), [['rooms', S, 'Dobel'], ['buildings', S, 'Gedung Salah'], ['lesson_slots', S, 'Salah']]);
  await gagal(hapus('rooms', r.id), /NOT_FOUND/);
});

test('ruangan yang hanya tersisa di sesi lama tetap dianggap dipakai', async () => {
  const [r] = await sebagai(S, `insert into rooms (building_id, name) select id, 'Lama' from buildings limit 1 returning id`);
  const s = await sesi('II');
  const { room_id: asal } = await satu('select room_id from class_sessions where id = $1', [s]);
  await admin('update class_sessions set room_id = $2 where id = $1', [s, r.id]);
  await gagal(hapus('rooms', r.id), /HAS_HISTORY/);
  await admin('update class_sessions set room_id = $2 where id = $1', [s, asal]);
  await hapus('rooms', r.id);
});

test('akun: yang punya jadwal, yang pernah mengubah data, dan akun sendiri tidak bisa dihapus', async () => {
  const buang = (pelaku, x) => sebagai('service', 'select service_delete_profile($1,$2)', [pelaku, x]);
  await sebagai('service', 'select service_password_changed($1)', [C]); // mengurus profil sendiri bukan pemakaian
  const daftar = await kosong('profiles');
  assert.ok(daftar.includes(C) && !daftar.includes(A) && !daftar.includes(S));
  await gagal(buang(S, A), /HAS_HISTORY/);
  await gagal(buang(S2, S), /HAS_HISTORY/); // pelaku di Log harus tetap terbaca
  await gagal(buang(S, S), /42501/);
  await gagal(buang(A, C), /42501/);
  await gagal(sebagai(S, 'select service_delete_profile($1,$2)', [S, C]), /42501/);
  await buang(S, C);
  assert.equal((await admin('select * from profiles where id = $1', [C])).length, 0);
  assert.equal((await satu(`select actor_id from audit_logs where entity = 'profiles' and action = 'delete'`)).actor_id, S);
  await gagal(buang(S, C), /NOT_FOUND/);
});

test('tarik pengajuan: hanya miliknya yang menunggu, lalu tanggal yang sama bisa diajukan lagi', async () => {
  const ajukan = (n) => sebagai(A, `select submit_absence($1,'izin','2027-01-13','2027-01-13','Acara keluarga')`, [id(n)]);
  await ajukan(501);
  await gagal(ajukan(502), /REQUEST_OVERLAP/);
  await gagal(sebagai(B, 'select withdraw_request($1)', [id(501)]), /CONFLICT/);
  await gagal(sebagai(S, 'select withdraw_request($1)', [id(501)]), /42501/);
  await sebagai(A, 'select withdraw_request($1)', [id(501)]);
  await gagal(sebagai(S, 'select decide_request($1,true)', [id(501)]), /CONFLICT/);
  await ajukan(502);
  await sebagai(S, 'select decide_request($1,true)', [id(502)]);
  await gagal(sebagai(A, 'select withdraw_request($1)', [id(502)]), /CONFLICT/);
  await sebagai(B, `select submit_absence($1,'sakit','2027-01-13','2027-01-13')`, [id(503)]);
  await gagal(sebagai(B, 'select withdraw_request($1)', [id(503)]), /CONFLICT/);
  const log = await satu(`select actor_id, new_value from audit_logs where entity = 'requests' and entity_id = $1`, [id(501)]);
  assert.deepEqual(log, { actor_id: A, new_value: { status: 'ditarik' } });
});

test('perbaiki status: ditolak bila belum mulai, tanpa alasan, jam salah, atau bukan staf', async () => {
  const s = await sesi('I');
  await jam(`${T}T07:59+08`);
  await gagal(perbaiki(s, A, { status: 'sakit' }), /SESSION_NOT_STARTED/);
  await jam(`${T}T09:00+08`);
  await gagal(perbaiki(s, A, { status: 'sakit', alasan: ' x ' }), /REASON_REQUIRED/);
  await gagal(perbaiki(s, A, { status: 'sakit' }, A), /42501/);
  for (const o of [{}, { status: 'tepat_waktu' }, { status: 'belum_absen' }]) await gagal(perbaiki(s, A, o), /VALIDATION/);
  await gagal(perbaiki(s, B, { status: 'sakit' }), /VALIDATION/);
  for (const j of ['06:59', '09:01', '09:30']) await gagal(perbaiki(s, A, { jam: j }), /ARRIVAL_INVALID/);
  assert.equal(await absen(s, A), undefined);
});

test('perbaiki status: salah tekan Tolak dikembalikan, tercatat di Log, dan rekap ikut berubah', async () => {
  const s = await sesi('I');
  const pct = async () => (await sebagai(S, `select on_time::int, late::int, late_minutes::int, absent::int, sick::int from get_monthly_recap('2027-01-01', null, $1)`, [A]))[0];
  await admin(`insert into attendance (session_id, tutor_id, status, checked_in_at, review_status, review_reasons) values ($1,$2,'tepat_waktu','${T}T07:58:20+08','perlu_dicek','{di_luar_area}')`, [s, A]);
  const { id: a } = await satu('select id from attendance where session_id = $1', [s]);
  await sebagai(S, `select review_attendance($1,false,'Tidak ada di kelas')`, [a]);
  await jam(`${T}T23:00+08`);
  await cron('run_status_tasks');
  const awal = await pct();
  await perbaiki(s, A, { jam: '07:58', alasan: 'Salah menekan Tolak' });
  let x = await absen(s, A);
  assert.deepEqual([x.status, x.late_minutes, x.review_status, x.reviewed_by, x.review_note], ['tepat_waktu', 0, 'disetujui', S, 'Salah menekan Tolak']);
  assert.deepEqual([(await pct()).on_time, (await pct()).absent], [awal.on_time + 1, awal.absent - 1]);
  await perbaiki(s, A, { jam: '08:07' });
  x = await absen(s, A);
  assert.deepEqual([x.status, x.late_minutes], ['terlambat', 7]);
  await perbaiki(s, A, { status: 'tidak_hadir' });
  x = await absen(s, A);
  assert.deepEqual([x.status, x.late_minutes, x.review_status], ['tidak_hadir', 0, 'ditolak']);
  const log = await admin(`select actor_id, reason from audit_logs where entity = 'attendance' and entity_id = $1 order by id`, [a]);
  assert.deepEqual(log.slice(1).map((l) => l.reason), ['Salah menekan Tolak', 'Salah tekan', 'Salah tekan']);
  assert.ok(log.every((l) => l.actor_id === S));
});

test('perbaiki status tutor yang digantikan: boleh Sakit, tidak boleh Hadir; sesi batal ditolak', async () => {
  const s = await sesi('II');
  await admin('delete from attendance where session_id = $1', [s]);
  await jam(`${T}T09:55+08`);
  await sebagai(S, 'select set_substitute($1,$2)', [s, B]);
  await gagal(perbaiki(s, A, { jam: '09:50' }), /VALIDATION/);
  await perbaiki(s, A, { status: 'sakit', alasan: 'Ada surat dokter' });
  assert.equal((await absen(s, A)).status, 'sakit');
  await perbaiki(s, B, { jam: '09:53' });
  assert.equal((await absen(s, B)).status, 'terlambat');
  await sebagai(S, `select cancel_sessions('Libur', array[$1::uuid])`, [s]);
  await gagal(perbaiki(s, B, { status: 'izin' }), /SESSION_CLOSED/);
});
