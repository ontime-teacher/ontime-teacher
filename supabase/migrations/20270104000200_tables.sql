create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null,
  username text not null,
  username_key text not null generated always as
    (lower(regexp_replace(btrim(username), '\s+', ' ', 'g'))) stored,
  wa_number text not null,
  role public.app_role not null default 'tutor',
  is_active boolean not null default true,
  must_change_password boolean not null default true,
  privacy_ack_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_full_name_len check (char_length(btrim(full_name)) between 2 and 80),
  constraint profiles_username_format check (
    char_length(username_key) between 3 and 30
    and username_key ~ '^[a-z0-9]+((\. |\.| )[a-z0-9]+)*$'),
  constraint profiles_wa_format check (wa_number ~ '^62[0-9]{8,13}$'),
  constraint profiles_username_key_uq unique (username_key)
);

create table public.app_settings (
  id smallint primary key default 1,
  tolerance_minutes smallint not null default 0,
  open_before_minutes smallint not null default 15,
  reminder_minutes smallint not null default 5,
  reminder_move_minutes smallint not null default 15,
  staff_alert_minutes smallint not null default 10,
  correction_days smallint not null default 3,
  updated_at timestamptz not null default now(),
  constraint app_settings_single check (id = 1),
  constraint app_settings_tolerance check (tolerance_minutes between 0 and 60),
  constraint app_settings_open check (open_before_minutes between 0 and 60),
  constraint app_settings_reminder check (reminder_minutes between 1 and 60),
  constraint app_settings_move check (reminder_move_minutes between 1 and 60),
  constraint app_settings_alert check (staff_alert_minutes between 1 and 60),
  constraint app_settings_correction check (correction_days between 1 and 30)
);

create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  latitude numeric(9,6),
  longitude numeric(9,6),
  radius_m integer not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint buildings_name_len check (char_length(btrim(name)) between 2 and 60),
  constraint buildings_name_uq unique (name),
  constraint buildings_lat check (latitude between -90 and 90),
  constraint buildings_lng check (longitude between -180 and 180),
  constraint buildings_point check ((latitude is null) = (longitude is null)),
  constraint buildings_radius check (radius_m between 20 and 1000)
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete restrict,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rooms_name_len check (char_length(btrim(name)) between 1 and 60),
  constraint rooms_building_name_uq unique (building_id, name)
);

-- Dipisah dari rooms karena RLS tidak dapat menyembunyikan satu kolom.
create table public.room_qr_codes (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  code text not null default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  constraint room_qr_codes_code_uq unique (code)
);

create table public.lesson_slots (
  id uuid primary key default gen_random_uuid(),
  program public.program_type not null,
  name text not null,
  start_time time not null,
  end_time time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lesson_slots_name_len check (char_length(btrim(name)) between 1 and 30),
  constraint lesson_slots_time check (end_time > start_time),
  constraint lesson_slots_name_uq unique (program, name)
);

create table public.periods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null,
  status public.period_status not null default 'draf',
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint periods_name_len check (char_length(btrim(name)) between 2 and 60),
  constraint periods_range check (end_date >= start_date and end_date - start_date <= 92),
  constraint periods_no_overlap exclude using gist
    (daterange(start_date, end_date, '[]') with &&)
);

create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.periods(id) on delete cascade,
  slot_id uuid not null references public.lesson_slots(id) on delete restrict,
  room_id uuid not null references public.rooms(id) on delete restrict,
  tutor_id uuid not null references public.profiles(id) on delete restrict,
  subject text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schedules_subject_len check (char_length(btrim(subject)) between 2 and 60)
);

create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.schedules(id) on delete restrict,
  period_id uuid not null references public.periods(id) on delete restrict,
  slot_id uuid not null references public.lesson_slots(id) on delete restrict,
  room_id uuid not null references public.rooms(id) on delete restrict,
  original_tutor_id uuid not null references public.profiles(id) on delete restrict,
  assigned_tutor_id uuid not null references public.profiles(id) on delete restrict,
  subject text not null,
  session_date date not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  tolerance_minutes smallint not null,
  is_cancelled boolean not null default false,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint class_sessions_time check (ends_at > starts_at),
  constraint class_sessions_day check (extract(isodow from session_date) between 1 and 4),
  constraint class_sessions_cancel check (not is_cancelled or char_length(btrim(coalesce(cancel_reason, ''))) >= 3),
  constraint class_sessions_schedule_date_uq unique (schedule_id, session_date),
  constraint class_sessions_room_no_overlap exclude using gist
    (room_id with =, tstzrange(starts_at, ends_at) with &&)
    where (not is_cancelled) deferrable initially immediate,
  constraint class_sessions_tutor_no_overlap exclude using gist
    (assigned_tutor_id with =, tstzrange(starts_at, ends_at) with &&)
    where (not is_cancelled) deferrable initially immediate
);

