-- Program (PIM, DC, HC), kode kelas, periode yang boleh berjalan bersamaan, dan aturan Senin pertama.

-- ===== Program =====
create table public.programs (
  id text primary key,
  name text not null,
  is_active boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint programs_pim_active check (id <> 'pim' or is_active) -- program reguler, selalu ada
);
insert into public.programs (id, name, is_active) values
  ('pim', 'Paket Intensive Makassar', true), ('dc', 'Desember Ceria', false), ('hc', 'Holiday Ceria', false);

alter table public.programs enable row level security;
revoke all on public.programs from public, anon, authenticated, service_role;
grant select, update (is_active) on public.programs to authenticated;
create policy programs_select on public.programs for select to authenticated using ((select private.is_staff()));
create policy programs_update on public.programs for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create trigger programs_updated before update on public.programs for each row execute function private.set_updated_at();
create trigger programs_audit after update on public.programs for each row execute function private.audit_row();

-- Kosong = periode yang dibuat sebelum ada program. Aturan Senin pertama tidak berlaku untuknya.
alter table public.periods add column program text references public.programs(id) on delete restrict;
alter table public.periods drop constraint periods_no_overlap;
create index periods_program_idx on public.periods (program);
grant insert (program), update (program) on public.periods to authenticated;

create function private.guard_program() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.programs where id = new.program and is_active) then
    raise exception 'PROGRAM_INACTIVE' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger periods_program_insert before insert on public.periods
  for each row when (new.program is not null) execute function private.guard_program();
create trigger periods_program_update before update of program on public.periods
  for each row when (new.program is not null and new.program is distinct from old.program) execute function private.guard_program();

-- ===== Kode kelas =====
alter table public.schedules add column class_code text,
  add constraint schedules_class_code_len check (char_length(class_code) between 1 and 20);
alter table public.class_sessions add column class_code text;

-- "pim - a1" menjadi "PIM-A1"
create function private.clean_class_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(regexp_replace(btrim(p_code), '\s*-\s*', '-', 'g'), '\s+', ' ', 'g')), '')
$$;

-- ===== Hari belajar =====
-- Senin pertama dipakai assessment dan welcoming. PIM: main class libur. DC dan HC: mulai setelah 09.30. ISM tetap.
-- Hanya berlaku bila hari belajar pertama periode memang Senin (mulai Senin, atau Jumat sampai Minggu sebelumnya).
create function private.class_runs(p_program text, p_start date, p_slot public.program_type, p_slot_start time, p_date date)
returns boolean language sql immutable set search_path = '' as $$
  select extract(isodow from p_date) between 1 and 4
    and not (extract(isodow from p_date) = 1 and p_date - p_start between 0 and 3
      and p_slot = 'intensive'
      and coalesce(p_program = 'pim' or (p_program in ('dc', 'hc') and p_slot_start < time '09:30'), false))
$$;

