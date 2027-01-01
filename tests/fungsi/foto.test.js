// purge-photos: kode asli + aturan masa simpan dari migrasi (TC-041).
import test from 'node:test';
import assert from 'node:assert/strict';
import { bersihkanFoto } from '../../supabase/functions/_shared/foto.ts';
import { tiruanSupabase } from '../tiruan-supabase.js';

const s = await tiruanSupabase({ asal: ['http://localhost'] });
await s.adminPertama();
const tutor = await s.buatAkun('tutor', 'Tutor Satu');
const db = s.u.admin;
const hari = (n) => s.u.jam(new Date(Date.parse('2027-01-11T10:00:00+08:00') + n * 864e5).toISOString());
await hari(0);
const [{ id: p }] = await db(`insert into periods (name, start_date, end_date) values ('Uji','2027-01-11','2027-01-14') returning id`);
await db(`insert into schedules (period_id, slot_id, room_id, tutor_id, subject)
  select $1, l.id, r.id, $2, 'Uji' from lesson_slots l, rooms r where l.name = 'I' and r.name = 'Ruang 1'`, [p, tutor]);
await hari(-1);
await s.u.sebagai((await db(`select id from profiles where username = 'admin'`))[0].id, 'select activate_period($1)', [p]);
await hari(0);
const [{ id: sesi }] = await db('select id from class_sessions order by starts_at limit 1');
const [{ id: absen }] = await db(`insert into attendance (session_id, tutor_id, status, checked_in_at, selfie_path) values ($1,$2,'tepat_waktu',uji.now(),'t/selfie/a.jpg') returning id`, [sesi, tutor]);
await db(`insert into requests (tutor_id, type, session_id, arrival_at, date_from, date_to, reason, photo_path) values ($1,'koreksi',$2,uji.now(),'2027-01-11','2027-01-11','Alasan','t/koreksi/b.jpg')`, [tutor, sesi]);
const simpan = (...nama) => db(`insert into storage.objects (bucket_id, name) select 'attendance-photos', unnest($1::text[])`, [nama]);
await simpan('t/selfie/a.jpg', 't/koreksi/b.jpg', 't/koreksi/yatim.jpg');
const sisa = async () => (await db('select name from storage.objects order by 1')).map((r) => r.name);

test('foto yatim dihapus setelah 1 hari; selfie setelah 90 hari; koreksi menunggu dipertahankan', async () => {
  assert.deepEqual(await bersihkanFoto(s.layanan), { deleted: 0 });
  await hari(2);
  assert.deepEqual(await bersihkanFoto(s.layanan), { deleted: 1 });
  assert.deepEqual(await sisa(), ['t/koreksi/b.jpg', 't/selfie/a.jpg']);
  await hari(91);
  assert.deepEqual(await bersihkanFoto(s.layanan), { deleted: 1 });
  assert.deepEqual(await sisa(), ['t/koreksi/b.jpg']);
  assert.deepEqual(await db('select status, selfie_path from attendance where id = $1', [absen]), [{ status: 'tepat_waktu', selfie_path: null }]);
  await db(`update requests set status = 'ditolak'`);
  assert.deepEqual(await bersihkanFoto(s.layanan), { deleted: 1 });
  assert.equal((await db('select photo_path p from requests'))[0].p, null);
});

test('lebih dari 200 foto dihapus bertahap dan berhenti di batas waktu', async () => {
  await simpan(...Array.from({ length: 450 }, (_, i) => `t/koreksi/${i}.jpg`));
  await hari(95);
  let kini = 0;
  assert.deepEqual(await bersihkanFoto(s.layanan, { jam: () => (kini += 20_000) }), { deleted: 400 });
  assert.deepEqual(await bersihkanFoto(s.layanan), { deleted: 50 });
});

test('Storage gagal: berhenti dan tidak menandai foto sebagai terhapus', async () => {
  const dipanggil = [];
  const rpc = async (nama) => { dipanggil.push(nama); return [{ path: 'x' }]; };
  await assert.rejects(bersihkanFoto({ rpc, hapusFoto: async () => [] }));
  await assert.rejects(bersihkanFoto({ rpc, hapusFoto: async () => { throw new Error('x'); } }));
  assert.ok(!dipanggil.includes('service_mark_photos_purged'));
});
