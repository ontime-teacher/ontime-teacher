-- ===== Hanya untuk Edge Function (service_role) =====
create function private.assert_staff_actor(p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = p_actor and role = 'staff_akademik'
                 and is_active and not must_change_password) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform set_config('app.actor_id', p_actor::text, true);
end $$;

create function public.service_create_profile(p_actor uuid, p_user_id uuid, p_full_name text,
  p_username text, p_wa_number text, p_role public.app_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_staff_actor(p_actor);
  insert into public.profiles (id, full_name, username, wa_number, role, created_by)
    values (p_user_id, btrim(p_full_name), btrim(p_username), p_wa_number, p_role, p_actor);
end $$;

-- Dipanggil sebelum password direset agar akses data langsung tertutup
create function public.service_mark_password_reset(p_actor uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_staff_actor(p_actor);
  if p_actor = p_user_id then raise exception 'USE_CHANGE_PASSWORD' using errcode = 'P0001'; end if;
  update public.profiles set must_change_password = true where id = p_user_id and is_active;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id)
    values (p_actor, 'reset_password', 'profiles', p_user_id::text);
end $$;

create function public.service_password_changed(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.actor_id', p_user_id::text, true);
  update public.profiles set must_change_password = false where id = p_user_id and is_active;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
end $$;

create function public.service_set_user_active(p_actor uuid, p_user_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.profiles;
  v_count integer;
begin
  perform pg_advisory_xact_lock(727001);
  perform private.assert_staff_actor(p_actor);
  select * into v from public.profiles where id = p_user_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not p_active then
    if v.role = 'staff_akademik' and not exists (select 1 from public.profiles
         where role = 'staff_akademik' and is_active and id <> p_user_id) then
      raise exception 'LAST_STAFF' using errcode = 'P0001';
    end if;
    select count(*) into v_count from public.class_sessions
      where assigned_tutor_id = p_user_id and ends_at > now() and not is_cancelled;
    if v_count > 0 then
      raise exception 'HAS_FUTURE_SESSIONS' using errcode = 'P0001',
        detail = json_build_object('count', v_count)::text;
    end if;
  end if;
  update public.profiles set is_active = p_active where id = p_user_id;
end $$;

-- Mengambil pesan siap kirim. SKIP LOCKED mencegah dua proses mengambil pesan yang sama.
create function public.service_claim_messages(p_limit integer default 40)
returns table (id uuid, target text, body text)
language plpgsql security definer set search_path = '' as $$
begin
  -- Hasil kirim tidak diketahui: tidak dikirim ulang agar tidak ganda
  update public.whatsapp_logs w set status = 'gagal', last_error = 'HASIL_TIDAK_DIKETAHUI'
    where w.status = 'diproses' and w.claimed_at < now() - interval '5 minutes';
  -- Pesan yang tidak relevan lagi
  update public.whatsapp_logs w set status = 'dibatalkan', last_error = 'TIDAK_RELEVAN'
    where w.status = 'antre' and (w.expires_at <= now()
      or not exists (select 1 from public.profiles p where p.id = w.recipient_id and p.is_active)
      or (w.type in ('pengingat', 'pengingat_pindah') and not exists (
        select 1 from public.class_sessions s
          where s.id = w.session_id and not s.is_cancelled and s.assigned_tutor_id = w.recipient_id
            and s.starts_at > now()
            and not exists (select 1 from public.attendance a
                            where a.session_id = s.id and a.tutor_id = w.recipient_id))));
  return query
  with c as (
    select w.id from public.whatsapp_logs w
      where w.status = 'antre' and w.next_attempt_at <= now()
      order by w.expires_at, w.created_at
      limit least(greatest(p_limit, 1), 100)
      for update skip locked)
  update public.whatsapp_logs w
    set status = 'diproses', attempts = w.attempts + 1, claimed_at = now()
    from c, public.profiles p
    where w.id = c.id and p.id = w.recipient_id
    returning w.id, p.wa_number, w.body;
end $$;

create function public.service_complete_message(p_id uuid, p_ok boolean, p_provider_id text default null, p_error text default null)
returns void
language sql security definer set search_path = '' as $$
  update public.whatsapp_logs set
    status = (case when p_ok then 'terkirim' when attempts >= 3 then 'gagal' else 'antre' end)::public.message_status,
    sent_at = case when p_ok then now() end,
    provider_id = p_provider_id,
    last_error = case when p_ok then null else left(p_error, 200) end,
    next_attempt_at = now() + interval '50 seconds'
  where id = p_id and status = 'diproses'
$$;

-- Foto lewat 90 hari dan file yang tidak terhubung ke data mana pun
create function public.service_photos_to_purge(p_limit integer default 200) returns table (path text)
language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
    left join public.attendance a on a.selfie_path = o.name
    left join public.requests r on r.photo_path = o.name
    where o.bucket_id = 'attendance-photos'
      and case when a.id is null and r.id is null then o.created_at < now() - interval '1 day'
               else o.created_at < now() - interval '90 days'
                    and coalesce(r.status <> 'menunggu', true) end
    order by o.created_at limit least(greatest(p_limit, 1), 1000)
$$;

create function public.service_mark_photos_purged(p_paths text[]) returns void
language sql security definer set search_path = '' as $$
  update public.attendance set selfie_path = null where selfie_path = any (p_paths);
  update public.requests set photo_path = null where photo_path = any (p_paths);
$$;

-- ===== Tugas terjadwal =====
create function private.enqueue_messages() returns void
language plpgsql security definer set search_path = '' as $$
declare g public.app_settings;
begin
  select * into strict g from public.app_settings where id = 1;

  -- FR-014. Satu kunci per sesi dan tutor, sehingga pengingat pindah dan biasa tidak ganda.
  insert into public.whatsapp_logs as w (type, recipient_id, session_id, dedupe_key, body, expires_at)
  select x.type, x.tutor_id, x.id, 'pengingat:' || x.id || ':' || x.tutor_id,
         translate('Halo ' || x.full_name || ', '
           || case when x.type = 'pengingat_pindah' then 'kelas berikutnya di gedung lain. ' else '' end
           || x.subject || ' mulai pukul ' || to_char(x.starts_at at time zone 'Asia/Makassar', 'HH24.MI')
           || ' WITA di ' || x.room_name || ', ' || x.building_name || '. Jangan lupa absen di OnTime Teacher: ', '{}', '')
           || coalesce((select v.decrypted_secret from vault.decrypted_secrets v where v.name = 'app_url'), ''),
         x.starts_at
  from (
    select s.id, s.starts_at, s.subject, p.id as tutor_id, p.full_name, r.name as room_name, b.name as building_name,
      (case when prev.building_id is distinct from null and prev.building_id <> r.building_id
        then 'pengingat_pindah' else 'pengingat' end)::public.message_type as type
    from public.class_sessions s
    join public.profiles p on p.id = s.assigned_tutor_id and p.is_active
    join public.rooms r on r.id = s.room_id
    join public.buildings b on b.id = r.building_id
    left join lateral (
      select r2.building_id from public.class_sessions s2 join public.rooms r2 on r2.id = s2.room_id
        where s2.assigned_tutor_id = s.assigned_tutor_id and s2.session_date = s.session_date
          and not s2.is_cancelled and s2.ends_at <= s.starts_at
        order by s2.ends_at desc limit 1) prev on true
    where not s.is_cancelled and s.starts_at > now() and s.starts_at <= now() + interval '60 minutes'
      and not exists (select 1 from public.attendance a
                      where a.session_id = s.id and a.tutor_id = s.assigned_tutor_id)) x
  where now() >= x.starts_at - make_interval(mins =>
    case when x.type = 'pengingat_pindah' then g.reminder_move_minutes else g.reminder_minutes end)
  on conflict (dedupe_key) do update
    set status = 'antre', next_attempt_at = now(), body = excluded.body,
        expires_at = excluded.expires_at, last_error = null
    where w.status = 'dibatalkan' and w.attempts = 0;

  -- FR-015. Satu pesan per Staff Akademik untuk semua tutor pada jam mulai yang sama.
  insert into public.whatsapp_logs (type, recipient_id, dedupe_key, body, expires_at)
  select 'belum_absen', p.id, 'belum_absen:' || extract(epoch from m.starts_at)::bigint || ':' || p.id,
         m.body, m.ends_at
  from (
    select s.starts_at, max(s.ends_at) as ends_at,
      'Belum absen, kelas ' || to_char(s.starts_at at time zone 'Asia/Makassar', 'HH24.MI') || ' WITA:' || chr(10)
      || translate(string_agg('- ' || t.full_name || ' (' || r.name || ', ' || b.name || ')', chr(10) order by t.full_name), '{}', '') as body
    from public.class_sessions s
    join public.profiles t on t.id = s.assigned_tutor_id
    join public.rooms r on r.id = s.room_id
    join public.buildings b on b.id = r.building_id
    where not s.is_cancelled and s.ends_at > now()
      and s.starts_at <= now() - make_interval(mins => g.staff_alert_minutes)
      and not exists (select 1 from public.attendance a
                      where a.session_id = s.id and a.tutor_id = s.assigned_tutor_id)
    group by s.starts_at) m
  cross join public.profiles p
  where p.role = 'staff_akademik' and p.is_active
  on conflict (dedupe_key) do nothing;
end $$;

create function private.run_queue_tasks() returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  perform private.enqueue_messages();
  if exists (select 1 from public.whatsapp_logs
             where status = 'antre' and next_attempt_at <= now()) then
    select max(decrypted_secret) filter (where name = 'project_url'),
           max(decrypted_secret) filter (where name = 'cron_secret')
      into v_url, v_secret from vault.decrypted_secrets;
    if v_url is null or v_secret is null then
      raise warning 'Vault belum berisi project_url atau cron_secret';
      return;
    end if;
    perform net.http_post(url := v_url || '/functions/v1/send-whatsapp',
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
      timeout_milliseconds := 55000);
  end if;
end $$;

create function private.run_status_tasks() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- FR-013: Tidak Hadir
  insert into public.attendance (session_id, tutor_id, status)
    select s.id, s.assigned_tutor_id, 'tidak_hadir' from public.class_sessions s
      where s.ends_at <= now() and not s.is_cancelled
        and not exists (select 1 from public.attendance a
                        where a.session_id = s.id and a.tutor_id = s.assigned_tutor_id)
    on conflict (session_id, tutor_id) do nothing;
  -- FR-012: selfie tidak terkirim
  update public.attendance set review_status = 'perlu_dicek',
      review_reasons = array_append(review_reasons, 'selfie_tidak_ada')
    where selfie_due_at <= now() and selfie_path is null and checked_in_at is not null
      and review_status in ('tidak_perlu', 'perlu_dicek')
      and checked_in_at > now() - interval '2 days'
      and not ('selfie_tidak_ada' = any (review_reasons));
  update public.periods set status = 'selesai'
    where status = 'aktif' and end_date < private.today_wita();
end $$;

create function private.run_daily_tasks() returns void
language plpgsql security definer set search_path = '' as $$
declare v_cutoff date := (private.today_wita() - interval '2 years')::date; v_url text; v_secret text;
begin
  perform set_config('app.skip_audit', 'on', true);
  delete from public.whatsapp_logs where created_at < now() - interval '90 days';
  delete from public.audit_logs where created_at < now() - interval '2 years';
  delete from public.class_sessions where session_date < v_cutoff;
  delete from public.requests where type <> 'koreksi' and date_to < v_cutoff;
  delete from public.periods p where p.end_date < v_cutoff
    and not exists (select 1 from public.class_sessions s where s.period_id = p.id);
  select max(decrypted_secret) filter (where name = 'project_url'),
         max(decrypted_secret) filter (where name = 'cron_secret')
    into v_url, v_secret from vault.decrypted_secrets;
  if v_url is not null and v_secret is not null then
    perform net.http_post(url := v_url || '/functions/v1/purge-photos', body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
      timeout_milliseconds := 55000);
  end if;
end $$;
