-- Keputusan T-01: tutor yang belum absen saat kelas sudah mulai lalu digantikan tetap dicatat "Tidak Hadir".
create or replace function public.set_substitute(p_session_id uuid, p_tutor_id uuid, p_reason text default null)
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
  if s.starts_at <= now() and p_tutor_id <> s.assigned_tutor_id then
    insert into public.attendance (session_id, tutor_id, status)
      values (s.id, s.assigned_tutor_id, 'tidak_hadir')
      on conflict (session_id, tutor_id) do nothing; -- sakit dan izin dipertahankan
    -- Tutor yang sempat ditandai mangkir lalu ditunjuk kembali boleh absen lagi
    delete from public.attendance where session_id = s.id and tutor_id = p_tutor_id
      and status = 'tidak_hadir' and checked_in_at is null;
  end if;
  begin
    update public.class_sessions set assigned_tutor_id = p_tutor_id where id = s.id;
  exception when exclusion_violation then
    raise exception 'TUTOR_CONFLICT' using errcode = 'P0001';
  end;
end $$;

-- "Tidak Hadir" tutor yang digantikan ikut dihitung, termasuk dalam persentase
create or replace function public.get_monthly_recap(p_month date, p_program public.program_type default null, p_tutor_id uuid default null)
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
      count(*) filter (where a.status = 'tidak_hadir') as absent,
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
