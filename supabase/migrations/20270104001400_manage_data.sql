-- Hapus data yang belum pernah dipakai, tarik pengajuan, dan perbaiki status absen.

-- ===== Hapus data yang belum pernah dipakai =====
-- Akun yang hanya pernah mengurus profilnya sendiri (login pertama, ganti password) dianggap belum dipakai.
create function private.is_unused(p_entity text, p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_entity
    when 'buildings' then not exists (select 1 from public.rooms where building_id = p_id)
    when 'rooms' then not exists (select 1 from public.schedules where room_id = p_id)
      and not exists (select 1 from public.class_sessions where room_id = p_id)
    when 'lesson_slots' then not exists (select 1 from public.schedules where slot_id = p_id)
      and not exists (select 1 from public.class_sessions where slot_id = p_id)
    when 'profiles' then not exists (select 1 from public.schedules where tutor_id = p_id)
      and not exists (select 1 from public.class_sessions where p_id in (original_tutor_id, assigned_tutor_id))
      and not exists (select 1 from public.attendance where p_id in (tutor_id, reviewed_by))
      and not exists (select 1 from public.requests where p_id in (tutor_id, decided_by))
      and not exists (select 1 from public.whatsapp_logs where recipient_id = p_id)
      and not exists (select 1 from public.periods where created_by = p_id)
      and not exists (select 1 from public.profiles where created_by = p_id)
      and not exists (select 1 from public.audit_logs where actor_id = p_id
                        and not (entity = 'profiles' and entity_id = p_id::text))
    else false end
$$;

create function public.list_unused(p_entity text) returns table (id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare v_actor uuid := private.require_staff();
begin
  return query
  select x.id from (
    select b.id from public.buildings b where p_entity = 'buildings'
    union all select r.id from public.rooms r where p_entity = 'rooms'
    union all select l.id from public.lesson_slots l where p_entity = 'lesson_slots'
    union all select p.id from public.profiles p where p_entity = 'profiles' and p.id <> v_actor) x
  where private.is_unused(p_entity, x.id);
end $$;

create function public.delete_unused(p_entity text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  perform private.require_staff();
  if p_entity is null or p_entity not in ('buildings', 'rooms', 'lesson_slots') then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  if not private.is_unused(p_entity, p_id) then
    raise exception 'HAS_HISTORY' using errcode = 'P0001';
  end if;
  execute format('delete from public.%I where id = $1', p_entity) using p_id;
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
exception when foreign_key_violation then -- dipakai tepat saat dihapus
  raise exception 'HAS_HISTORY' using errcode = 'P0001';
end $$;

-- Akun Auth dihapus Edge Function setelah profilnya hilang
create function public.service_delete_profile(p_actor uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(727001);
  perform private.assert_staff_actor(p_actor);
  if p_actor = p_user_id then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not private.is_unused('profiles', p_user_id) then
    raise exception 'HAS_HISTORY' using errcode = 'P0001';
  end if;
  delete from public.profiles where id = p_user_id;
exception when foreign_key_violation then
  raise exception 'HAS_HISTORY' using errcode = 'P0001';
end $$;

-- Penghapusan ikut tercatat di Log
drop trigger profiles_audit on public.profiles;
drop trigger buildings_audit on public.buildings;
drop trigger rooms_audit on public.rooms;
drop trigger lesson_slots_audit on public.lesson_slots;
create trigger profiles_audit after insert or update or delete on public.profiles for each row execute function private.audit_row();
create trigger buildings_audit after insert or update or delete on public.buildings for each row execute function private.audit_row();
create trigger rooms_audit after insert or update or delete on public.rooms for each row execute function private.audit_row();
create trigger lesson_slots_audit after insert or update or delete on public.lesson_slots for each row execute function private.audit_row();

-- ===== Tarik pengajuan =====
create function public.withdraw_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tutor uuid := private.require_tutor();
begin
  update public.requests set status = 'ditarik'
    where id = p_request_id and tutor_id = v_tutor and status = 'menunggu';
  if not found then raise exception 'CONFLICT' using errcode = 'P0001'; end if;
end $$;

-- Sama seperti sebelumnya, tetapi pengajuan yang ditarik tidak menghalangi pengajuan baru
create or replace function public.submit_absence(p_request_id uuid, p_type public.request_type, p_from date, p_to date, p_reason text default null)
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
             where tutor_id = v_tutor and type = p_type and status not in ('ditolak', 'ditarik')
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

-- ===== Perbaiki status absen =====
-- p_arrival diisi = hadir, dan tepat waktu atau terlambat dihitung dari jam itu. Tanpa p_arrival, p_status yang dipakai.
-- Tutor yang sudah digantikan hanya bisa Tidak Hadir, Sakit, atau Izin.
create function public.correct_attendance(p_session_id uuid, p_tutor_id uuid, p_reason text,
  p_status public.attendance_status default null, p_arrival time default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_staff();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  s public.class_sessions;
  v_status public.attendance_status := p_status;
  v_arrival timestamptz;
  v_late integer := 0;
  v_review public.review_status;
begin
  if char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  select * into s from public.class_sessions where id = p_session_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if s.is_cancelled then raise exception 'SESSION_CLOSED' using errcode = 'P0001'; end if;
  if s.starts_at > now() then raise exception 'SESSION_NOT_STARTED' using errcode = 'P0001'; end if;
  if p_tutor_id is null or p_tutor_id not in (s.assigned_tutor_id, s.original_tutor_id)
     or (p_arrival is not null and p_tutor_id <> s.assigned_tutor_id)
     or (p_arrival is null and coalesce(p_status not in ('tidak_hadir', 'sakit', 'izin'), true)) then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  if p_arrival is not null then
    v_arrival := private.to_ts(s.session_date, p_arrival);
    if v_arrival > now() or v_arrival >= s.ends_at or v_arrival < s.starts_at - interval '60 minutes' then
      raise exception 'ARRIVAL_INVALID' using errcode = 'P0001';
    end if;
    v_late := private.late_minutes(v_arrival, s.starts_at, s.tolerance_minutes);
    v_status := (case when v_late > 0 then 'terlambat' else 'tepat_waktu' end)::public.attendance_status;
  end if;
  v_review := (case when v_status = 'tidak_hadir' then 'ditolak' else 'disetujui' end)::public.review_status;
  perform private.set_reason(v_reason);
  insert into public.attendance as a (session_id, tutor_id, status, checked_in_at, late_minutes,
      review_status, reviewed_by, reviewed_at, review_note)
    values (s.id, p_tutor_id, v_status, v_arrival, v_late, v_review, v_actor, now(), v_reason)
    on conflict (session_id, tutor_id) do update set
      status = excluded.status, checked_in_at = coalesce(excluded.checked_in_at, a.checked_in_at),
      late_minutes = excluded.late_minutes, review_status = excluded.review_status,
      reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at, review_note = excluded.review_note;
end $$;

revoke execute on function private.is_unused(text, uuid), public.list_unused(text), public.delete_unused(text, uuid),
  public.service_delete_profile(uuid, uuid), public.withdraw_request(uuid),
  public.correct_attendance(uuid, uuid, text, public.attendance_status, time) from public, anon, authenticated, service_role;
grant execute on function public.list_unused(text), public.delete_unused(text, uuid), public.withdraw_request(uuid),
  public.correct_attendance(uuid, uuid, text, public.attendance_status, time) to authenticated;
grant execute on function public.service_delete_profile(uuid, uuid) to service_role;
