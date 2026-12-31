create function private.attendance_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'attendance_id', a.id, 'session_id', s.id, 'status', a.status,
    'checked_in_at', a.checked_in_at, 'late_minutes', a.late_minutes,
    'gps', a.gps, 'distance_m', a.distance_m, 'review_status', a.review_status,
    'selfie_required', a.selfie_due_at is not null and a.selfie_path is null and a.selfie_due_at > now(),
    'selfie_due_at', a.selfie_due_at, 'room_name', r.name, 'building_name', b.name,
    'subject', s.subject, 'starts_at', s.starts_at)
  from public.attendance a
  join public.class_sessions s on s.id = a.session_id
  join public.rooms r on r.id = s.room_id
  join public.buildings b on b.id = r.building_id
  where a.id = p_id
$$;

-- p_scan_ref dibuat browser sekali per pemindaian, sehingga Coba Lagi tidak membuat absen kedua
create function public.check_in(p_scan_ref uuid, p_code text, p_lat numeric default null, p_lng numeric default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tutor uuid := private.require_tutor();
  v_set public.app_settings;
  v_room public.rooms;
  v_building public.buildings;
  s public.class_sessions;
  v_id uuid;
  v_late integer;
  v_gps public.gps_result := 'tidak_terbaca';
  v_distance integer;
  v_reasons text[] := '{}';
  v_selfie boolean;
  v_other record;
begin
  if p_scan_ref is null or p_code is null or (p_lat is null) <> (p_lng is null)
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_tutor::text, 1));

  select id into v_id from public.attendance where scan_ref = p_scan_ref and tutor_id = v_tutor;
  if found then
    return private.attendance_json(v_id) || '{"already": true}';
  end if;

  select r.* into v_room from public.room_qr_codes q join public.rooms r on r.id = q.room_id
    where q.code = p_code and r.is_active;
  if not found then raise exception 'QR_INVALID' using errcode = 'P0001'; end if;
  select * into strict v_building from public.buildings where id = v_room.building_id;
  select * into strict v_set from public.app_settings where id = 1;

  -- BR-011: sesi paling awal yang terbuka, ruangannya cocok, dan belum diabsen
  select c.* into s from public.class_sessions c
    where c.assigned_tutor_id = v_tutor and c.room_id = v_room.id and not c.is_cancelled
      and now() >= c.starts_at - make_interval(mins => v_set.open_before_minutes)
      and now() < c.ends_at
      and not exists (select 1 from public.attendance a
                      where a.session_id = c.id and a.tutor_id = v_tutor)
    order by c.starts_at limit 1
    for update;

  if not found then
    -- Sudah diabsen di ruangan ini: catatan pertama dikembalikan apa adanya
    select a.id into v_id from public.attendance a join public.class_sessions c on c.id = a.session_id
      where a.tutor_id = v_tutor and a.checked_in_at is not null and c.room_id = v_room.id
        and now() < c.ends_at
        and now() >= c.starts_at - make_interval(mins => v_set.open_before_minutes)
      order by c.starts_at desc limit 1;
    if found then return private.attendance_json(v_id) || '{"already": true}'; end if;

    select c.starts_at, r.name as room_name, b.name as building_name, a.status into v_other
      from public.class_sessions c
      join public.rooms r on r.id = c.room_id join public.buildings b on b.id = r.building_id
      left join public.attendance a on a.session_id = c.id and a.tutor_id = v_tutor
      where c.assigned_tutor_id = v_tutor and not c.is_cancelled and now() < c.ends_at
        and c.session_date = private.today_wita() and a.checked_in_at is null
      order by c.starts_at limit 1;
    if not found then
      raise exception 'NO_SESSION' using errcode = 'P0001';
    elsif v_other.status is not null then
      raise exception 'MARKED_ABSENT' using errcode = 'P0001';
    elsif now() < v_other.starts_at - make_interval(mins => v_set.open_before_minutes) then
      raise exception 'TOO_EARLY' using errcode = 'P0001', detail = json_build_object(
        'opens_at', v_other.starts_at - make_interval(mins => v_set.open_before_minutes),
        'room_name', v_other.room_name, 'building_name', v_other.building_name)::text;
    else
      raise exception 'WRONG_ROOM' using errcode = 'P0001', detail = json_build_object(
        'room_name', v_other.room_name, 'building_name', v_other.building_name)::text;
    end if;
  end if;

  if p_lat is null or v_building.latitude is null then
    v_reasons := array['gps_tidak_terbaca'];
  else
    v_distance := private.distance_m(p_lat, p_lng, v_building.latitude, v_building.longitude);
    if v_distance <= v_building.radius_m then
      v_gps := 'di_dalam';
    else
      v_gps := 'di_luar';
      v_reasons := array['di_luar_area'];
    end if;
  end if;

  v_selfie := not exists (select 1 from public.attendance a
    join public.class_sessions c on c.id = a.session_id
    where a.tutor_id = v_tutor and c.session_date = s.session_date and a.selfie_path is not null);
  v_late := private.late_minutes(now(), s.starts_at, s.tolerance_minutes);

  insert into public.attendance (session_id, tutor_id, status, checked_in_at, late_minutes, gps,
      distance_m, scan_ref, selfie_due_at, review_status, review_reasons)
  values (s.id, v_tutor,
      (case when v_late > 0 then 'terlambat' else 'tepat_waktu' end)::public.attendance_status,
      now(), v_late, v_gps, v_distance, p_scan_ref,
      case when v_selfie then now() + interval '5 minutes' end,
      (case when cardinality(v_reasons) > 0 then 'perlu_dicek' else 'tidak_perlu' end)::public.review_status,
      v_reasons)
  returning id into v_id;
  return private.attendance_json(v_id) || '{"already": false}';
