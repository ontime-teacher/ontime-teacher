-- Rekap nilai satu periode untuk Staff, dan pengingat WhatsApp tiap Jumat kepada tutor yang nilainya masih kosong.

alter type public.message_type add value 'pengingat_nilai';

-- Semua kelas satu periode: kolom nilai, tutor pengisinya, siswa, dan nilainya.
-- Rata-rata dihitung di aplikasi dengan rumus yang sama seperti menu Input Nilai, supaya hanya ada satu rumus.
-- [{ class_code, columns: [{subject, name, group, kind, date, week, opens_on, tutors}],
--    students: [{id, full_name, gender, pt_grammar, pt_speaking, stopped_on, scores: {"grammar|harian|2027-01-05": 75}}] }]
create function public.get_grade_recap(p_period_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return (
    select coalesce(jsonb_agg(jsonb_build_object('class_code', k.class_code,
      'columns', (select coalesce(jsonb_agg(jsonb_build_object('subject', c.subject, 'name', c.subject_name, 'group', private.exam_subject(c.subject),
            'kind', c.kind, 'date', c.graded_on, 'week', c.week, 'opens_on', c.opens_on,
            'tutors', (select jsonb_agg(p.full_name order by p.full_name) from public.profiles p where p.id = any (c.editors)))
          order by c.subject, c.graded_on), '[]') from private.grade_columns(p_period_id, k.class_code) c),
      'students', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'full_name', s.full_name, 'gender', s.gender,
            'pt_grammar', e.pt_grammar, 'pt_speaking', e.pt_speaking, 'stopped_on', e.stopped_on,
            'scores', (select coalesce(jsonb_object_agg(g.subject || '|' || g.kind || '|' || g.graded_on, g.score), '{}')
                         from public.grades g where g.enrollment_id = e.id)) order by lower(s.full_name), e.id), '[]')
          from public.enrollments e join public.students s on s.id = e.student_id
          where e.period_id = p_period_id and e.class_code = k.class_code)) order by k.class_code), '[]')
    from (select x.class_code from public.class_sessions x where x.period_id = p_period_id and not x.is_cancelled and x.class_code is not null
          union select e.class_code from public.enrollments e where e.period_id = p_period_id) k);
end $$;

-- Satu pesan per tutor per Jumat, hanya bila nilai minggu itu masih ada yang kosong. Tidak menyebut nama siswa.
create function private.enqueue_grade_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare v_hari date := private.today_wita();
begin
  insert into public.whatsapp_logs (type, recipient_id, dedupe_key, body, expires_at)
  select 'pengingat_nilai', t.id, 'nilai:' || v_hari || ':' || t.id,
         translate('Halo ' || t.full_name || ', nilai minggu ini masih ada yang kosong: '
           || string_agg(x.class_code || ' ' || x.nama || ' (' || x.n || ')', ', ' order by x.class_code, x.nama)
           || '. Mohon diisi di menu Nilai, OnTime Teacher: ', '{}', '')
           || coalesce((select v.decrypted_secret from vault.decrypted_secrets v where v.name = 'app_url'), ''),
         private.to_ts(v_hari, time '21:00')
  from (
    select ed as tutor_id, k.class_code, case when c.kind = 'ujian' then 'Exam ' else '' end || c.subject_name as nama, count(*) as n
      from (select distinct e.period_id, e.class_code from public.enrollments e join public.periods p on p.id = e.period_id
              where p.status = 'aktif' and v_hari between p.start_date and p.end_date) k
      cross join lateral private.grade_columns(k.period_id, k.class_code) c
      cross join lateral unnest(c.editors) ed
      join public.enrollments e on e.period_id = k.period_id and e.class_code = k.class_code
       and (e.stopped_on is null or c.graded_on < e.stopped_on)
      where c.opens_on <= v_hari and c.graded_on between v_hari - 4 and v_hari
        and not exists (select 1 from public.grades g where g.enrollment_id = e.id and g.kind = c.kind
                          and g.graded_on = c.graded_on and g.subject = c.subject)
      group by 1, 2, 3) x
  join public.profiles t on t.id = x.tutor_id and t.is_active and t.role = 'tutor'
  group by t.id, t.full_name
  on conflict (dedupe_key) do nothing;
end $$;

revoke execute on function public.get_grade_recap(uuid), private.enqueue_grade_reminders() from public, anon, authenticated, service_role;
grant execute on function public.get_grade_recap(uuid) to authenticated;

-- Jumat 16.00 WITA (08.00 UTC), diulang dua kali untuk berjaga. Terpisah dari antrean kelas supaya galat di sini tidak mengganggunya.
select cron.schedule('ott-nilai', '0,15,30 8 * * 5', 'select private.enqueue_grade_reminders()');
