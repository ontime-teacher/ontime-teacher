-- Curhat tutor (waktu yang tidak bisa dipakai mengajar) dan tanda tutor camp per periode.
-- Keduanya hanya bahan menyusun jadwal. Kelas camp sendiri tidak punya sesi dan tidak diabsen.

-- ===== Curhat =====
create table public.tutor_unavailability (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.profiles(id) on delete cascade,
  days smallint[] not null, -- 1 = Senin sampai 4 = Kamis
  start_time time,          -- keduanya kosong = seharian
  end_time time,
  until date,               -- kosong = seterusnya
  private_reason text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tutor_unavailability_days check (cardinality(days) between 1 and 4 and days <@ '{1,2,3,4}'::smallint[]),
  constraint tutor_unavailability_time check ((start_time is null) = (end_time is null) and coalesce(end_time > start_time, true)),
  constraint tutor_unavailability_reason check (char_length(btrim(private_reason)) between 3 and 200)
);
create index tutor_unavailability_tutor_idx on public.tutor_unavailability (tutor_id);

-- ===== Tutor camp =====
create table public.camp_tutors (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.periods(id) on delete cascade,
  tutor_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (period_id, tutor_id)
);
create index camp_tutors_tutor_idx on public.camp_tutors (tutor_id);

create function private.guard_unavailability() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = new.tutor_id and role = 'tutor') then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  new.days := array(select distinct d from unnest(new.days) d order by d);
  return new;
end $$;
create trigger tutor_unavailability_guard before insert or update on public.tutor_unavailability
  for each row execute function private.guard_unavailability();
create trigger tutor_unavailability_updated before update on public.tutor_unavailability
  for each row execute function private.set_updated_at();

-- Sama seperti sebelumnya, tetapi alasan curhat tidak disalin ke Log, sehingga benar-benar hilang saat dihapus
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_skip text[] := array['updated_at', 'selfie_path', 'photo_path', 'privacy_ack_at', 'username_key', 'private_reason'];
  v_id text;
begin
  if current_setting('app.skip_audit', true) = 'on' then
    return null;
  end if;
  if tg_op <> 'INSERT' then v_old := to_jsonb(old) - v_skip; end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new) - v_skip; end if;
  v_id := coalesce(v_new, v_old) ->> 'id';
  if tg_op = 'UPDATE' then
    if v_old = v_new then return null; end if;
    select jsonb_object_agg(o.key, o.value), jsonb_object_agg(o.key, v_new -> o.key)
      into v_old, v_new
      from jsonb_each(v_old) o where o.value is distinct from v_new -> o.key;
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, old_value, new_value, reason)
  values (coalesce(auth.uid(), nullif(current_setting('app.actor_id', true), '')::uuid),
          lower(tg_op), tg_table_name, v_id, v_old, v_new,
          nullif(current_setting('app.reason', true), ''));
  return null;
end $$;
create trigger tutor_unavailability_audit after insert or update or delete on public.tutor_unavailability
  for each row execute function private.audit_row();
create trigger camp_tutors_audit after insert or delete on public.camp_tutors
  for each row execute function private.audit_row();

-- ===== Hak akses: hanya Staff Akademik =====
alter table public.tutor_unavailability enable row level security;
alter table public.camp_tutors enable row level security;
revoke all on public.tutor_unavailability, public.camp_tutors from public, anon, authenticated, service_role;
grant select, delete, insert (tutor_id, days, start_time, end_time, until, private_reason),
  update (tutor_id, days, start_time, end_time, until, private_reason) on public.tutor_unavailability to authenticated;
grant select on public.camp_tutors to authenticated;
create policy tutor_unavailability_staff on public.tutor_unavailability for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy camp_tutors_select on public.camp_tutors for select to authenticated using ((select private.is_staff()));

-- Mengganti seluruh daftar tutor camp satu periode
create function public.set_camp_tutors(p_period_id uuid, p_tutor_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_status public.period_status;
begin
  perform private.require_staff();
  select status into v_status from public.periods where id = p_period_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_status = 'selesai' then raise exception 'PERIOD_CLOSED' using errcode = 'P0001'; end if;
  if p_tutor_ids is null or exists (
      select 1 from unnest(p_tutor_ids) t where not exists (select 1 from public.profiles where id = t and role = 'tutor')) then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  delete from public.camp_tutors where period_id = p_period_id and tutor_id <> all (p_tutor_ids);
  insert into public.camp_tutors (period_id, tutor_id)
    select distinct p_period_id, t from unnest(p_tutor_ids) t on conflict do nothing;
  return (select count(*) from public.camp_tutors where period_id = p_period_id);
end $$;

-- Ditambah tutor camp; sisanya sama seperti sebelumnya
create or replace function public.copy_period(p_source_id uuid, p_name text, p_start date, p_end date, p_program text default null)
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
  insert into public.camp_tutors (period_id, tutor_id)
    select v_id, c.tutor_id from public.camp_tutors c join public.profiles p on p.id = c.tutor_id
      where c.period_id = p_source_id and p.is_active;
  return v_id;
end $$;

revoke execute on function private.guard_unavailability(), public.set_camp_tutors(uuid, uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.set_camp_tutors(uuid, uuid[]) to authenticated;