-- Tidak ada baris = "Belum Absen". Baris dibuat saat absen, sakit, izin, atau sesi selesai.
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  tutor_id uuid not null references public.profiles(id) on delete restrict,
  status public.attendance_status not null,
  checked_in_at timestamptz,
  late_minutes integer not null default 0,
  gps public.gps_result,
  distance_m integer,
  scan_ref uuid,
  selfie_due_at timestamptz,
  selfie_path text,
  review_status public.review_status not null default 'tidak_perlu',
  review_reasons text[] not null default '{}',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attendance_session_tutor_uq unique (session_id, tutor_id),
  constraint attendance_scan_ref_uq unique (scan_ref),
  constraint attendance_status_stored check (status <> 'belum_absen'),
  constraint attendance_late check (
    (status = 'terlambat' and late_minutes > 0) or (status <> 'terlambat' and late_minutes = 0)),
  constraint attendance_arrival check (
    status not in ('tepat_waktu', 'terlambat') or checked_in_at is not null)
);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.profiles(id) on delete restrict,
  type public.request_type not null,
  status public.request_status not null default 'menunggu',
  session_id uuid references public.class_sessions(id) on delete cascade,
  arrival_at timestamptz,
  date_from date not null,
  date_to date not null,
  reason text,
  photo_path text,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint requests_range check (date_to >= date_from and date_to - date_from <= 31),
  constraint requests_reason_len check (reason is null or char_length(reason) <= 500),
  constraint requests_reason_required check (type = 'sakit' or char_length(btrim(coalesce(reason, ''))) >= 5),
  constraint requests_correction check (
    (type = 'koreksi') = (session_id is not null and arrival_at is not null)),
  constraint requests_status_type check ((type = 'sakit') = (status = 'tercatat'))
);

create table public.whatsapp_logs (
  id uuid primary key default gen_random_uuid(),
  type public.message_type not null,
  recipient_id uuid not null references public.profiles(id) on delete restrict,
  session_id uuid references public.class_sessions(id) on delete set null,
  dedupe_key text not null,
  body text not null,
  status public.message_status not null default 'antre',
  attempts smallint not null default 0,
  next_attempt_at timestamptz not null default now(),
  expires_at timestamptz not null,
  claimed_at timestamptz,
  sent_at timestamptz,
  provider_id text,
  last_error text,
  created_at timestamptz not null default now(),
  constraint whatsapp_logs_dedupe_uq unique (dedupe_key),
  constraint whatsapp_logs_attempts check (attempts between 0 and 3)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text not null,
  old_value jsonb,
  new_value jsonb,
  reason text,
  created_at timestamptz not null default now()
);

-- Indeks
create index rooms_building_idx on public.rooms (building_id);
create index schedules_period_idx on public.schedules (period_id);
create index schedules_tutor_idx on public.schedules (tutor_id);
create index schedules_room_idx on public.schedules (room_id);
create index schedules_slot_idx on public.schedules (slot_id);
create index class_sessions_date_idx on public.class_sessions (session_date, starts_at, id);
create index class_sessions_assigned_idx on public.class_sessions (assigned_tutor_id, session_date);
create index class_sessions_original_idx on public.class_sessions (original_tutor_id, session_date);
create index class_sessions_period_idx on public.class_sessions (period_id);
create index class_sessions_room_idx on public.class_sessions (room_id, starts_at);
create index class_sessions_slot_idx on public.class_sessions (slot_id);
create index class_sessions_ends_idx on public.class_sessions (ends_at) where not is_cancelled;
create index attendance_tutor_idx on public.attendance (tutor_id);
create index attendance_review_idx on public.attendance (created_at, id) where review_status = 'perlu_dicek';
create index attendance_selfie_idx on public.attendance (selfie_due_at)
  where selfie_due_at is not null and selfie_path is null;
create index requests_tutor_idx on public.requests (tutor_id, created_at desc, id);
create index requests_status_idx on public.requests (type, status, created_at, id);
create index requests_session_idx on public.requests (session_id);
create unique index requests_pending_correction_uq on public.requests (session_id, tutor_id)
  where type = 'koreksi' and status = 'menunggu';
create index whatsapp_logs_queue_idx on public.whatsapp_logs (next_attempt_at)
  where status in ('antre', 'diproses');
create index whatsapp_logs_created_idx on public.whatsapp_logs (created_at desc, id);
create index whatsapp_logs_recipient_idx on public.whatsapp_logs (recipient_id);
create index whatsapp_logs_session_idx on public.whatsapp_logs (session_id);
create index audit_logs_created_idx on public.audit_logs (created_at desc, id);
