// Cadangan terenkripsi dan latihan pemulihan (tech spec 11.5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SQL_BACA, TABEL, barisPertama, buka, kunciRapat, sqlPulih } from '../../skrip/cadangan.js';
import { latihan } from '../../skrip/latihan.js';
import { siapkan } from './siapkan.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S = id(1), A = id(11), B = id(12);
const { admin, sebagai, jam } = await siapkan();
await admin('create table auth.identities (id uuid, user_id uuid, identity_data jsonb)');
await admin('alter table auth.users add column encrypted_password text');
await jam('2027-01-10T10:00+08');
for (const [n, nama, peran] of [[S, 'Staf', 'staff_akademik'], [A, `Tutor "A" $isi$ 'kutip'; \\ Ü`, 'tutor'], [B, 'Tutor B', 'tutor']]) {
  await admin(`insert into auth.users (id, email, encrypted_password) values ($1::uuid,$1::text || '@x.invalid','$2a$10$abc')`, [n]);
  await admin(`insert into auth.identities values (gen_random_uuid(), $1, '{"sub":"x"}')`, [n]);
  await admin(`insert into profiles (id, full_name, username, wa_number, role, must_change_password, created_by) values ($1,$2,$3,'628110000001',$4,false,$5)`, [n, nama, `akun${n.slice(-2)}`, peran, n === S ? null : S]);
}
const [{ id: p }] = await admin(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-14') returning id`);
await admin(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
  select $1, l.id, r.id, $2, 'Uji' from lesson_slots l, rooms r where l.name = 'I' and r.name = 'Ruang 1'`, [p, A]);
await sebagai(S, 'select activate_period($1)', [p]);
await admin(`insert into tutor_unavailability (tutor_id, days, private_reason) values ($1,'{2,3}','Kuliah')`, [A]);
await admin('insert into camp_tutors (period_id, tutor_id) values ($1,$2)', [p, B]);
await sebagai(S, 'select add_students($1,$2)', [p, [{ full_name: 'Siswa Uji', gender: 'P', class_code: 'PIM-A1', pt_grammar: 40, pt_speaking: 60 }]]);
await jam('2027-01-11T08:05+08');
const [{ id: sesi }] = await admin('select id from class_sessions order by starts_at limit 1');
await sebagai(S, 'select set_substitute($1,$2,$3)', [sesi, B, 'Mangkir']);
await admin(`insert into whatsapp_logs (type, recipient_id, session_id, dedupe_key, body, expires_at) values ('pengingat',$1,$2,'a',E'baris\\nbaru',uji.now())`, [A, sesi]);
await admin(`set timezone = 'UTC'`);
const [{ isi }] = await admin(SQL_BACA);
const cadangan = { dibuat: 'x', proyek: 'y', tabel: isi };

test('file terkunci: sandi salah dan file yang diubah ditolak, isi tidak terbaca', () => {
  const f = kunciRapat(cadangan, 'kata sandi uji');
  assert.deepEqual(buka(f, 'kata sandi uji'), cadangan);
  assert.ok(!f.includes('628110000001') && !f.includes('Tutor'));
  assert.throws(() => buka(f, 'kata sandi ujj'), /salah atau file rusak/);
  const rusak = Buffer.from(f); rusak[rusak.length - 5] ^= 1;
  assert.throws(() => buka(rusak, 'kata sandi uji'), /salah atau file rusak/);
  assert.throws(() => buka(Buffer.from('halo dunia, ini bukan cadangan'), 'x'), /bukan file cadangan/);
});

test('kedua bentuk jawaban CLI Supabase terbaca', () => {
  assert.deepEqual(barisPertama('Target: x\n[\n  {"isi": 1}\n]\n'), { isi: 1 });
  assert.deepEqual(barisPertama('Target: x\n{"boundary": "b", "rows": [{"isi": 1}]}'), { isi: 1 });
  assert.throws(() => barisPertama('┌─────┐'), /tidak bisa dibaca/);
});

test('semua tabel aplikasi ikut dicadangkan dan pulih tanpa selisih', async () => {
  const tabel = (await admin(`select 'public.' || tablename as t from pg_tables where schemaname = 'public'`)).map((r) => r.t);
  assert.deepEqual(tabel.sort(), TABEL.filter((t) => t.startsWith('public.')).sort());
  const hasil = Object.fromEntries(await latihan(cadangan));
  assert.deepEqual([hasil['auth.users'], hasil['public.class_sessions'], hasil['public.attendance'], hasil['public.whatsapp_logs'], hasil['public.tutor_unavailability'], hasil['public.camp_tutors'], hasil['public.students'], hasil['public.enrollments']], [3, 4, 1, 1, 1, 1, 1, 1]);
  assert.ok(hasil['public.audit_logs'] > 3);
});

test('data yang tidak utuh ditolak, dan proyek yang sudah berisi tidak ditimpa', async () => {
  const cacat = structuredClone(cadangan);
  cacat.tabel['public.rooms'] = [];
  await assert.rejects(latihan(cacat), /foreign key/);
  const tujuan = await siapkan();
  await tujuan.admin('insert into auth.users (id) values ($1)', [S]);
  await assert.rejects(tujuan.db.exec(sqlPulih(cadangan)), /sudah punya akun/);
});

test('cadangan lama yang belum mengenal program tetap pulih, dan daftar program tidak hilang', async () => {
  const lama = structuredClone(cadangan);
  for (const t of ['programs', 'tutor_unavailability', 'camp_tutors']) delete lama.tabel[`public.${t}`];
  for (const p of lama.tabel['public.periods']) delete p.program;
  for (const t of ['public.schedules', 'public.class_sessions']) for (const b of lama.tabel[t]) delete b.class_code;
  const tujuan = await siapkan();
  await tujuan.admin('create table auth.identities (id uuid, user_id uuid, identity_data jsonb)');
  await tujuan.admin('alter table auth.users add column encrypted_password text');
  await tujuan.db.exec(sqlPulih(lama));
  const [h] = await tujuan.admin('select (select count(*)::int from programs) p, (select count(*)::int from class_sessions) s');
  assert.deepEqual(h, { p: 3, s: 4 });
});