end $$;

-- Dipanggil setelah file terunggah ke {tutor_id}/selfie/{attendance_id}.jpg
create function public.attach_selfie(p_attendance_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tutor uuid := private.require_tutor();
  v_path text := v_tutor::text || '/selfie/' || p_attendance_id::text || '.jpg';
  a public.attendance;
begin
  select * into a from public.attendance where id = p_attendance_id and tutor_id = v_tutor for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if a.selfie_path = v_path then return; end if;
  if a.selfie_due_at is null or a.selfie_due_at <= now() then
    raise exception 'SELFIE_EXPIRED' using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.objects
                 where bucket_id = 'attendance-photos' and name = v_path) then
    raise exception 'FILE_MISSING' using errcode = 'P0001';
  end if;
  update public.attendance set selfie_path = v_path where id = a.id;
end $$;

create function public.list_my_sessions(p_from date, p_to date)
returns table (
  session_id uuid, attendance_id uuid, session_date date, starts_at timestamptz, ends_at timestamptz,
  opens_at timestamptz, program public.program_type, slot_name text, subject text,
  room_name text, building_name text, is_cancelled boolean, is_replaced boolean, is_substitute boolean,
  status public.attendance_status, checked_in_at timestamptz, late_minutes integer,
  gps public.gps_result, distance_m integer, review_status public.review_status, review_note text)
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
         a.gps, a.distance_m, a.review_status, a.review_note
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

