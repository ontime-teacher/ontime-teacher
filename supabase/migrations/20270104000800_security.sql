-- 1. RLS aktif di semua tabel
alter table public.profiles enable row level security;
alter table public.app_settings enable row level security;
alter table public.buildings enable row level security;
alter table public.rooms enable row level security;
alter table public.room_qr_codes enable row level security;
alter table public.lesson_slots enable row level security;
alter table public.periods enable row level security;
alter table public.schedules enable row level security;
alter table public.class_sessions enable row level security;
alter table public.attendance enable row level security;
alter table public.requests enable row level security;
alter table public.whatsapp_logs enable row level security;
alter table public.audit_logs enable row level security;

-- 2. Cabut semua hak bawaan
revoke all on all tables in schema public from public, anon, authenticated, service_role;
revoke all on all sequences in schema public from public, anon, authenticated, service_role;
revoke execute on all functions in schema public from public, anon, authenticated, service_role;
revoke execute on all functions in schema private from public, anon, authenticated, service_role;
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated, service_role;
alter default privileges in schema private revoke execute on functions from public;

-- 3. Hak tabel untuk pengguna login. Tabel lain hanya berubah lewat RPC.
grant usage on schema public to anon, authenticated, service_role;
grant select on public.profiles, public.app_settings, public.buildings, public.rooms, public.room_qr_codes,
  public.lesson_slots, public.periods, public.schedules, public.class_sessions, public.attendance,
  public.requests, public.whatsapp_logs, public.audit_logs, public.session_details to authenticated;
grant update (tolerance_minutes, open_before_minutes, reminder_minutes, reminder_move_minutes,
  staff_alert_minutes, correction_days) on public.app_settings to authenticated;
grant insert (name, latitude, longitude, radius_m), update (name, latitude, longitude, radius_m, is_active)
  on public.buildings to authenticated;
grant insert (building_id, name), update (name, is_active) on public.rooms to authenticated;
grant insert (program, name, start_time, end_time), update (name, start_time, end_time, is_active)
  on public.lesson_slots to authenticated;
grant insert (name, start_date, end_date), update (name, start_date, end_date), delete
  on public.periods to authenticated;

-- 4. Hak fungsi
grant usage on schema private to authenticated;
grant execute on function private.is_staff(), private.is_tutor(), private.is_active_account() to authenticated;
grant execute on function
  public.check_in(uuid, text, numeric, numeric), public.attach_selfie(uuid), public.list_my_sessions(date, date),
  public.submit_correction(uuid, uuid, time, text),
  public.submit_absence(uuid, public.request_type, date, date, text), public.acknowledge_privacy(),
  public.review_attendance(uuid, boolean, text), public.decide_request(uuid, boolean, text, time),
  public.copy_period(uuid, text, date, date), public.save_schedules(uuid, jsonb, uuid[]),
  public.activate_period(uuid), public.set_substitute(uuid, uuid, text),
  public.cancel_sessions(text, uuid[], date), public.restore_session(uuid), public.regenerate_room_qr(uuid),
  public.update_user_profile(uuid, text, text),
  public.get_monthly_recap(date, public.program_type, uuid) to authenticated;
grant execute on function
  public.service_create_profile(uuid, uuid, text, text, text, public.app_role),
  public.service_mark_password_reset(uuid, uuid), public.service_password_changed(uuid),
  public.service_set_user_active(uuid, uuid, boolean), public.service_claim_messages(integer),
  public.service_complete_message(uuid, boolean, text, text), public.service_photos_to_purge(integer),
  public.service_mark_photos_purged(text[]) to service_role;
-- Edge Function membaca status dan peran pemanggil
grant select on public.profiles to service_role;

-- 5. Policy
create policy profiles_select on public.profiles for select to authenticated
  using ((select private.is_staff()) or (id = (select auth.uid()) and is_active));

create policy app_settings_select on public.app_settings for select to authenticated
  using ((select private.is_staff()) or (select private.is_tutor()));
create policy app_settings_update on public.app_settings for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

create policy buildings_select on public.buildings for select to authenticated using ((select private.is_staff()));
create policy buildings_insert on public.buildings for insert to authenticated with check ((select private.is_staff()));
create policy buildings_update on public.buildings for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

create policy rooms_select on public.rooms for select to authenticated using ((select private.is_staff()));
create policy rooms_insert on public.rooms for insert to authenticated with check ((select private.is_staff()));
create policy rooms_update on public.rooms for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

create policy room_qr_codes_select on public.room_qr_codes for select to authenticated using ((select private.is_staff()));

create policy lesson_slots_select on public.lesson_slots for select to authenticated
  using ((select private.is_staff()) or (select private.is_tutor()));
create policy lesson_slots_insert on public.lesson_slots for insert to authenticated with check ((select private.is_staff()));
create policy lesson_slots_update on public.lesson_slots for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

create policy periods_select on public.periods for select to authenticated using ((select private.is_staff()));
create policy periods_insert on public.periods for insert to authenticated
  with check ((select private.is_staff()) and status = 'draf');
create policy periods_update on public.periods for update to authenticated
  using ((select private.is_staff()) and status = 'draf')
  with check ((select private.is_staff()) and status = 'draf');
create policy periods_delete on public.periods for delete to authenticated
  using ((select private.is_staff()) and status = 'draf');

create policy schedules_select on public.schedules for select to authenticated using ((select private.is_staff()));

create policy class_sessions_select on public.class_sessions for select to authenticated
  using ((select private.is_staff()) or ((select private.is_tutor())
    and (select auth.uid()) in (assigned_tutor_id, original_tutor_id)));
create policy attendance_select on public.attendance for select to authenticated
  using ((select private.is_staff()) or ((select private.is_tutor()) and tutor_id = (select auth.uid())));
create policy requests_select on public.requests for select to authenticated
  using ((select private.is_staff()) or ((select private.is_tutor()) and tutor_id = (select auth.uid())));

create policy whatsapp_logs_select on public.whatsapp_logs for select to authenticated using ((select private.is_staff()));
create policy audit_logs_select on public.audit_logs for select to authenticated using ((select private.is_staff()));
