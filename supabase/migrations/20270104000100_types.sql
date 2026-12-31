-- Ekstensi dan skema
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

create schema if not exists private;
revoke all on schema private from public;

-- Enum
create type public.app_role as enum ('staff_akademik', 'tutor');
create type public.program_type as enum ('intensive', 'ism');
create type public.period_status as enum ('draf', 'aktif', 'selesai');
create type public.attendance_status as enum
  ('belum_absen', 'tepat_waktu', 'terlambat', 'tidak_hadir', 'sakit', 'izin');
create type public.review_status as enum
  ('tidak_perlu', 'perlu_dicek', 'disetujui', 'ditolak');
create type public.gps_result as enum ('di_dalam', 'di_luar', 'tidak_terbaca');
create type public.request_type as enum ('koreksi', 'sakit', 'izin');
create type public.request_status as enum
  ('menunggu', 'disetujui', 'ditolak', 'tercatat');
create type public.message_type as enum
  ('pengingat', 'pengingat_pindah', 'belum_absen', 'sakit');
create type public.message_status as enum
  ('antre', 'diproses', 'terkirim', 'gagal', 'dibatalkan');
