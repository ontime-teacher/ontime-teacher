-- Menerapkan sakit/izin ke sesi. Dipakai saat pengajuan, keputusan, dan pembuatan sesi.
create function private.apply_absence(p_request_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r public.requests;
  v_status public.attendance_status;
  v_count integer;
begin
  select * into strict r from public.requests where id = p_request_id;
  if r.type = 'koreksi' or r.status not in ('tercatat', 'disetujui') then
    return 0;
  end if;
  v_status := r.type::text::public.attendance_status;
  insert into public.attendance as a (session_id, tutor_id, status)
  select s.id, r.tutor_id, v_status
    from public.class_sessions s
    where r.tutor_id in (s.assigned_tutor_id, s.original_tutor_id)
      and s.session_date between r.date_from and r.date_to
      and not s.is_cancelled
      and (r.type = 'izin' or s.ends_at > now())
  on conflict (session_id, tutor_id) do update set status = excluded.status
    where a.status = 'tidak_hadir' and a.checked_in_at is null and v_status = 'izin';
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Daftar masalah jadwal: data tidak siap dipakai atau waktu bertumpuk
create function private.schedule_problems(p_period_id uuid)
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
     where c.period_id = p_period_id)
  select 'SLOT_INACTIVE', id, null::uuid from j where not slot_ok
  union all select 'ROOM_INACTIVE', id, null from j where not room_ok
  union all select 'BUILDING_NO_LOCATION', id, null from j where not point_ok
  union all select 'TUTOR_INACTIVE', id, null from j where not tutor_ok
  union all select case when a.tutor_id = b.tutor_id then 'TUTOR_CONFLICT' else 'ROOM_CONFLICT' end,
                   a.id, b.id
    from j a join j b on a.id < b.id
     and (a.tutor_id = b.tutor_id or a.room_id = b.room_id)
     and a.start_time < b.end_time and b.start_time < a.end_time
$$;

