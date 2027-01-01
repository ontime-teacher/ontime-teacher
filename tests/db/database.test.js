// Menguji aturan database memakai nomor TC dari tech spec Bagian 12.1.
// Tidak tercakup: kasus serentak (PGlite hanya satu koneksi) dan layanan Supabase asli.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siapkan } from './siapkan.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S1 = id(1), S2 = id(2), A = id(11), B = id(12), C = id(13), D = id(14);
const wita = (tgl, jam) => `${tgl} ${jam}+08`;
const gagal = (janji, pola) => assert.rejects(janji, (e) => {
  const teks = `${e.code} ${e.message} ${e.detail ?? ''}`;
  assert.match(teks, pola);
  return true;
});

const u = await siapkan();
const { admin, sebagai, jam, cron } = u;
const tulis = {}; // id penting yang dipakai antar-uji

const sesi = async (tutor, tgl, slot) => (await admin(
  `select s.* from class_sessions s join lesson_slots l on l.id = s.slot_id
   where s.original_tutor_id = $1 and s.session_date = $2 and l.name = $3`, [tutor, tgl, slot]))[0];
const absen = async (s, tutor) =>
  (await admin('select * from attendance where session_id = $1 and tutor_id = $2', [s.id, tutor]))[0];
const kode = async (ruang) => (await admin(
  'select q.code from room_qr_codes q join rooms r on r.id = q.room_id where r.name = $1', [ruang]))[0].code;
let urut = 1000;
const scan = async (tutor, ruang, { ref = id(++urut), lat = -5.1, lng = 119.5 } = {}) =>
  (await sebagai(tutor, 'select check_in($1,$2,$3,$4) as h', [ref, await kode(ruang), lat, lng]))[0].h;
const unggah = (tutor, nama) =>
  sebagai(tutor, `insert into storage.objects (bucket_id, name) values ('attendance-photos', $1)`, [nama]);
const selfie = async (tutor, h) => {
  await unggah(tutor, `${tutor}/selfie/${h.attendance_id}.jpg`);
  await sebagai(tutor, 'select attach_selfie($1)', [h.attendance_id]);
};
const batalkanBelumAbsen = () => admin(`update whatsapp_logs set status = 'dibatalkan', attempts = 1 where status = 'antre'`);

await jam(wita('2027-01-03', '10:00')); // Minggu
for (const n of [S1, S2, A, B, C, D]) await admin('insert into auth.users (id) values ($1)', [n]);
await admin(`insert into profiles (id, full_name, username, wa_number, role) values ($1,'Staf Satu','admin','628110000001','staff_akademik')`, [S1]);

test('TC-003/004: password awal menutup semua data kecuali profil sendiri', async () => {
  await gagal(sebagai(S1, `select cancel_sessions('libur', null, '2027-01-04')`), /42501/);
  assert.equal((await sebagai(S1, 'select * from buildings')).length, 0);
  assert.equal((await sebagai(S1, 'select * from profiles')).length, 1);
  await sebagai('service', 'select service_password_changed($1)', [S1]);
  assert.equal((await sebagai(S1, 'select * from buildings')).length, 2);
});

test('TC-005/006: membuat akun dan username ganda', async () => {
  const buat = (uid, nama, user, peran = 'tutor', wa = '628120000001') =>
    sebagai('service', 'select service_create_profile($1,$2,$3,$4,$5,$6)', [S1, uid, nama, user, wa, peran]);
  await buat(S2, 'Staf Dua', 'staf dua', 'staff_akademik');
  await buat(A, 'Tutor A', 'Mr. Andi');
  await gagal(buat(B, 'Tutor B', '  mr.   ANDI '), /profiles_username_key_uq/);
  for (const jelek of ['ab', '.andi', 'andi.', 'an_di', 'andi..b']) {
    await gagal(buat(B, 'Tutor B', jelek), /profiles_username_format/);
  }
  await gagal(buat(B, 'Tutor B', 'budi', 'tutor', '08123456789'), /profiles_wa_format/);
  await buat(B, 'Tutor B', 'budi');
  await buat(C, 'Tutor C', 'cici');
  await buat(D, 'Tutor D', 'dedi');
  await gagal(sebagai(A, 'select list_my_sessions($1,$1)', ['2027-01-04']), /42501/);
  for (const t of [S2, A, B, C, D]) await sebagai('service', 'select service_password_changed($1)', [t]);
  await gagal(sebagai(A, `select service_create_profile($1,$2,'X Y','xyz','628120000001','staff_akademik')`, [S1, D]), /42501/);
});

