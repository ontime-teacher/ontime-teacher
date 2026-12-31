insert into public.app_settings (id) values (1) on conflict (id) do nothing;
insert into public.lesson_slots (program, name, start_time, end_time) values
  ('intensive', 'I', '08:00', '09:30'),
  ('intensive', 'II', '09:30', '11:00'),
  ('intensive', 'IV', '13:00', '14:30'),
  ('intensive', 'V', '14:30', '16:15'),
  ('ism', 'Sesi sore', '16:30', '18:00'),
  ('ism', 'Sesi malam', '19:00', '20:30')
on conflict (program, name) do nothing;
