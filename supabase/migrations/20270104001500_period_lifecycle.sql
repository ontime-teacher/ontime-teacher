-- Periode aktif: kembalikan ke Draf selama belum berjalan, atau akhiri lebih awal setelah berjalan.
create function private.period_started(p_period_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_sessions s where s.period_id = p_period_id
    and (s.starts_at <= now() or exists (select 1 from public.attendance a
          where a.session_id = s.id and a.checked_in_at is not null))) -- absen dibuka sebelum kelas mulai
$$;

-- Mengunci periode dan sesinya, sehingga absen yang masuk bersamaan menunggu atau sudah terlihat
create function private.lock_active_period(p_period_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_status public.period_status;
begin
  select status into v_status from public.periods where id = p_period_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if v_status <> 'aktif' then raise exception 'PERIOD_NOT_ACTIVE' using errcode = 'P0001'; end if;
  perform 1 from public.class_sessions where period_id = p_period_id for update;
end $$;

-- Sesi dihapus dan dibuat ulang saat diaktifkan lagi. Sakit dan izin diterapkan ulang dari pengajuannya.
create function public.deactivate_period(p_period_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  perform private.require_staff();
  perform private.lock_active_period(p_period_id);
  if private.period_started(p_period_id) then
    raise exception 'PERIOD_STARTED' using errcode = 'P0001';
  end if;
  delete from public.class_sessions where period_id = p_period_id;
  get diagnostics v_count = row_count;
  perform private.set_reason('Dikembalikan ke Draf, ' || v_count || ' sesi dihapus');
  update public.periods set status = 'draf' where id = p_period_id;
  return v_count;
end $$;

-- Kelas yang sedang berjalan tetap dilanjutkan. Tanggal selesai dipendekkan agar sisa tanggalnya bisa dipakai periode baru.
create function public.end_period(p_period_id uuid, p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_count integer;
begin
  perform private.require_staff();
  if char_length(v_reason) < 3 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  perform private.lock_active_period(p_period_id);
  if not private.period_started(p_period_id) then
    raise exception 'PERIOD_NOT_STARTED' using errcode = 'P0001';
  end if;
  perform private.set_reason(v_reason);
  update public.class_sessions s set is_cancelled = true, cancel_reason = v_reason
    where s.period_id = p_period_id and not s.is_cancelled and s.starts_at > now()
      and not exists (select 1 from public.attendance a where a.session_id = s.id and a.checked_in_at is not null);
  get diagnostics v_count = row_count;
  update public.periods set status = 'selesai', end_date = least(end_date, greatest(start_date, private.today_wita()))
    where id = p_period_id;
  return v_count;
end $$;

-- Sama seperti sebelumnya, tetapi sesi dari periode yang sudah diakhiri tidak bisa dipulihkan
create or replace function public.restore_session(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  if exists (select 1 from public.class_sessions s join public.periods p on p.id = s.period_id
             where s.id = p_session_id and s.is_cancelled and p.status <> 'aktif') then
    raise exception 'PERIOD_CLOSED' using errcode = 'P0001';
  end if;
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

revoke execute on function private.period_started(uuid), private.lock_active_period(uuid),
  public.deactivate_period(uuid), public.end_period(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.deactivate_period(uuid), public.end_period(uuid, text) to authenticated;