create function public.review_attendance(p_attendance_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_staff();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_approve is null or (not p_approve and char_length(coalesce(v_note, '')) < 3) then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  perform private.set_reason(v_note);
  update public.attendance set
      status = case when p_approve then status else 'tidak_hadir' end,
      late_minutes = case when p_approve then late_minutes else 0 end,
      review_status = (case when p_approve then 'disetujui' else 'ditolak' end)::public.review_status,
      reviewed_by = v_actor, reviewed_at = now(), review_note = v_note
    where id = p_attendance_id and review_status = 'perlu_dicek';
  if not found then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
end $$;

-- Foto diunggah lebih dulu ke {tutor_id}/koreksi/{p_request_id}.jpg
create function public.submit_correction(p_request_id uuid, p_session_id uuid, p_arrival time, p_reason text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tutor uuid := private.require_tutor();
  v_path text := v_tutor::text || '/koreksi/' || p_request_id::text || '.jpg';
  v_set public.app_settings;
  s public.class_sessions;
  v_arrival timestamptz;
begin
  if exists (select 1 from public.requests where id = p_request_id and tutor_id = v_tutor) then
    return p_request_id;
  end if;
  select * into strict v_set from public.app_settings where id = 1;
  select * into s from public.class_sessions
    where id = p_session_id and assigned_tutor_id = v_tutor and not is_cancelled;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if s.starts_at > now() then raise exception 'SESSION_NOT_STARTED' using errcode = 'P0001'; end if;
  if now() > s.ends_at + make_interval(days => v_set.correction_days) then
    raise exception 'CORRECTION_EXPIRED' using errcode = 'P0001';
  end if;
  v_arrival := private.to_ts(s.session_date, p_arrival);
  if v_arrival is null or v_arrival > now() or v_arrival >= s.ends_at
     or v_arrival < s.starts_at - make_interval(mins => v_set.open_before_minutes) then
    raise exception 'ARRIVAL_INVALID' using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.objects
                 where bucket_id = 'attendance-photos' and name = v_path) then
    raise exception 'FILE_MISSING' using errcode = 'P0001';
  end if;
  insert into public.requests (id, tutor_id, type, session_id, arrival_at, date_from, date_to, reason, photo_path)
    values (p_request_id, v_tutor, 'koreksi', s.id, v_arrival, s.session_date, s.session_date,
            btrim(p_reason), v_path);
  return p_request_id;
end $$;

create function public.submit_absence(p_request_id uuid, p_type public.request_type, p_from date, p_to date, p_reason text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tutor uuid := private.require_tutor();
  v_count integer := 0;
  v_name text;
begin
  if p_type = 'koreksi' or p_from is null or p_to is null or p_from < private.today_wita() then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_tutor::text, 1));
  if exists (select 1 from public.requests where id = p_request_id and tutor_id = v_tutor) then
    return jsonb_build_object('request_id', p_request_id, 'affected_sessions', null);
  end if;
  if exists (select 1 from public.requests
             where tutor_id = v_tutor and type = p_type and status <> 'ditolak'
               and date_from <= p_to and date_to >= p_from) then
    raise exception 'REQUEST_OVERLAP' using errcode = 'P0001';
  end if;
  if p_type = 'izin' and exists (select 1 from public.class_sessions
       where assigned_tutor_id = v_tutor and not is_cancelled
         and session_date between p_from and p_to and starts_at <= now()) then
    raise exception 'LEAVE_TOO_LATE' using errcode = 'P0001';
  end if;
  insert into public.requests (id, tutor_id, type, status, date_from, date_to, reason)
    values (p_request_id, v_tutor, p_type,
            (case when p_type = 'sakit' then 'tercatat' else 'menunggu' end)::public.request_status,
            p_from, p_to, nullif(btrim(coalesce(p_reason, '')), ''));
  if p_type = 'sakit' then
    v_count := private.apply_absence(p_request_id);
    select full_name into v_name from public.profiles where id = v_tutor;
    insert into public.whatsapp_logs (type, recipient_id, dedupe_key, body, expires_at)
      select 'sakit', p.id, 'sakit:' || p_request_id || ':' || p.id,
             'Info tutor sakit: ' || translate(v_name, '{}', '') || ', '
             || to_char(p_from, 'DD-MM-YYYY')
             || case when p_to > p_from then ' s.d. ' || to_char(p_to, 'DD-MM-YYYY') else '' end
             || '. Sesi terdampak: ' || v_count || '. Mohon cek pengganti di OnTime Teacher.',
             now() + interval '12 hours'
        from public.profiles p where p.role = 'staff_akademik' and p.is_active;
  end if;
  return jsonb_build_object('request_id', p_request_id, 'affected_sessions', v_count);
end $$;