create function private.assert_schedule_ok(p_period_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_detail jsonb;
begin
  select jsonb_agg(to_jsonb(x)) into v_detail from private.schedule_problems(p_period_id) x;
  if v_detail is not null then
    raise exception 'SCHEDULE_INVALID' using errcode = 'P0001', detail = v_detail::text;
  end if;
end $$;

-- Menyamakan sesi dengan jadwal. Sesi yang sudah mulai, batal, atau sudah diabsen tidak disentuh.
create function private.sync_sessions(p_period_id uuid) returns integer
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

  update public.class_sessions s set
      slot_id = c.slot_id, room_id = c.room_id, subject = c.subject,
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
      and (s.slot_id, s.room_id, s.subject, s.original_tutor_id, s.starts_at, s.ends_at)
        is distinct from (c.slot_id, c.room_id, c.subject, c.tutor_id,
          private.to_ts(s.session_date, l.start_time), private.to_ts(s.session_date, l.end_time));

  insert into public.class_sessions (schedule_id, period_id, slot_id, room_id, original_tutor_id,
      assigned_tutor_id, subject, session_date, starts_at, ends_at, tolerance_minutes)
  select c.id, c.period_id, c.slot_id, c.room_id, c.tutor_id, c.tutor_id, c.subject, d::date,
         private.to_ts(d::date, l.start_time), private.to_ts(d::date, l.end_time), v_tolerance
    from public.schedules c
    join public.lesson_slots l on l.id = c.slot_id
    cross join generate_series(v_period.start_date::timestamp, v_period.end_date::timestamp,
                               interval '1 day') d
    where c.period_id = p_period_id
      and extract(isodow from d) between 1 and 4
      and private.to_ts(d::date, l.start_time) > now()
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

-- Jam pelajaran berubah: sesi mendatang pada periode aktif ikut berubah
create function private.slot_time_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  for v_id in select distinct p.id from public.periods p
      join public.schedules c on c.period_id = p.id
      where p.status = 'aktif' and c.slot_id = new.id
  loop
    perform private.assert_schedule_ok(v_id);
    perform private.sync_sessions(v_id);
  end loop;
  return null;
end $$;

create function public.copy_period(p_source_id uuid, p_name text, p_start date, p_end date)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_staff();
  if not exists (select 1 from public.periods where id = p_source_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.periods (name, start_date, end_date)
    values (btrim(p_name), p_start, p_end) returning id into v_id;
  insert into public.schedules (period_id, slot_id, room_id, tutor_id, subject)
    select v_id, slot_id, room_id, tutor_id, subject
      from public.schedules where period_id = p_source_id;
  return v_id;
end $$;

-- p_rows: [{"id": uuid|null, "slot_id", "room_id", "tutor_id", "subject"}]
create function public.save_schedules(p_period_id uuid, p_rows jsonb, p_delete_ids uuid[] default '{}')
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
      as x(id uuid, slot_id uuid, room_id uuid, tutor_id uuid, subject text)
  loop
    if v_row.id is null then
      insert into public.schedules (period_id, slot_id, room_id, tutor_id, subject)
        values (p_period_id, v_row.slot_id, v_row.room_id, v_row.tutor_id, btrim(v_row.subject));
    else
      update public.schedules set slot_id = v_row.slot_id, room_id = v_row.room_id,
             tutor_id = v_row.tutor_id, subject = btrim(v_row.subject)
        where id = v_row.id and period_id = p_period_id;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
    end if;
    v_count := v_count + 1;
  end loop;
  perform private.assert_schedule_ok(p_period_id);
  if v_status = 'aktif' then perform private.sync_sessions(p_period_id); end if;
  return v_count;
end $$;

create function public.activate_period(p_period_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_period public.periods;
begin
  perform private.require_staff();
  select * into v_period from public.periods where id = p_period_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_period.status <> 'draf' then raise exception 'PERIOD_NOT_DRAFT' using errcode = 'P0001'; end if;
  if v_period.end_date < private.today_wita() then
    raise exception 'PERIOD_ENDED' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.schedules where period_id = p_period_id) then
    raise exception 'PERIOD_EMPTY' using errcode = 'P0001';
  end if;
  perform private.assert_schedule_ok(p_period_id);
  update public.periods set status = 'aktif' where id = p_period_id;
  return private.sync_sessions(p_period_id);
end $$;

-- Mengembalikan ke tutor asal dilakukan dengan mengirim ID tutor asal
create function public.set_substitute(p_session_id uuid, p_tutor_id uuid, p_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare s public.class_sessions;
begin
  perform private.require_staff();
  select * into s from public.class_sessions where id = p_session_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if s.is_cancelled or s.ends_at <= now() then
    raise exception 'SESSION_CLOSED' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.attendance
             where session_id = s.id and tutor_id = s.assigned_tutor_id and checked_in_at is not null) then
    raise exception 'ALREADY_CHECKED_IN' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles
                 where id = p_tutor_id and role = 'tutor' and is_active) then
    raise exception 'TUTOR_INACTIVE' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.attendance
             where session_id = s.id and tutor_id = p_tutor_id and status in ('sakit', 'izin'))
     or exists (select 1 from public.requests
             where tutor_id = p_tutor_id and type in ('sakit', 'izin')
               and status in ('tercatat', 'disetujui')
               and s.session_date between date_from and date_to) then
    raise exception 'TUTOR_ABSENT' using errcode = 'P0001';
  end if;
  perform private.set_reason(p_reason);
  begin
    update public.class_sessions set assigned_tutor_id = p_tutor_id where id = s.id;
  exception when exclusion_violation then
    raise exception 'TUTOR_CONFLICT' using errcode = 'P0001';
  end;
end $$;

-- Isi salah satu: daftar sesi atau satu tanggal
create function public.cancel_sessions(p_reason text, p_session_ids uuid[] default null, p_date date default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  perform private.require_staff();
  if (p_session_ids is null) = (p_date is null) or char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  perform private.set_reason(p_reason);
  update public.class_sessions set is_cancelled = true, cancel_reason = btrim(p_reason)
    where not is_cancelled and (id = any (p_session_ids) or session_date = p_date);
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  return v_count;
end $$;

create function public.restore_session(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  begin
    update public.class_sessions set is_cancelled = false, cancel_reason = null
      where id = p_session_id and is_cancelled and starts_at > now();
  exception when exclusion_violation then
    raise exception 'SESSION_CONFLICT' using errcode = 'P0001';
  end;
  if not exists (select 1 from public.class_sessions
                 where id = p_session_id and not is_cancelled) then
    raise exception 'SESSION_CLOSED' using errcode = 'P0001';
  end if;
end $$;

create function public.regenerate_room_qr(p_room_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := private.require_staff();
begin
  update public.room_qr_codes
    set code = replace(gen_random_uuid()::text, '-', ''), created_at = now()
    where room_id = p_room_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id)
    values (v_actor, 'regenerate_qr', 'rooms', p_room_id::text);
end $$;