-- Sesi yang seharusnya ada mulai sekarang, termasuk pengganti yang sudah diatur. Sesi yang dibatalkan tidak ikut.
create function private.planned_sessions(p_period_id uuid)
returns table (schedule_id uuid, slot_id uuid, room_id uuid, tutor_id uuid, subject text, class_code text,
  session_date date, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.slot_id, c.room_id,
         case when s.assigned_tutor_id <> s.original_tutor_id then s.assigned_tutor_id else c.tutor_id end,
         c.subject, c.class_code, d::date, private.to_ts(d::date, l.start_time), private.to_ts(d::date, l.end_time)
    from public.periods p
    join public.schedules c on c.period_id = p.id
    join public.lesson_slots l on l.id = c.slot_id
    cross join generate_series(greatest(p.start_date, private.today_wita())::timestamp, p.end_date::timestamp, interval '1 day') d
    left join public.class_sessions s on s.schedule_id = c.id and s.session_date = d::date
    where p.id = p_period_id
      and private.class_runs(p.program, p.start_date, l.program, l.start_time, d::date)
      and private.to_ts(d::date, l.start_time) > now()
      and not coalesce(s.is_cancelled, false)
$$;

-- ===== Masalah jadwal =====
-- *_BUSY: tutor atau ruangan sudah dipakai sesi periode lain yang aktif pada tanggal dan jam yang sama
create or replace function private.schedule_problems(p_period_id uuid)
returns table (code text, schedule_id uuid, other_id uuid)
language sql stable security definer set search_path = '' as $$
  with j as (
    select c.*, l.start_time, l.end_time, l.is_active as slot_ok,
           r.is_active and b.is_active as room_ok, b.latitude is not null as point_ok,
           p.is_active and p.role = 'tutor' as tutor_ok
      from public.schedules c
      join public.lesson_slots l on l.id = c.slot_id
      join public.rooms r on r.id = c.room_id
      join public.buildings b on b.id = r.building_id
      join public.profiles p on p.id = c.tutor_id
     where c.period_id = p_period_id),
  sibuk as (
    select distinct on (r.schedule_id, x.code) x.code, r.schedule_id, s.id as other_id
      from private.planned_sessions(p_period_id) r
      join public.class_sessions s on s.session_date = r.session_date and s.period_id <> p_period_id
       and not s.is_cancelled and s.starts_at < r.ends_at and r.starts_at < s.ends_at
      cross join lateral (values ('TUTOR_BUSY', s.assigned_tutor_id = r.tutor_id), ('ROOM_BUSY', s.room_id = r.room_id)) as x(code, kena)
     where x.kena
     order by r.schedule_id, x.code, s.starts_at)
  select 'SLOT_INACTIVE', id, null::uuid from j where not slot_ok
  union all select 'ROOM_INACTIVE', id, null from j where not room_ok
  union all select 'BUILDING_NO_LOCATION', id, null from j where not point_ok
  union all select 'TUTOR_INACTIVE', id, null from j where not tutor_ok
  union all select case when a.tutor_id = b.tutor_id then 'TUTOR_CONFLICT' when a.room_id = b.room_id then 'ROOM_CONFLICT'
                        else 'CLASS_CONFLICT' end, a.id, b.id
    from j a join j b on a.id < b.id
     and (a.tutor_id = b.tutor_id or a.room_id = b.room_id or a.class_code = b.class_code)
     and a.start_time < b.end_time and b.start_time < a.end_time
  union all select * from sibuk
$$;

-- p_busy = false: bentrok dengan periode lain belum menghalangi, karena Draf hasil salinan perlu dirapikan bertahap
drop function private.assert_schedule_ok(uuid);
create function private.assert_schedule_ok(p_period_id uuid, p_busy boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare v_detail jsonb;
begin
  select jsonb_agg(to_jsonb(x)) into v_detail from private.schedule_problems(p_period_id) x
    where p_busy or x.code not in ('TUTOR_BUSY', 'ROOM_BUSY');
  if v_detail is not null then
    raise exception 'SCHEDULE_INVALID' using errcode = 'P0001', detail = v_detail::text;
  end if;
end $$;

-- Untuk menandai bentrok di layar sebelum disimpan
create function public.list_busy_sessions(p_period_id uuid)
returns table (tutor_id uuid, room_id uuid, start_time time, end_time time, period_name text, class_code text, dates date[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return query
  select s.assigned_tutor_id, s.room_id, (s.starts_at at time zone 'Asia/Makassar')::time, (s.ends_at at time zone 'Asia/Makassar')::time,
         o.name, s.class_code, array_agg(s.session_date order by s.session_date)
    from public.periods p
    join public.class_sessions s on s.session_date between p.start_date and p.end_date and s.period_id <> p.id
    join public.periods o on o.id = s.period_id
    where p.id = p_period_id and not s.is_cancelled and s.starts_at > now()
    group by 1, 2, 3, 4, 5, 6
    order by 5, 6, 3;
end $$;

-- ===== Fungsi lama yang ikut berubah =====
-- Ditambah kode kelas dan aturan Senin pertama; sisanya sama seperti sebelumnya
create or replace function private.sync_sessions(p_period_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_period public.periods;
  v_tolerance smallint;
  v_count integer;
  v_req uuid;
begin
  select * into strict v_period from public.periods where id = p_period_id;
  select tolerance_minutes into strict v_tolerance from public.app_settings where id = 1;
  set constraints public.class_sessions_room_no_overlap,
                  public.class_sessions_tutor_no_overlap deferred;

  -- Tutor di jadwal berubah: hapus tanda sakit/izin tutor lama pada sesi mendatang
  delete from public.attendance a
    using public.class_sessions s, public.schedules c
    where a.session_id = s.id and c.id = s.schedule_id and s.period_id = p_period_id
      and s.starts_at > now() and a.checked_in_at is null
      and a.tutor_id = s.original_tutor_id and c.tutor_id <> s.original_tutor_id;

  -- Baris pindah jam: sesi Senin pertama bisa menjadi tidak berlaku
  delete from public.class_sessions s
    using public.schedules c, public.lesson_slots l
    where c.id = s.schedule_id and l.id = c.slot_id and s.period_id = p_period_id
      and s.starts_at > now() and not s.is_cancelled
      and not private.class_runs(v_period.program, v_period.start_date, l.program, l.start_time, s.session_date)
      and not exists (select 1 from public.attendance a
                      where a.session_id = s.id and a.checked_in_at is not null);

  update public.class_sessions s set
      slot_id = c.slot_id, room_id = c.room_id, subject = c.subject, class_code = c.class_code,
      starts_at = private.to_ts(s.session_date, l.start_time),
      ends_at = private.to_ts(s.session_date, l.end_time),
      assigned_tutor_id = case when s.assigned_tutor_id = s.original_tutor_id
                               then c.tutor_id else s.assigned_tutor_id end,
      original_tutor_id = c.tutor_id
    from public.schedules c join public.lesson_slots l on l.id = c.slot_id
    where c.id = s.schedule_id and s.period_id = p_period_id
      and s.starts_at > now() and not s.is_cancelled
      and private.to_ts(s.session_date, l.start_time) > now()
      and not exists (select 1 from public.attendance a
                      where a.session_id = s.id and a.checked_in_at is not null)
      and (s.slot_id, s.room_id, s.subject, s.class_code, s.original_tutor_id, s.starts_at, s.ends_at)
        is distinct from (c.slot_id, c.room_id, c.subject, c.class_code, c.tutor_id,
          private.to_ts(s.session_date, l.start_time), private.to_ts(s.session_date, l.end_time));

  insert into public.class_sessions (schedule_id, period_id, slot_id, room_id, original_tutor_id,
      assigned_tutor_id, subject, class_code, session_date, starts_at, ends_at, tolerance_minutes)
  select r.schedule_id, p_period_id, r.slot_id, r.room_id, r.tutor_id, r.tutor_id, r.subject, r.class_code,
         r.session_date, r.starts_at, r.ends_at, v_tolerance
    from private.planned_sessions(p_period_id) r
  on conflict (schedule_id, session_date) do nothing;
  get diagnostics v_count = row_count;

  begin
    set constraints public.class_sessions_room_no_overlap,
                    public.class_sessions_tutor_no_overlap immediate;
  exception when exclusion_violation then
    raise exception 'SESSION_CONFLICT' using errcode = 'P0001';
  end;

  for v_req in select id from public.requests
      where type in ('sakit', 'izin') and status in ('tercatat', 'disetujui')
        and date_to >= private.today_wita()
        and date_from <= v_period.end_date and date_to >= v_period.start_date
  loop
    perform private.apply_absence(v_req);
  end loop;
  return v_count;
end $$;

drop function public.copy_period(uuid, text, date, date);
create function public.copy_period(p_source_id uuid, p_name text, p_start date, p_end date, p_program text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_staff();
  insert into public.periods (name, start_date, end_date, program)
    select btrim(p_name), p_start, p_end, coalesce(p_program, program)
      from public.periods where id = p_source_id
    returning id into v_id;
  if v_id is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  insert into public.schedules (period_id, slot_id, room_id, tutor_id, subject, class_code)
    select v_id, slot_id, room_id, tutor_id, subject, class_code
      from public.schedules where period_id = p_source_id;
  return v_id;
end $$;

-- p_rows: [{"id": uuid|null, "slot_id", "room_id", "tutor_id", "subject", "class_code"}]
create or replace function public.save_schedules(p_period_id uuid, p_rows jsonb, p_delete_ids uuid[] default '{}')
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_status public.period_status;
  v_row record;
  v_count integer := 0;
begin
  perform private.require_staff();
  select status into v_status from public.periods where id = p_period_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_status = 'selesai' then raise exception 'PERIOD_CLOSED' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  if cardinality(p_delete_ids) > 0 then
    if v_status <> 'draf' then raise exception 'PERIOD_NOT_DRAFT' using errcode = 'P0001'; end if;
    delete from public.schedules where period_id = p_period_id and id = any (p_delete_ids);
  end if;
  for v_row in select * from jsonb_to_recordset(p_rows)
      as x(id uuid, slot_id uuid, room_id uuid, tutor_id uuid, subject text, class_code text)
  loop
    if v_row.id is null then
      insert into public.schedules (period_id, slot_id, room_id, tutor_id, subject, class_code)
        values (p_period_id, v_row.slot_id, v_row.room_id, v_row.tutor_id, btrim(v_row.subject), private.clean_class_code(v_row.class_code));
    else
      update public.schedules set slot_id = v_row.slot_id, room_id = v_row.room_id,
             tutor_id = v_row.tutor_id, subject = btrim(v_row.subject),
             class_code = coalesce(private.clean_class_code(v_row.class_code), class_code)
        where id = v_row.id and period_id = p_period_id;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    end if;
    v_count := v_count + 1;
  end loop;
  perform private.assert_schedule_ok(p_period_id, v_status = 'aktif');
  if v_status = 'aktif' then perform private.sync_sessions(p_period_id); end if;
  return v_count;
end $$;

-- Kolom baru di paling akhir
create or replace view public.session_details with (security_invoker = true) as
select s.id as session_id, s.period_id, s.session_date, s.starts_at, s.ends_at, s.subject,
  l.program, l.name as slot_name, s.room_id, r.name as room_name, r.building_id, b.name as building_name,
  s.original_tutor_id, o.full_name as original_tutor_name,
  s.assigned_tutor_id, t.full_name as assigned_tutor_name,
  s.original_tutor_id <> s.assigned_tutor_id as is_substituted, oa.status as original_status,
  s.is_cancelled, s.cancel_reason,
  a.id as attendance_id, coalesce(a.status, 'belum_absen'::public.attendance_status) as status,
  a.checked_in_at, coalesce(a.late_minutes, 0) as late_minutes, a.gps, a.distance_m, a.selfie_path,
  a.review_status, a.review_reasons, a.review_note, a.reviewed_at,
  (not s.is_cancelled and coalesce(a.status in ('sakit', 'izin'), false)) as needs_substitute,
  s.class_code
from public.class_sessions s
join public.lesson_slots l on l.id = s.slot_id
join public.rooms r on r.id = s.room_id
join public.buildings b on b.id = r.building_id
join public.profiles o on o.id = s.original_tutor_id
join public.profiles t on t.id = s.assigned_tutor_id
left join public.attendance a on a.session_id = s.id and a.tutor_id = s.assigned_tutor_id
left join public.attendance oa on oa.session_id = s.id and oa.tutor_id = s.original_tutor_id
  and s.original_tutor_id <> s.assigned_tutor_id;

drop function public.list_my_sessions(date, date);
create function public.list_my_sessions(p_from date, p_to date)
returns table (
  session_id uuid, attendance_id uuid, session_date date, starts_at timestamptz, ends_at timestamptz,
  opens_at timestamptz, program public.program_type, slot_name text, subject text,
  room_name text, building_name text, is_cancelled boolean, is_replaced boolean, is_substitute boolean,
  status public.attendance_status, checked_in_at timestamptz, late_minutes integer,
  gps public.gps_result, distance_m integer, review_status public.review_status, review_note text, class_code text)
language plpgsql stable security definer set search_path = '' as $$
declare v_tutor uuid := private.require_tutor();
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  return query
  select s.id, a.id, s.session_date, s.starts_at, s.ends_at,
         s.starts_at - make_interval(mins => g.open_before_minutes),
         l.program, l.name, s.subject, r.name, b.name, s.is_cancelled,
         s.assigned_tutor_id <> v_tutor, s.original_tutor_id <> v_tutor,
         coalesce(a.status, 'belum_absen'), a.checked_in_at, coalesce(a.late_minutes, 0),
         a.gps, a.distance_m, a.review_status, a.review_note, s.class_code
    from public.class_sessions s
    join public.lesson_slots l on l.id = s.slot_id
    join public.rooms r on r.id = s.room_id
    join public.buildings b on b.id = r.building_id
    cross join public.app_settings g
    left join public.attendance a on a.session_id = s.id and a.tutor_id = v_tutor
    where v_tutor in (s.assigned_tutor_id, s.original_tutor_id)
      and s.session_date between p_from and p_to
    order by s.starts_at, s.id;
end $$;

revoke execute on function private.guard_program(), private.clean_class_code(text),
  private.class_runs(text, date, public.program_type, time, date), private.planned_sessions(uuid),
  private.assert_schedule_ok(uuid, boolean), public.list_busy_sessions(uuid),
  public.copy_period(uuid, text, date, date, text), public.list_my_sessions(date, date)
  from public, anon, authenticated, service_role;
grant execute on function public.list_busy_sessions(uuid), public.copy_period(uuid, text, date, date, text),
  public.list_my_sessions(date, date) to authenticated;

-- ===== Jam sesuai jadwal KILC =====
-- Hanya bila masih bernilai bawaan. Sesi mendatang di periode aktif ikut bergeser lewat trigger.
update public.lesson_slots set start_time = '09:45', end_time = '11:15'
  where program = 'intensive' and name = 'II' and (start_time, end_time) = (time '09:30', time '11:00');
update public.lesson_slots set start_time = '14:45'
  where program = 'intensive' and name = 'V' and (start_time, end_time) = (time '14:30', time '16:15');