create function public.decide_request(p_request_id uuid, p_approve boolean, p_note text default null, p_arrival time default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_staff();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  r public.requests;
  s public.class_sessions;
  v_arrival timestamptz;
  v_late integer;
begin
  if p_approve is null or (not p_approve and char_length(coalesce(v_note, '')) < 3) then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into r from public.requests where id = p_request_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status <> 'menunggu' then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
  perform private.set_reason(v_note);

  if p_approve and r.type = 'koreksi' then
    select * into strict s from public.class_sessions where id = r.session_id for update;
    if s.is_cancelled or s.assigned_tutor_id <> r.tutor_id then
      raise exception 'SESSION_CLOSED' using errcode = 'P0001';
    end if;
    v_arrival := coalesce(private.to_ts(s.session_date, p_arrival), r.arrival_at);
    if v_arrival >= s.ends_at or v_arrival < s.starts_at - interval '60 minutes' then
      raise exception 'ARRIVAL_INVALID' using errcode = 'P0001';
    end if;
    v_late := private.late_minutes(v_arrival, s.starts_at, s.tolerance_minutes);
    insert into public.attendance as a (session_id, tutor_id, status, checked_in_at, late_minutes,
        review_status, reviewed_by, reviewed_at, review_note)
    values (s.id, r.tutor_id,
        (case when v_late > 0 then 'terlambat' else 'tepat_waktu' end)::public.attendance_status,
        v_arrival, v_late, 'disetujui', v_actor, now(), v_note)
    on conflict (session_id, tutor_id) do update set
        status = excluded.status, checked_in_at = excluded.checked_in_at,
        late_minutes = excluded.late_minutes, review_status = 'disetujui',
        reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at,
        review_note = excluded.review_note;
    update public.requests set arrival_at = v_arrival where id = r.id;
  end if;

  update public.requests set
      status = (case when p_approve then 'disetujui' else 'ditolak' end)::public.request_status,
      decided_by = v_actor, decided_at = now(), decision_note = v_note
    where id = r.id;
  if p_approve and r.type = 'izin' then
    perform private.apply_absence(r.id);
  end if;
end $$;

-- Security invoker: Staff Akademik melihat semua, Tutor hanya barisnya sendiri karena RLS
create function public.get_monthly_recap(p_month date, p_program public.program_type default null, p_tutor_id uuid default null)
returns table (
  tutor_id uuid, full_name text, assigned bigint, on_time bigint, late bigint, late_minutes bigint,
  absent bigint, sick bigint, leave bigint, replaced bigint, substituted bigint,
  needs_review bigint, unfinalized bigint, on_time_pct numeric)
language sql stable security invoker set search_path = '' as $$
  with s as (
    select c.* from public.class_sessions c
      join public.lesson_slots l on l.id = c.slot_id
     where c.session_date >= date_trunc('month', p_month::timestamp)::date
       and c.session_date < (date_trunc('month', p_month::timestamp) + interval '1 month')::date
       and not c.is_cancelled and c.ends_at <= now()
       and (p_program is null or l.program = p_program)),
  x as (
    select p.id, p.full_name,
      count(*) filter (where s.assigned_tutor_id = p.id) as assigned,
      count(*) filter (where s.assigned_tutor_id = p.id and a.status = 'tepat_waktu') as on_time,
      count(*) filter (where s.assigned_tutor_id = p.id and a.status = 'terlambat') as late,
      coalesce(sum(a.late_minutes) filter (where s.assigned_tutor_id = p.id), 0) as late_minutes,
      count(*) filter (where s.assigned_tutor_id = p.id and a.status = 'tidak_hadir') as absent,
      count(*) filter (where a.status = 'sakit') as sick,
      count(*) filter (where a.status = 'izin') as leave,
      count(*) filter (where s.assigned_tutor_id <> p.id) as replaced,
      count(*) filter (where s.original_tutor_id <> p.id) as substituted,
      count(*) filter (where a.review_status = 'perlu_dicek') as needs_review,
      count(*) filter (where s.assigned_tutor_id = p.id and a.id is null) as unfinalized
    from public.profiles p
    join s on p.id in (s.assigned_tutor_id, s.original_tutor_id)
    left join public.attendance a on a.session_id = s.id and a.tutor_id = p.id
    where p_tutor_id is null or p.id = p_tutor_id
    group by p.id, p.full_name)
  select x.*, round(100.0 * x.on_time / nullif(x.on_time + x.late + x.absent, 0), 1)
    from x order by x.full_name, x.id
$$;

create function public.update_user_profile(p_user_id uuid, p_full_name text, p_wa_number text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  update public.profiles set full_name = btrim(p_full_name), wa_number = p_wa_number
    where id = p_user_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
end $$;

create function public.acknowledge_privacy() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_active_account() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.profiles set privacy_ack_at = coalesce(privacy_ack_at, now()) where id = auth.uid();
end $$;
