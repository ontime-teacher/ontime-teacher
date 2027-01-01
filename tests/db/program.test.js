// Program PIM/DC/HC, kode kelas, periode bersamaan, dan aturan Senin pertama.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan } from './siapkan.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = id(1), A = id(11), B = id(12), C = id(13);
const { admin, sebagai, jam } = await siapkan();
await jam('2026-12-10T10:00+08');
for (const [n, nama, peran] of [[S, 'Staf', 'staff_akademik'], [A, 'Tutor A', 'tutor'], [B, 'Tutor B', 'tutor'], [C, 'Tutor C', 'tutor']]) {
  await admin('insert into auth.users (id) values ($1)', [n]);
  await admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password) values ($1,$2,$2,'628110000001',$3,false)`, [n, nama, peran]);
}
const peta = async (t) => Object.fromEntries((await admin(`select name, id from ${t}`)).map((r) => [r.name, r.id]));
const slot = await peta('lesson_slots'), ruang = await peta('rooms');
const gagal = (janji, pola) => assert.rejects(janji, (e) => { assert.match(`${e.code} ${e.message} ${e.detail ?? ''}`, pola); return true; });
const periode = async (name, a, b, program) => (await sebagai(S, 'insert into periods (name, start_date, end_date, program) values ($1,$2,$3,$4) returning id', [name, a, b, program]))[0].id;
const baris = (s, r, t, class_code, subject = 'Grammar') => ({ id: null, slot_id: slot[s], room_id: ruang[r], tutor_id: t, subject, class_code });
const simpan = (p, rows) => sebagai(S, 'select save_schedules($1,$2)', [p, JSON.stringify(rows)]);
const aktifkan = async (p) => (await sebagai(S, 'select activate_period($1) n', [p]))[0].n;
const sesi = async (p, tgl) => (await admin('select l.name from class_sessions s join lesson_slots l on l.id = s.slot_id where period_id = $1 and session_date = $2 order by starts_at', [p, tgl])).map((r) => r.name);

let pim, dc;
test('program: DC dan HC nonaktif sampai dinyalakan staf, PIM selalu aktif', async () => {
  await gagal(periode('DC', '2026-12-21', '2027-01-01', 'dc'), /PROGRAM_INACTIVE/);
  assert.equal((await sebagai(A, `update programs set is_active = true where id = 'dc' returning id`)).length, 0);
  assert.equal((await sebagai(A, 'select * from programs')).length, 0);
  await sebagai(S, `update programs set is_active = true where id in ('dc','hc')`);
  await gagal(sebagai(S, `update programs set is_active = false where id = 'pim'`), /programs_pim_active/);
  const [l] = await admin(`select actor_id, entity_id from audit_logs where entity = 'programs' order by entity_id limit 1`);
  assert.deepEqual(l, { actor_id: S, entity_id: 'dc' });
});

test('jam bawaan mengikuti jadwal KILC', async () => {
  const j = await admin(`select name, start_time::text a, end_time::text b from lesson_slots where program = 'intensive' order by start_time`);
  assert.deepEqual(j.map((x) => `${x.name} ${x.a.slice(0, 5)}-${x.b.slice(0, 5)}`), ['I 08:00-09:30', 'II 09:45-11:15', 'IV 13:00-14:30', 'V 14:45-16:15']);
});

test('PIM: Senin pertama tanpa main class tetapi ISM berjalan; kode kelas dirapikan', async () => {
  pim = await periode('PIM 14 Des', '2026-12-14', '2027-01-08', 'pim');
  await simpan(pim, [baris('I', 'Ruang 1', B, 'pim - a1'), baris('II', 'Ruang 1', B, 'PIM-A1', 'Pronunciation'),
    baris('IV', 'Ruang 1', A, 'PIM-A1', 'Speaking 1'), baris('Sesi malam', 'Ruang 1', C, 'ISM-1', 'Speaking')]);
  assert.deepEqual((await admin('select distinct class_code c from schedules order by 1')).map((r) => r.c), ['ISM-1', 'PIM-A1']);
  assert.equal(await aktifkan(pim), 16 * 4 - 3);
  assert.deepEqual(await sesi(pim, '2026-12-14'), ['Sesi malam']);
  assert.deepEqual(await sesi(pim, '2026-12-15'), ['I', 'II', 'IV', 'Sesi malam']);
  assert.deepEqual(await sesi(pim, '2026-12-21'), ['I', 'II', 'IV', 'Sesi malam']); // Senin kedua seperti biasa
});

test('kelas yang sama tidak bisa punya dua sesi pada jam yang sama', async () => {
  const p = await periode('Uji kelas', '2027-03-01', '2027-03-26', 'pim');
  await gagal(simpan(p, [baris('I', 'Ruang 1', A, 'PIM-A1'), baris('I', 'Ruang 2', B, 'pim-a1')]), /CLASS_CONFLICT/);
  await simpan(p, [baris('I', 'Ruang 1', A, 'PIM-A1'), baris('I', 'Ruang 2', B, 'PIM-A2'), baris('II', 'Ruang 1', A, 'PIM-A1', 'Speaking 1')]);
});

test('kasus nyata: tutor sudah mengajar PIM pukul 13.00, jadi DC pada jam yang sama ditolak saat diaktifkan', async () => {
  dc = await periode('DC 21 Des', '2026-12-21', '2027-01-01', 'dc'); // tanggalnya bertumpuk dengan PIM
  await simpan(dc, [baris('I', 'Ruang 2', A, 'DC-SHS2'), baris('IV', 'Ruang 2', A, 'DC-SHS2', 'Speaking 1')]); // Draf boleh disimpan
  await gagal(aktifkan(dc), /SCHEDULE_INVALID.*TUTOR_BUSY/s);
  const sibuk = (await sebagai(S, 'select * from list_busy_sessions($1)', [dc])).filter((x) => x.tutor_id === A);
  assert.deepEqual(sibuk.map((x) => [x.period_name, x.class_code, x.start_time, x.dates.length]), [['PIM 14 Des', 'PIM-A1', '13:00:00', 8]]);
  await gagal(sebagai(A, 'select * from list_busy_sessions($1)', [dc]), /42501/);
  const rows = await admin('select * from schedules where period_id = $1', [dc]);
  const siang = rows.find((r) => r.slot_id === slot.IV);
  await simpan(dc, [{ ...siang, room_id: ruang['Ruang 1'], tutor_id: C }]);
  await gagal(aktifkan(dc), /ROOM_BUSY/);
  await simpan(dc, [{ ...siang, tutor_id: C }]);
  assert.equal(await aktifkan(dc), 8 * 2 - 1);
});

test('DC: Senin pertama mulai setelah assessment dan welcoming', async () => {
  assert.deepEqual(await sesi(dc, '2026-12-21'), ['IV']);
  assert.deepEqual(await sesi(dc, '2026-12-28'), ['I', 'IV']);
});

test('periode aktif juga tidak bisa diubah menjadi bentrok dengan periode lain', async () => {
  const [siang] = await admin('select * from schedules where period_id = $1 and slot_id = $2', [dc, slot.IV]);
  await gagal(simpan(dc, [{ ...siang, tutor_id: A }]), /TUTOR_BUSY/);
  // Pengganti satu hari membebaskan tutor asal, dan perubahan lain tetap bisa disimpan
  await simpan(dc, [{ ...siang, subject: 'Speaking 2' }]);
  assert.equal((await admin(`select count(*)::int n from class_sessions where period_id = $1 and subject = 'Speaking 2'`, [dc]))[0].n, 8);
});

test('bentrok hanya di Senin pertama PIM tidak dihitung, karena main class belum ada', async () => {
  const x = await periode('DC akhir', '2027-04-05', '2027-04-12', 'hc');
  await simpan(x, [baris('I', 'Ruang 1', A, 'HC-1')]);
  await aktifkan(x);
  const y = await periode('PIM April', '2027-04-12', '2027-05-07', 'pim');
  await simpan(y, [baris('I', 'Ruang 1', A, 'PIM-A1')]);
  assert.equal(await aktifkan(y), 15);
});

test('baris pindah dari ISM ke main class: sesi Senin pertama PIM ikut hilang', async () => {
  const p = await periode('PIM Juni', '2027-06-07', '2027-06-17', 'pim');
  await simpan(p, [baris('Sesi malam', 'Ruang 2', A, 'ISM-1')]);
  assert.equal(await aktifkan(p), 8);
  const [r] = await admin('select * from schedules where period_id = $1', [p]);
  await simpan(p, [{ ...r, slot_id: slot.I }]);
  assert.deepEqual([await sesi(p, '2027-06-07'), await sesi(p, '2027-06-08')], [[], ['I']]);
});

test('periode lama tanpa program tetap punya Senin pertama; salin membawa kelas dan bisa ganti program', async () => {
  const [{ id: lama }] = await admin(`insert into periods (name, start_date, end_date) values ('Lama','2027-08-02','2027-08-05') returning id`);
  await simpan(lama, [baris('I', 'Ruang 1', A, 'X-1')]);
  assert.equal(await aktifkan(lama), 4);
  const salin = (...a) => sebagai(S, `select copy_period(${a.map((_, i) => `$${i + 1}`)}) as id`, a);
  const [{ id: k }] = await salin(lama, 'Salinan', '2027-08-09', '2027-08-12', 'pim');
  const [h] = await admin('select p.program, c.class_code from periods p join schedules c on c.period_id = p.id where p.id = $1', [k]);
  assert.deepEqual(h, { program: 'pim', class_code: 'X-1' });
  assert.equal(await aktifkan(k), 3);
  const [{ id: k2 }] = await salin(k, 'Salinan dua', '2027-08-16', '2027-08-19'); // bentuk panggilan situs lama
  assert.equal((await admin('select program from periods where id = $1', [k2]))[0].program, 'pim');
  await gagal(salin(id(777), 'Kosong', '2027-08-16', '2027-08-19'), /NOT_FOUND/);
});

test('periode mulai Sabtu: Senin sesudahnya dianggap Senin pertama; mulai Selasa: tidak ada', async () => {
  const jalan = async (mulai, tgl) => (await admin(`select private.class_runs('pim',$1::date,'intensive','08:00',$2::date) b`, [mulai, tgl]))[0].b;
  assert.deepEqual([await jalan('2026-12-12', '2026-12-14'), await jalan('2026-12-15', '2026-12-21'), await jalan('2026-12-14', '2026-12-18')], [false, true, false]);
});
