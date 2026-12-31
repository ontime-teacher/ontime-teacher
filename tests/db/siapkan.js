// PostgreSQL sementara di memori dengan tiruan bagian Supabase yang dipakai migrasi.
// Yang TIDAK terwakili: Auth, Storage API, Vault, pg_cron, dan pg_net yang asli.
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

const AKAR = new URL('../../supabase/', import.meta.url);

const TIRUAN = `
create role anon nologin; create role authenticated nologin;
create role service_role nologin bypassrls;
create role pemilik nologin nosuperuser; -- seperti "postgres" di Supabase: pemilik tabel, bukan superuser
grant anon, authenticated, service_role to pemilik;
do $$ begin execute format('grant create on database %I to pemilik', current_database()); end $$;
grant all on schema public to pemilik;
-- Hak bawaan proyek lama yang longgar, agar pencabutan di migrasi 0800 ikut teruji
alter default privileges for role pemilik in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role pemilik in schema public grant all on functions to anon, authenticated, service_role;

create schema uji;
create function uji.now() returns timestamptz language sql stable as
  $$ select coalesce(nullif(current_setting('uji.jam', true), '')::timestamptz, pg_catalog.now()) $$;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text,
  created_at timestamptz default uji.now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
alter table storage.objects owner to pemilik; alter table storage.buckets owner to pemilik;
grant all on storage.objects to anon, authenticated, service_role;
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
create schema net;
create table net.panggilan (url text, headers jsonb);
create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint
  language sql as $$ insert into net.panggilan values (url, headers); select 1::bigint $$;
create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(text, text, text) returns bigint language sql as
  $$ insert into cron.job values ($1,$2,$3) on conflict (jobname) do update set schedule=$2, command=$3; select 1::bigint $$;
grant usage on schema uji, auth, storage, vault, net, cron to public;
grant all on all tables in schema auth, storage, vault, net, cron to pemilik;
`;

export async function siapkan() {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(TIRUAN);
  await db.exec('set role pemilik');
  const berkas = readdirSync(new URL('migrations/', AKAR)).filter((f) => f.endsWith('.sql')).sort();
  for (const nama of [...berkas.map((f) => `migrations/${f}`), 'seed.sql']) {
    const sql = readFileSync(new URL(nama, AKAR), 'utf8')
      .replace(/\bnow\(\)/g, 'uji.now()') // jam yang bisa diatur
      .replace(/^create extension if not exists pg_(cron|net);$/gm, '');
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`${nama}: ${e.message}`, { cause: e });
    }
  }
  await db.exec('reset role');

  const satu = async (sql, p = []) => (await db.query(sql, p)).rows;
  return {
    db,
    berkas,
    /** Query sebagai superuser, untuk menyiapkan dan memeriksa data. */
    admin: satu,
    jam: (iso) => satu(`select set_config('uji.jam', $1, false)`, [iso]),
    /** Query sebagai pengguna. uid null = tanpa login; 'service' = Edge Function. */
    sebagai: (uid, sql, p = []) =>
      db.transaction(async (tx) => {
        const peran = uid === 'service' ? 'service_role' : uid ? 'authenticated' : 'anon';
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid && uid !== 'service' ? uid : '']);
        await tx.exec(`set local role ${peran}`);
        return (await tx.query(sql, p)).rows;
      }),
    /** Menjalankan tugas Cron sebagai pemilik database. */
    cron: (fungsi) =>
      db.transaction(async (tx) => {
        await tx.exec('set local role pemilik');
        await tx.exec(`select private.${fungsi}()`);
      }),
  };
}
