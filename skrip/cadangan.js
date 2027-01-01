// Isi cadangan, enkripsi, dan SQL pemulihan. Tidak menyentuh jaringan.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

/** Urutan mengikuti ketergantungan, sehingga foreign key tetap diperiksa saat dipulihkan. */
export const TABEL = ['auth.users', 'auth.identities', 'public.profiles', 'public.app_settings', 'public.branding', 'public.buildings', 'public.rooms',
  'public.room_qr_codes', 'public.lesson_slots', 'public.programs', 'public.periods', 'public.tutor_unavailability', 'public.camp_tutors', 'public.students', 'public.enrollments', 'public.schedules', 'public.class_sessions', 'public.attendance', 'public.grades',
  'public.requests', 'public.whatsapp_logs', 'public.audit_logs'];
/** Kolom yang dihitung sendiri oleh database dan tidak boleh diisi. */
const DIHITUNG = { 'auth.users': ['confirmed_at'], 'auth.identities': ['email'], 'public.profiles': ['username_key'] };

/** Satu perintah baca, sehingga semua tabel berasal dari saat yang sama. */
export const SQL_BACA = `select json_build_object(${TABEL.map((t) => `'${t}', (select coalesce(json_agg(x), '[]') from ${t} x)`).join(', ')}) as isi`;

/** CLI Supabase menjawab [baris] di Terminal biasa dan { rows: [baris] } bila dijalankan oleh agen AI. */
export function barisPertama(keluaran) {
  const awal = keluaran.search(/^[[{]/m);
  if (awal < 0) throw new Error('Jawaban Supabase tidak bisa dibaca.');
  const isi = JSON.parse(keluaran.slice(awal));
  return (Array.isArray(isi) ? isi : isi.rows)[0];
}

const TANDA = Buffer.from('OTT-CADANGAN-1\n');
const kunci = (sandi, garam) => scryptSync(sandi, garam, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 });

export function kunciRapat(data, sandi) {
  const garam = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', kunci(sandi, garam), iv);
  c.setAAD(TANDA);
  const isi = Buffer.concat([c.update(gzipSync(JSON.stringify(data))), c.final()]);
  return Buffer.concat([TANDA, garam, iv, c.getAuthTag(), isi]);
}

export function buka(berkas, sandi) {
  const n = TANDA.length;
  if (!berkas.subarray(0, n).equals(TANDA)) throw new Error('Ini bukan file cadangan OnTime Teacher.');
  const d = createDecipheriv('aes-256-gcm', kunci(sandi, berkas.subarray(n, n + 16)), berkas.subarray(n + 16, n + 28));
  d.setAAD(TANDA);
  d.setAuthTag(berkas.subarray(n + 28, n + 44));
  let isi;
  try { isi = Buffer.concat([d.update(berkas.subarray(n + 44)), d.final()]); } catch { throw new Error('Kata sandi salah atau file rusak.'); }
  return JSON.parse(gunzipSync(isi));
}

/** Hanya untuk proyek baru yang sudah menjalankan semua migrasi dan belum punya akun. */
export function sqlPulih({ tabel }) {
  const publik = TABEL.filter((t) => t.startsWith('public.'));
  // Program sudah diisi migrasi. Cadangan lama belum memuatnya, jadi isi dari migrasi dipertahankan.
  const dikosongkan = publik.filter((t) => t !== 'public.programs' || tabel[t]);
  const pemicu = (aksi) => publik.map((t) => `alter table ${t} ${aksi} trigger user;`).join('\n');
  const isi = TABEL.filter((t) => tabel[t]?.length).map((t) => {
    const kolom = Object.keys(tabel[t][0]).filter((k) => !DIHITUNG[t]?.includes(k)).map((k) => `"${k}"`).join(', ');
    const json = JSON.stringify(tabel[t]);
    let pagar = '$isi$';
    while (json.includes(pagar)) pagar = `$isi${randomBytes(4).toString('hex')}$`;
    return `insert into ${t} (${kolom}) overriding system value select ${kolom} from json_populate_recordset(null::${t}, ${pagar}${json}${pagar});`;
  });
  return `begin;
do $cek$ begin
  if exists (select 1 from auth.users) then raise exception 'Proyek tujuan sudah punya akun, jadi tidak ditimpa'; end if;
end $cek$;
truncate ${dikosongkan.join(', ')};
${pemicu('disable')}
${isi.join('\n')}
${pemicu('enable')}
select setval(pg_get_serial_sequence('public.audit_logs', 'id'), greatest((select max(id) from public.audit_logs), 1));
commit;
`;
}
