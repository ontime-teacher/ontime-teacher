// Periode aktif: kembalikan ke Draf atau akhiri lebih awal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan } from './siapkan.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = id(1), A = id(11), B = id(12);
const { admin, sebagai, jam, cron } = await siapkan();
await jam('2027-01-08T10:00+08');
for (const [n, nama, peran] of [[S, 'Staf', 'staff_akademik'], [A, 'Tutor A', 'tutor'], [B, 'Tutor B', 'tutor']]) {
  await admin('insert into auth.users (id) values ($1)', [n]);
  await admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password) values ($1,$2,$2,'628110000001',$3,false)`, [n, nama, peran]);
}
const satu = async (sql, v) => (await admin(sql, v))[0];
const gagal = (janji, kode) => assert.rejects(janji, (e) => { assert.match(`${e.code} ${e.message}`, kode); return true; });
const { id: p } = await satu(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-21') returning id`);
for (const slot of ['I', 'II']) {
  await admin(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
    select $1, l.id, r.id, $2, 'Uji' from lesson_slots l, rooms r where l.name = $3 and r.name = 'Ruang 1'`, [p, A, slot]);
}
const aktifkan = async () => (await sebagai(S, 'select activate_period($1) n', [p]))[0].n;
const keDraf = async (siapa = S) => (await sebagai(siapa, 'select deactivate_period($1) n', [p]))[0].n;
const akhiri = async (alasan = 'Program berhenti', siapa = S) => (await sebagai(siapa, 'select end_period($1,$2) n', [p, alasan]))[0].n;
const sesi = async (tgl, slot) => (await satu(`select s.id from class_sessions s join lesson_slots l on l.id = s.slot_id where s.session_date = $1 and l.name = $2`, [tgl, slot])).id;
const periode = () => satu('select status, end_date::text from periods where id = $1', [p]);

test('kembali ke Draf: sesi hilang, jadwal tetap, izin diterapkan lagi saat diaktifkan ulang', async () => {
  await gagal(keDraf(), /PERIOD_NOT_ACTIVE/);
  assert.equal(await aktifkan(), 16);
  await sebagai(A, `select submit_absence($1,'izin','2027-01-12','2027-01-12','Acara keluarga')`, [id(500)]);
  await sebagai(S, 'select decide_request($1,true)', [id(500)]);
  await sebagai(S, 'select set_substitute($1,$2)', [await sesi('2027-01-13', 'I'), B]);
  await gagal(keDraf(A), /42501/);
  await gagal(akhiri(), /PERIOD_NOT_STARTED/);
  assert.equal(await keDraf(), 16);
  assert.equal((await periode()).status, 'draf');
  assert.deepEqual(await satu('select (select count(*) from class_sessions)::int s, (select count(*) from attendance)::int a, (select count(*) from schedules)::int j'), { s: 0, a: 0, j: 2 });
  const log = await satu(`select actor_id, reason from audit_logs where entity = 'periods' order by id desc limit 1`);
  assert.deepEqual(log, { actor_id: S, reason: 'Dikembalikan ke Draf, 16 sesi dihapus' });
  // Draf bisa diubah tanggalnya, lalu diaktifkan lagi
  await sebagai(S, `update periods set end_date = '2027-01-28' where id = $1`, [p]);
  assert.equal(await aktifkan(), 24);
  assert.equal((await satu(`select count(*)::int n from attendance where status = 'izin'`)).n, 2);
});

test('pengingat yang masih antre untuk sesi yang dihapus tidak terkirim', async () => {
  await jam('2027-01-11T07:55+08');
  await cron('enqueue_messages');
  assert.equal((await satu(`select count(*)::int n from whatsapp_logs where status = 'antre'`)).n, 1);
  await keDraf();
  assert.equal((await sebagai('service', 'select * from service_claim_messages(10)')).length, 0);
  assert.equal((await satu('select status from whatsapp_logs')).status, 'dibatalkan');
  await aktifkan();
});

test('sudah diabsen sebelum jam mulai: tidak bisa kembali ke Draf', async () => {
  const { code } = await satu(`select q.code from room_qr_codes q join rooms r on r.id = q.room_id where r.name = 'Ruang 1'`);
  await sebagai(A, 'select check_in($1,$2)', [id(900), code]);
  await gagal(keDraf(), /PERIOD_STARTED/);
  await jam('2027-01-11T08:30+08');
  await gagal(keDraf(), /PERIOD_STARTED/);
});

test('akhiri lebih awal: sisa kelas batal, absensi utuh, sisa tanggal bisa dipakai lagi', async () => {
  await gagal(akhiri('x'), /REASON_REQUIRED/);
  await gagal(akhiri('Program berhenti', A), /42501/);
  const sebelum = await admin('select * from attendance where checked_in_at is not null');
  assert.equal(await akhiri(), 23); // kelas 08.00 sedang berjalan, jadi tidak dibatalkan
  assert.deepEqual(await periode(), { status: 'selesai', end_date: '2027-01-11' });
  assert.deepEqual(await admin('select * from attendance where checked_in_at is not null'), sebelum);
  await gagal(akhiri(), /PERIOD_NOT_ACTIVE/);
  await gagal(sebagai(S, 'select restore_session($1)', [await sesi('2027-01-13', 'I')]), /PERIOD_CLOSED/);
  await jam('2027-01-11T23:00+08');
  await cron('run_status_tasks');
  assert.equal((await satu(`select count(*)::int n from attendance where status = 'tidak_hadir'`)).n, 0);
  const [r] = await sebagai(S, `select assigned::int, late::int, on_time::int, absent::int from get_monthly_recap('2027-01-01')`);
  assert.deepEqual(r, { assigned: 1, late: 0, on_time: 1, absent: 0 });
  const [{ n: baru }] = await sebagai(S, `select copy_period($1,'Lanjutan','2027-01-12','2027-01-21') n`, [p]);
  assert.equal((await sebagai(S, 'select activate_period($1) n', [baru]))[0].n, 14);
});
