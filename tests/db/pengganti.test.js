// Keputusan T-01: tutor yang mangkir lalu digantikan setelah kelas mulai tetap "Tidak Hadir".
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan } from './siapkan.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = id(1), A = id(11), B = id(12);
const { admin, sebagai, jam, cron } = await siapkan();
const T = '2027-01-12';
await jam('2027-01-10T10:00+08');
for (const [n, nama, peran] of [[S, 'Staf', 'staff_akademik'], [A, 'Tutor A', 'tutor'], [B, 'Tutor B', 'tutor']]) {
  await admin('insert into auth.users (id) values ($1)', [n]);
  await admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password) values ($1,$2,$2,'628110000001',$3,false)`, [n, nama, peran]);
}
const [{ id: p }] = await admin(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-14') returning id`);
for (const slot of ['I', 'II', 'IV']) {
  await admin(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
    select $1, l.id, r.id, $2, 'Uji' from lesson_slots l, rooms r where l.name = $3 and r.name = 'Ruang 1'`, [p, A, slot]);
}
await sebagai(S, 'select activate_period($1)', [p]);
const sesi = async (slot) => (await admin(`select s.id from class_sessions s join lesson_slots l on l.id = s.slot_id where s.session_date = $1 and l.name = $2`, [T, slot]))[0].id;
const ganti = (s, t) => sebagai(S, 'select set_substitute($1,$2)', [s, t]);
const status = async (s, t) => (await admin('select status from attendance where session_id = $1 and tutor_id = $2', [s, t]))[0]?.status;
const rekapA = async () => (await sebagai(S, `select replaced::int, absent::int, sick::int, assigned::int, on_time::int, late::int, on_time_pct::float pct from get_monthly_recap('2027-01-01', null, $1)`, [A]))[0];

test('diganti sebelum kelas mulai: hanya "digantikan"', async () => {
  const s = await sesi('I');
  await jam(`${T}T07:59+08`);
  await ganti(s, B);
  assert.equal(await status(s, A), undefined);
});

test('diganti setelah kelas mulai: Tidak Hadir; ditunjuk kembali: boleh absen', async () => {
  const s = await sesi('II');
  await jam(`${T}T09:30+08`); // tepat jam mulai
  await ganti(s, B);
  assert.equal(await status(s, A), 'tidak_hadir');
  await ganti(s, A);
  assert.deepEqual([await status(s, A), await status(s, B)], [undefined, 'tidak_hadir']);
  const [{ code }] = await admin(`select q.code from room_qr_codes q join rooms r on r.id = q.room_id where r.name = 'Ruang 1'`);
  const [{ h }] = await sebagai(A, 'select check_in($1,$2) as h', [id(99), code]);
  assert.equal(h.already, false);
  await admin('delete from attendance where session_id = $1', [s]);
  await ganti(s, B);
  assert.equal(await status(s, A), 'tidak_hadir');
});

test('yang sakit tetap Sakit walaupun diganti setelah kelas mulai', async () => {
  const s = await sesi('IV');
  await admin(`insert into attendance (session_id, tutor_id, status) values ($1,$2,'sakit')`, [s, A]);
  await jam(`${T}T13:10+08`);
  await ganti(s, B);
  assert.equal(await status(s, A), 'sakit');
});

test('rekap menghitung mangkir yang digantikan, termasuk persentasenya', async () => {
  await jam(`${T}T18:00+08`);
  await cron('run_status_tasks');
  await admin(`update attendance a set status = 'tepat_waktu', checked_in_at = s.starts_at from class_sessions s where s.id = a.session_id and s.session_date = '2027-01-11'`);
  // Senin 3 sesi tepat waktu; Selasa: digantikan 3 kali, satu di antaranya mangkir dan satu sakit
  assert.deepEqual(await rekapA(), { replaced: 3, absent: 1, sick: 1, assigned: 3, on_time: 3, late: 0, pct: 75 });
});