test('TC-043: tanpa login semua tabel, RPC, dan foto tertutup', async () => {
  const relasi = await admin(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v')`);
  assert.equal(relasi.length, 15);
  // Satu-satunya pengecualian: logo, karena tampil di halaman masuk. Isinya hanya boleh logo dan waktunya.
  const kolom = await admin(`select attname::text from pg_attribute where attrelid = 'public.branding'::regclass and attnum > 0 order by attnum`);
  assert.deepEqual(kolom.map((x) => x.attname), ['id', 'logo', 'updated_at']);
  for (const hak of ['insert', 'update', 'delete', 'truncate']) {
    assert.equal((await admin(`select has_table_privilege('anon', 'public.branding', $1) b`, [hak]))[0].b, false, hak);
  }
  for (const { relname } of relasi.filter((r) => r.relname !== 'branding')) await gagal(sebagai(null, `select * from public.${relname}`), /42501/);
  const bisa = await admin(`select p.oid::regprocedure::text f from pg_proc p
    where pronamespace in ('public'::regnamespace,'private'::regnamespace)
      and proowner = 'pemilik'::regrole and has_function_privilege('anon', p.oid, 'execute')`);
  assert.deepEqual(bisa, []);
  await unggah(A, `${A}/koreksi/${id(900)}.jpg`);
  assert.equal((await sebagai(null, 'select * from storage.objects')).length, 0);
});

test('Hak pengguna login: fungsi service_* tertutup dan RLS aktif di semua tabel', async () => {
  const bisa = await admin(`select proname from pg_proc where pronamespace = 'public'::regnamespace
    and proname like 'service%' and has_function_privilege('authenticated', oid, 'execute')`);
  assert.deepEqual(bisa, []);
  const tanpaRls = await admin(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
  assert.deepEqual(tanpaRls, []);
});

test('TC-045/046/047: peran, akun tanpa profil, dan tulis langsung', async () => {
  await gagal(sebagai(A, `update profiles set role = 'staff_akademik' where id = $1`, [A]), /42501/);
  await gagal(sebagai(S1, `update profiles set role = 'tutor' where id = $1`, [A]), /42501/);
  assert.equal((await sebagai(id(999), 'select * from profiles')).length, 0);
  await gagal(sebagai(id(999), 'select list_my_sessions($1,$1)', ['2027-01-04']), /42501/);
  await gagal(sebagai(A, `insert into attendance (session_id, tutor_id, status) values ($1,$2,'tepat_waktu')`, [id(1), A]), /42501/);
  assert.equal((await sebagai(A, 'update app_settings set tolerance_minutes = 60 returning id')).length, 0);
});

test('TC-013/014/015: jadwal bentrok, aktivasi, dan salin periode', async () => {
  const [p] = await sebagai(S1, `insert into periods (name, start_date, end_date) values ('Januari','2027-01-04','2027-01-31') returning id`);
  tulis.periode = p.id;
  const slot = Object.fromEntries((await admin('select name, id from lesson_slots')).map((r) => [r.name, r.id]));
  const ruang = Object.fromEntries((await admin('select name, id from rooms')).map((r) => [r.name, r.id]));
  Object.assign(tulis, { slot, ruang });
  const baris = (s, r, t, subject) => ({ id: null, slot_id: slot[s], room_id: ruang[r], tutor_id: t, subject });
  const simpan = (rows) => sebagai(S1, 'select save_schedules($1,$2)', [p.id, JSON.stringify(rows)]);
  await gagal(sebagai(S1, 'select activate_period($1)', [p.id]), /PERIOD_EMPTY/);
  await gagal(simpan([baris('I', 'Ruang 1', A, 'Grammar'), baris('I', 'Ruang 2', A, 'Grammar')]), /SCHEDULE_INVALID.*TUTOR_CONFLICT/s);
  await gagal(simpan([baris('I', 'Ruang 1', A, 'Grammar'), baris('I', 'Ruang 1', B, 'Grammar')]), /SCHEDULE_INVALID.*ROOM_CONFLICT/s);
  await gagal(sebagai(A, 'select save_schedules($1,$2)', [p.id, '[]']), /42501/);
  await simpan([
    baris('I', 'Ruang 1', A, 'Speaking 1'), baris('II', 'Ruang 1', A, 'Grammar'),
    baris('IV', 'Ruang 3', A, 'Speaking 2'), baris('I', 'Ruang 2', B, 'Grammar'),
    baris('II', 'Ruang 2', C, 'Pronunciation')]);
  await sebagai(S1, 'select activate_period($1)', [p.id]);
  const hari = await admin('select distinct extract(isodow from session_date)::int h from class_sessions order by 1');
  assert.deepEqual(hari.map((r) => r.h), [1, 2, 3, 4]);
  assert.equal((await admin('select * from class_sessions')).length, 5 * 16);
  await gagal(sebagai(S1, `select copy_period($1,'Tumpuk','2027-01-31','2027-02-20')`, [p.id]), /periods_no_overlap/);
  const [k] = await sebagai(S1, `select copy_period($1,'Februari','2027-02-01','2027-02-28') as id`, [p.id]);
  const [st] = await admin('select status, (select count(*)::int from schedules where period_id = p.id) n from periods p where id = $1', [k.id]);
  assert.deepEqual(st, { status: 'draf', n: 5 });
});

test('TC-020/021: buka absen 07.45, batas menit 08.00.59 dan 08.01', async () => {
  await jam(wita('2027-01-04', '07:44:59'));
  await gagal(scan(A, 'Ruang 1'), /TOO_EARLY/);
  await jam(wita('2027-01-04', '08:00:59'));
  const a = await scan(A, 'Ruang 1');
  assert.equal(a.status, 'tepat_waktu');
  tulis.a1 = a;
  await jam(wita('2027-01-04', '08:01:00'));
  const b = await scan(B, 'Ruang 2');
  assert.deepEqual([b.status, b.late_minutes], ['terlambat', 1]);
  tulis.b1 = b;
});

test('TC-022/024: ruangan salah, scan ulang, dan Coba Lagi', async () => {
  await jam(wita('2027-01-05', '07:50'));
  await gagal(scan(B, 'Ruang 3'), /WRONG_ROOM.*Ruang 2/s);
  const ref = id(5001);
  const p = await scan(B, 'Ruang 2', { ref });
  await jam(wita('2027-01-05', '08:20'));
  for (const h of [await scan(B, 'Ruang 2', { ref }), await scan(B, 'Ruang 2')]) {
    assert.equal(h.already, true);
    assert.equal(h.checked_in_at, p.checked_in_at);
  }
  assert.equal((await admin('select * from attendance a join class_sessions s on s.id = a.session_id where a.tutor_id = $1 and s.session_date = $2', [B, '2027-01-05'])).length, 1);
});

test('TC-023: scan 09.20 dua kali di ruangan sama', async () => {
  await jam(wita('2027-01-05', '09:20'));
  const satu = await scan(A, 'Ruang 1');
  const dua = await scan(A, 'Ruang 1');
  assert.deepEqual([satu.status, satu.late_minutes, dua.status], ['terlambat', 80, 'tepat_waktu']);
});

test('TC-025: GPS di dalam, di luar, mati, dan koordinat tidak disimpan', async () => {
  assert.deepEqual([tulis.a1.gps, tulis.a1.review_status], ['di_dalam', 'tidak_perlu']);
  await jam(wita('2027-01-06', '07:50'));
  const luar = await scan(A, 'Ruang 1', { lat: -5.11, lng: 119.5 });
  assert.equal(luar.gps, 'di_luar');
  assert.ok(Math.abs(luar.distance_m - 1112) < 5);
  assert.equal(luar.review_status, 'perlu_dicek');
  const mati = await scan(B, 'Ruang 2', { lat: null, lng: null });
  assert.deepEqual([mati.gps, mati.review_status], ['tidak_terbaca', 'perlu_dicek']);
  Object.assign(tulis, { luar, mati });
  const kolom = await admin(`select column_name from information_schema.columns where table_name = 'attendance' and column_name ~ 'lat|lng|lon'`);
  assert.deepEqual(kolom.filter((k) => k.column_name !== 'late_minutes'), []);
});

test('TC-026/048: selfie dan folder foto', async () => {
  assert.equal(tulis.luar.selfie_required, true);
  await gagal(sebagai(A, 'select attach_selfie($1)', [tulis.luar.attendance_id]), /FILE_MISSING/);
  await gagal(unggah(B, `${A}/selfie/${tulis.luar.attendance_id}.jpg`), /42501/);
  await selfie(A, tulis.luar);
  assert.equal((await sebagai(B, `select * from storage.objects where name like $1`, [`${A}/%`])).length, 0);
  assert.equal((await sebagai(A, 'delete from storage.objects returning id')).length, 0);
  await jam(wita('2027-01-06', '09:30'));
  assert.equal((await scan(A, 'Ruang 1')).selfie_required, false);
  await gagal(sebagai(B, 'select attach_selfie($1)', [tulis.mati.attendance_id]), /SELFIE_EXPIRED/);
  await cron('run_status_tasks');
  const [r] = await admin('select review_reasons from attendance where id = $1', [tulis.mati.attendance_id]);
  assert.deepEqual(r.review_reasons, ['gps_tidak_terbaca', 'selfie_tidak_ada']);
});

test('TC-027: Tidak Hadir setelah sesi selesai', async () => {
  const s = await sesi(C, '2027-01-06', 'II');
  await jam(wita('2027-01-06', '10:59'));
  await cron('run_status_tasks');
  assert.equal(await absen(s, C), undefined);
  await jam(wita('2027-01-06', '11:00'));
  await cron('run_status_tasks');
  await cron('run_status_tasks');
  assert.equal((await absen(s, C)).status, 'tidak_hadir');
});

test('TC-031: memeriksa Perlu Dicek', async () => {
  const periksa = (a, ok, n) => sebagai(S1, 'select review_attendance($1,$2,$3)', [a, ok, n]);
  await gagal(periksa(tulis.mati.attendance_id, false, ''), /REASON_REQUIRED/);
  await gagal(sebagai(A, 'select review_attendance($1,true)', [tulis.luar.attendance_id]), /42501/);
  await periksa(tulis.mati.attendance_id, false, 'Tidak ada di kelas');
  await periksa(tulis.luar.attendance_id, true, null);
  await gagal(periksa(tulis.luar.attendance_id, true, null), /CONFLICT/);
  const r = await admin('select status from attendance where id = any($1) order by status', [[tulis.mati.attendance_id, tulis.luar.attendance_id]]);
  assert.deepEqual(r.map((x) => x.status).sort(), ['tepat_waktu', 'tidak_hadir']);
});

test('TC-032/033/053: koreksi absen', async () => {
  const s = await sesi(A, '2027-01-06', 'IV');
  await jam(wita('2027-01-07', '07:00'));
  await cron('run_status_tasks');
  const ajukan = (t, req, se, jamDatang = '13:07', alasan = 'Kamera rusak') =>
    sebagai(t, 'select submit_correction($1,$2,$3,$4)', [req, se, jamDatang, alasan]);
  await gagal(ajukan(A, id(901), s.id), /FILE_MISSING/);
  await gagal(ajukan(B, id(901), s.id), /NOT_FOUND/);
  await gagal(ajukan(A, id(901), s.id, '14:30'), /ARRIVAL_INVALID/);
  await unggah(A, `${A}/koreksi/${id(901)}.jpg`);
  await ajukan(A, id(901), s.id);
  await gagal(ajukan(A, id(900), s.id), /requests_pending_correction_uq/);
  await gagal(sebagai(A, 'select decide_request($1,true)', [id(901)]), /42501/);
  await sebagai(S1, 'select decide_request($1,true)', [id(901)]);
  const a = await absen(s, A);
  assert.deepEqual([a.status, a.late_minutes], ['terlambat', 7]);
  await gagal(sebagai(S2, `select decide_request($1,false,'terlambat')`, [id(901)]), /CONFLICT/);
  const lama = await sesi(A, '2027-01-04', 'II');
  await jam(wita('2027-01-07', '11:01'));
  await gagal(ajukan(A, id(900), lama.id, '09:35'), /CORRECTION_EXPIRED/);
});

test('TC-028/029: pengingat biasa, pindah gedung, sudah absen, dan gagal kirim', async () => {
  const pesan = async (s, t) => (await admin('select * from whatsapp_logs where dedupe_key = $1', [`pengingat:${s.id}:${t}`]))[0];
  const pagi = await sesi(A, '2027-01-11', 'I'), siang = await sesi(A, '2027-01-11', 'IV'), b = await sesi(B, '2027-01-11', 'I');
  await jam(wita('2027-01-11', '07:50'));
  await scan(B, 'Ruang 2');
  await jam(wita('2027-01-11', '07:54'));
  await cron('run_queue_tasks');
  assert.equal(await pesan(pagi, A), undefined);
  await jam(wita('2027-01-11', '07:55'));
  await cron('run_queue_tasks');
  await cron('run_queue_tasks');
  assert.match((await pesan(pagi, A)).body, /Speaking 1 mulai pukul 08\.00 WITA di Ruang 1/);
  assert.equal(await pesan(b, B), undefined);
  // Gagal tiga kali
  for (let i = 0; i < 3; i++) {
    await jam(wita('2027-01-11', `07:5${5 + i}:30`));
    const [m] = await sebagai('service', 'select * from service_claim_messages(40)');
    assert.equal(m.target, '628120000001');
    await sebagai('service', `select service_complete_message($1,false,null,'X')`, [m.id]);
  }
  assert.deepEqual([(await pesan(pagi, A)).status, (await pesan(pagi, A)).attempts], ['gagal', 3]);
  await jam(wita('2027-01-11', '12:44'));
  await cron('run_queue_tasks');
  assert.equal(await pesan(siang, A), undefined);
  await jam(wita('2027-01-11', '12:45'));
  await cron('run_queue_tasks');
  assert.equal((await pesan(siang, A)).type, 'pengingat_pindah');
  await batalkanBelumAbsen();
});

test('TC-030: satu peringatan gabungan per staf', async () => {
  await jam(wita('2027-01-12', '08:09'));
  await cron('run_queue_tasks');
  const ambil = () => admin(`select * from whatsapp_logs where dedupe_key like $1`, [`belum_absen:${Date.parse('2027-01-12T00:00:00Z') / 1000}:%`]);
  assert.equal((await ambil()).length, 0);
  await jam(wita('2027-01-12', '08:10'));
  await cron('run_queue_tasks');
  await cron('run_queue_tasks');
  const m = await ambil();
  assert.equal(m.length, 2);
  for (const x of m) assert.match(x.body, /Tutor A.*Tutor B/s);
});

test('TC-017: pengganti', async () => {
  await jam(wita('2027-01-12', '18:00'));
  const s = await sesi(A, '2027-01-13', 'I');
  const ganti = (t) => sebagai(S1, 'select set_substitute($1,$2)', [s.id, t]);
  await gagal(ganti(B), /TUTOR_CONFLICT/);
  await gagal(ganti(S2), /TUTOR_INACTIVE/);
  await ganti(D);
  await jam(wita('2027-01-13', '07:55'));
  await cron('run_queue_tasks');
  const m = await admin(`select recipient_id from whatsapp_logs where session_id = $1 and type = 'pengingat'`, [s.id]);
  assert.deepEqual(m.map((x) => x.recipient_id), [D]);
  await gagal(scan(A, 'Ruang 1'), /TOO_EARLY|NO_SESSION|WRONG_ROOM/);
  assert.equal((await scan(D, 'Ruang 1')).status, 'tepat_waktu');
  await gagal(ganti(A), /ALREADY_CHECKED_IN/);
});

test('TC-018: batalkan satu tanggal dan pulihkan satu sesi', async () => {
  await jam(wita('2027-01-13', '18:00'));
  await sebagai(S1, `select cancel_sessions('Hari libur', null, '2027-01-14')`);
  const s = await sesi(A, '2027-01-14', 'IV');
  await sebagai(S1, 'select restore_session($1)', [s.id]);
  await jam(wita('2027-01-14', '09:35'));
  await cron('run_queue_tasks');
  await cron('run_status_tasks');
  const r = await admin(`select count(*)::int n from attendance a join class_sessions s on s.id = a.session_id where s.session_date = '2027-01-14'`);
  assert.equal(r[0].n, 0);
  assert.equal((await admin(`select * from whatsapp_logs w join class_sessions s on s.id = w.session_id where s.session_date = '2027-01-14'`)).length, 0);
  await jam(wita('2027-01-14', '14:30'));
  await cron('run_status_tasks');
  assert.equal((await absen(s, A)).status, 'tidak_hadir');
});

test('TC-034: lapor sakit', async () => {
  await jam(wita('2027-01-17', '19:00'));
  const [h] = await sebagai(B, `select submit_absence($1,'sakit','2027-01-18','2027-01-18') as h`, [id(910)]);
  assert.equal(h.h.affected_sessions, 1);
  const [d] = await sebagai(S1, `select status, needs_substitute from session_details where original_tutor_id = $1 and session_date = '2027-01-18'`, [B]);
  assert.deepEqual(d, { status: 'sakit', needs_substitute: true });
  const m = await admin(`select body from whatsapp_logs where type = 'sakit'`);
  assert.equal(m.length, 2);
  await gagal(sebagai(B, `select submit_absence($1,'sakit','2027-01-16','2027-01-16')`, [id(911)]), /VALIDATION/);
  await jam(wita('2027-01-18', '08:05'));
  await gagal(scan(B, 'Ruang 2'), /MARKED_ABSENT/);
});

test('TC-035: izin', async () => {
  await jam(wita('2027-01-18', '18:00'));
  const izin = (t, req, tgl) => sebagai(t, `select submit_absence($1,'izin',$2,$2,'Urusan keluarga')`, [req, tgl]);
  await izin(C, id(912), '2027-01-19');
  const s = await sesi(C, '2027-01-19', 'II');
  assert.equal(await absen(s, C), undefined);
  await sebagai(S1, 'select decide_request($1,true)', [id(912)]);
  assert.equal((await absen(s, C)).status, 'izin');
  await jam(wita('2027-01-20', '09:31'));
  await gagal(izin(C, id(913), '2027-01-20'), /LEAVE_TOO_LATE/);
});

test('TC-009/010: QR baru dan ruangan yang masih dipakai', async () => {
  await jam(wita('2027-01-21', '07:50'));
  const lama = await kode('Ruang 2');
  await sebagai(S1, 'select regenerate_room_qr($1)', [tulis.ruang['Ruang 2']]);
  await gagal(sebagai(B, 'select check_in($1,$2)', [id(5002), lama]), /QR_INVALID/);
  await gagal(sebagai(S1, 'update rooms set is_active = false where id = $1', [tulis.ruang['Ruang 2']]), /IN_USE/);
});

test('TC-011/012: toleransi dan jam pelajaran', async () => {
  await jam(wita('2027-01-21', '08:30'));
  await sebagai(S1, 'update app_settings set tolerance_minutes = 5');
  assert.equal((await sesi(A, '2027-01-21', 'I')).tolerance_minutes, 0);
  assert.equal((await sesi(A, '2027-01-21', 'II')).tolerance_minutes, 5);
  await gagal(sebagai(S1, `update lesson_slots set end_time = '09:45' where id = $1`, [tulis.slot.I]), /SCHEDULE_INVALID/);
  await sebagai(S1, `update lesson_slots set start_time = '13:15' where id = $1`, [tulis.slot.IV]);
  assert.equal((await sesi(A, '2027-01-25', 'IV')).starts_at.toISOString(), '2027-01-25T05:15:00.000Z');
});

test('TC-016: menukar tutor dua ruangan pada periode aktif', async () => {
  const b = await admin(`select * from schedules where period_id = $1 and slot_id = $2`, [tulis.periode, tulis.slot.I]);
  const [x, y] = b;
  const rows = [{ ...x, tutor_id: y.tutor_id }, { ...y, tutor_id: x.tutor_id }];
  await sebagai(S1, 'select save_schedules($1,$2)', [tulis.periode, JSON.stringify(rows)]);
  const s = await admin(`select session_date::text d, original_tutor_id t from class_sessions where schedule_id = $1 and session_date in ('2027-01-21','2027-01-25') order by 1`, [x.id]);
  assert.deepEqual(s.map((r) => r.t), [x.tutor_id, y.tutor_id]);
});

test('TC-007/008/002: reset password dan nonaktifkan akun', async () => {
  const aktif = (pelaku, t, v) => sebagai('service', 'select service_set_user_active($1,$2,$3)', [pelaku, t, v]);
  await sebagai('service', 'select service_mark_password_reset($1,$2)', [S1, C]);
  await gagal(sebagai(C, 'select list_my_sessions($1,$1)', ['2027-01-21']), /42501/);
  await gagal(sebagai('service', 'select service_mark_password_reset($1,$1)', [S1]), /USE_CHANGE_PASSWORD/);
  await gagal(aktif(S1, C, false), /HAS_FUTURE_SESSIONS/);
  await aktif(S1, D, false);
  assert.equal((await sebagai(D, 'select * from profiles')).length, 0);
  await aktif(S1, S2, false);
  await gagal(aktif(S1, S1, false), /LAST_STAFF/);
  await gagal(aktif(S2, S1, false), /42501/);
});

test('TC-036/039/044: rekap sama dengan hitungan terpisah dan terbatas untuk tutor', async () => {
  await jam(wita('2027-02-01', '07:00'));
  await cron('run_status_tasks');
  const rekap = await sebagai(S1, `select * from get_monthly_recap('2027-01-15')`);
  const semua = await admin(`select s.*, a.status, a.late_minutes, a.tutor_id from class_sessions s left join attendance a on a.session_id = s.id where not is_cancelled`);
  for (const r of rekap) {
    const bertugas = semua.filter((x) => x.assigned_tutor_id === r.tutor_id && x.tutor_id === r.tutor_id);
    const n = (st) => bertugas.filter((x) => x.status === st).length;
    assert.deepEqual(
      [r.on_time, r.late, r.absent, r.sick, r.leave, r.unfinalized].map(Number),
      [n('tepat_waktu'), n('terlambat'), n('tidak_hadir'), n('sakit'), n('izin'), 0], r.full_name);
    assert.equal(Number(r.late_minutes), bertugas.reduce((t, x) => t + x.late_minutes, 0));
    const dasar = n('tepat_waktu') + n('terlambat') + n('tidak_hadir');
    assert.equal(Number(r.on_time_pct), dasar ? Math.round((1000 * n('tepat_waktu')) / dasar) / 10 : 0);
  }
  assert.equal(rekap.length, 4);
  const milikA = await sebagai(A, `select * from get_monthly_recap('2027-01-15')`);
  assert.deepEqual(milikA.map((r) => r.tutor_id), [A]);
  assert.deepEqual(milikA[0], rekap.find((r) => r.tutor_id === A));
  for (const t of ['room_qr_codes', 'whatsapp_logs', 'audit_logs', 'rooms', 'session_details', 'periods']) {
    assert.equal((await sebagai(A, `select * from ${t}`)).length, 0, t);
  }
  assert.equal((await sebagai(A, 'select * from attendance where tutor_id <> $1', [A])).length, 0);
});

test('TC-042: riwayat perubahan tercatat dan tidak dapat diubah', async () => {
  const [r] = await admin(`select * from audit_logs where entity = 'attendance' and entity_id = $1 and reason is not null`, [tulis.mati.attendance_id]);
  assert.deepEqual([r.actor_id, r.reason, r.new_value.status], [S1, 'Tidak ada di kelas', 'tidak_hadir']);
  await gagal(sebagai(S1, 'delete from audit_logs'), /42501/);
  await gagal(sebagai(S1, `update audit_logs set reason = 'x'`), /42501/);
});

test('TC-041: penghapusan sesuai masa simpan', async () => {
  const jalur = `${A}/selfie/${tulis.luar.attendance_id}.jpg`;
  const hapus = async () => (await sebagai('service', 'select path from service_photos_to_purge(200)')).map((r) => r.path);
  await jam(wita('2027-04-05', '02:00'));
  assert.ok(!(await hapus()).includes(jalur));
  await jam(wita('2027-04-07', '02:00'));
  assert.ok((await hapus()).includes(jalur));
  await sebagai('service', 'select service_mark_photos_purged($1)', [[jalur]]);
  const [a] = await admin('select status, selfie_path from attendance where id = $1', [tulis.luar.attendance_id]);
  assert.deepEqual(a, { status: 'tepat_waktu', selfie_path: null });
  await jam(wita('2029-03-01', '02:00'));
  await cron('run_daily_tasks');
  assert.equal((await admin('select * from class_sessions')).length, 0);
  assert.equal((await admin('select * from whatsapp_logs')).length, 0);
});
