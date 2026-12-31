-- Pemeriksa akun. Akun nonaktif atau yang belum mengganti password awal selalu ditolak.
create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'staff_akademik'
      and p.is_active and not p.must_change_password)
$$;

create function private.is_tutor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'tutor'
      and p.is_active and not p.must_change_password)
$$;

create function private.is_active_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active)
$$;

create function private.require_staff() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function private.require_tutor() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_tutor() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- Waktu WITA
create function private.today_wita() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Makassar')::date
$$;

create function private.to_ts(p_date date, p_time time) returns timestamptz
language sql stable set search_path = '' as $$
  select (p_date + p_time) at time zone 'Asia/Makassar'
$$;

-- BR-010: dihitung per menit penuh. 0 = tepat waktu, >0 = menit terlambat dari jam mulai.
create function private.late_minutes(p_at timestamptz, p_start timestamptz, p_tolerance integer)
returns integer language sql immutable set search_path = '' as $$
  select case
    when date_trunc('minute', p_at, 'UTC') > p_start + make_interval(mins => p_tolerance)
    then (extract(epoch from date_trunc('minute', p_at, 'UTC') - p_start) / 60)::integer
    else 0 end
$$;

-- Jarak haversine dalam meter
create function private.distance_m(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric)
returns integer language sql immutable set search_path = '' as $$
  select round(12742000 * asin(least(1, sqrt(
    sin(radians((lat2 - lat1)::float8) / 2) ^ 2
    + cos(radians(lat1::float8)) * cos(radians(lat2::float8))
      * sin(radians((lng2 - lng1)::float8) / 2) ^ 2))))::integer
$$;

-- updated_at
create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Riwayat perubahan. Alasan dan pelaku dari Edge Function dititipkan lewat set_config.
create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_skip text[] := array['updated_at', 'selfie_path', 'photo_path', 'privacy_ack_at', 'username_key'];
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

create function private.set_reason(p_reason text) returns void
language sql set search_path = '' as $$
  select set_config('app.reason', coalesce(p_reason, ''), true)
$$;

-- Tiap ruangan baru langsung punya kode QR
create function private.create_room_qr() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.room_qr_codes (room_id) values (new.id);
  return new;
end $$;

-- Data yang masih dipakai sesi mendatang tidak boleh dinonaktifkan
create function private.guard_in_use() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  select count(*) into v_count
    from public.class_sessions s join public.rooms r on r.id = s.room_id
    where s.ends_at > now() and not s.is_cancelled
      and case tg_table_name
        when 'rooms' then s.room_id = new.id
        when 'buildings' then r.building_id = new.id
        else s.slot_id = new.id end;
  if v_count > 0 then
    raise exception 'IN_USE' using errcode = 'P0001',
      detail = json_build_object('future_sessions', v_count)::text;
  end if;
  return new;
end $$;

-- Toleransi disalin ke sesi; perubahan hanya berlaku untuk sesi yang belum dimulai (BR-010)
create function private.apply_tolerance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.class_sessions set tolerance_minutes = new.tolerance_minutes
    where starts_at > now();
  return null;
end $$;
