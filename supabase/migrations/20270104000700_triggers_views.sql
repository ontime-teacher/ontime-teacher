create trigger profiles_updated before update on public.profiles for each row execute function private.set_updated_at();
create trigger app_settings_updated before update on public.app_settings for each row execute function private.set_updated_at();
create trigger buildings_updated before update on public.buildings for each row execute function private.set_updated_at();
create trigger rooms_updated before update on public.rooms for each row execute function private.set_updated_at();
create trigger lesson_slots_updated before update on public.lesson_slots for each row execute function private.set_updated_at();
create trigger periods_updated before update on public.periods for each row execute function private.set_updated_at();
create trigger schedules_updated before update on public.schedules for each row execute function private.set_updated_at();
create trigger class_sessions_updated before update on public.class_sessions for each row execute function private.set_updated_at();
create trigger attendance_updated before update on public.attendance for each row execute function private.set_updated_at();
create trigger requests_updated before update on public.requests for each row execute function private.set_updated_at();

create trigger rooms_create_qr after insert on public.rooms for each row execute function private.create_room_qr();
create trigger rooms_guard before update of is_active on public.rooms
  for each row when (old.is_active and not new.is_active) execute function private.guard_in_use();
create trigger buildings_guard before update of is_active on public.buildings
  for each row when (old.is_active and not new.is_active) execute function private.guard_in_use();
create trigger lesson_slots_guard before update of is_active on public.lesson_slots
  for each row when (old.is_active and not new.is_active) execute function private.guard_in_use();
create trigger lesson_slots_sync after update of start_time, end_time on public.lesson_slots
  for each row when ((old.start_time, old.end_time) is distinct from (new.start_time, new.end_time))
  execute function private.slot_time_changed();
create trigger app_settings_tolerance after update of tolerance_minutes on public.app_settings
  for each row when (old.tolerance_minutes <> new.tolerance_minutes)
  execute function private.apply_tolerance();

-- Pembuatan sesi, absen, dan pengajuan oleh pelakunya sendiri bukan "perubahan", jadi hanya UPDATE yang dicatat.
create trigger class_sessions_audit after update on public.class_sessions for each row execute function private.audit_row();
create trigger attendance_audit after update on public.attendance for each row execute function private.audit_row();
create trigger requests_audit after update on public.requests for each row execute function private.audit_row();
create trigger app_settings_audit after update on public.app_settings for each row execute function private.audit_row();
create trigger profiles_audit after insert or update on public.profiles for each row execute function private.audit_row();
create trigger buildings_audit after insert or update on public.buildings for each row execute function private.audit_row();
create trigger rooms_audit after insert or update on public.rooms for each row execute function private.audit_row();
create trigger lesson_slots_audit after insert or update on public.lesson_slots for each row execute function private.audit_row();
create trigger periods_audit after insert or update or delete on public.periods for each row execute function private.audit_row();
create trigger schedules_audit after insert or update or delete on public.schedules for each row execute function private.audit_row();

-- Dipakai Dasbor, Sesi Harian, Pemeriksaan, dan rincian rekap. Tutor tidak mendapat baris karena RLS rooms.
create view public.session_details with (security_invoker = true) as
select s.id as session_id, s.period_id, s.session_date, s.starts_at, s.ends_at, s.subject,
  l.program, l.name as slot_name, s.room_id, r.name as room_name, r.building_id, b.name as building_name,
  s.original_tutor_id, o.full_name as original_tutor_name,
  s.assigned_tutor_id, t.full_name as assigned_tutor_name,
  s.original_tutor_id <> s.assigned_tutor_id as is_substituted, oa.status as original_status,
  s.is_cancelled, s.cancel_reason,
  a.id as attendance_id, coalesce(a.status, 'belum_absen'::public.attendance_status) as status,
  a.checked_in_at, coalesce(a.late_minutes, 0) as late_minutes, a.gps, a.distance_m, a.selfie_path,
  a.review_status, a.review_reasons, a.review_note, a.reviewed_at,
  (not s.is_cancelled and coalesce(a.status in ('sakit', 'izin'), false)) as needs_substitute
from public.class_sessions s
join public.lesson_slots l on l.id = s.slot_id
join public.rooms r on r.id = s.room_id
join public.buildings b on b.id = r.building_id
join public.profiles o on o.id = s.original_tutor_id
join public.profiles t on t.id = s.assigned_tutor_id
left join public.attendance a on a.session_id = s.id and a.tutor_id = s.assigned_tutor_id
left join public.attendance oa on oa.session_id = s.id and oa.tutor_id = s.original_tutor_id
  and s.original_tutor_id <> s.assigned_tutor_id;
