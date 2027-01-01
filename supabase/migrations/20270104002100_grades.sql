-- Nilai siswa. Satu baris = satu nilai: harian (per pertemuan), ujian (per pekan), atau awal (Senin pertama PIM).
-- Kolom yang bisa diisi tidak disimpan, tetapi dihitung dari sesi kelas, sehingga selalu mengikuti jadwal.

create table public.grades (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments(id) on delete cascade,
  subject text not null, -- private.name_key dari mata pelajaran; ujian Speaking 1 dan 2 sama-sama "speaking"
  kind text not null,
  graded_on date not null, -- tanggal pertemuan; untuk ujian selalu Jumat pekan itu
  score smallint not null,
  filled_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint grades_kind check (kind in ('harian', 'ujian', 'awal')),
  constraint grades_score check (score between 0 and 100),
  constraint grades_uq unique (enrollment_id, subject, kind, graded_on)
);
create index grades_filled_by_idx on public.grades (filled_by);

create trigger grades_updated before update on public.grades for each row execute function private.set_updated_at();
-- Pengisian pertama tidak masuk Log karena jumlahnya ribuan per periode; siapa dan kapan sudah ada di barisnya
create trigger grades_audit after update or delete on public.grades
  for each row when (pg_trigger_depth() = 0) execute function private.audit_row();

-- Speaking 1 dan Speaking 2 memakai satu ujian bersama
create function private.exam_subject(p_subject text) returns text
language sql immutable set search_path = '' as $$
  select case when p_subject ~ '^speaking( [0-9]+)?$' then 'speaking' else p_subject end
$$;

-- Semua kolom nilai satu kelas. editors = tutor yang mengisi:
--   harian: yang bertugas pada sesi itu, termasuk pengganti
--   ujian : tutor asli mata pelajarannya; Speaking pekan ganjil oleh Speaking 1, pekan genap oleh Speaking 2
--   awal  : tutor asli pada pertemuan pertama pekan itu. Dicatat saja, tidak masuk rata-rata
create function private.grade_columns(p_period_id uuid, p_class_code text)
returns table (subject text, subject_name text, kind text, graded_on date, week integer, opens_on date, editors uuid[])
language sql stable security definer set search_path = '' as $$
  with p as (
    select id, program, start_date,
           start_date + case when extract(isodow from start_date) >= 5 then 8 else 1 end - extract(isodow from start_date)::int as senin
      from public.periods where id = p_period_id),
  s as (
    select private.name_key(x.subject) as k, x.subject as nama, x.session_date as tgl, x.starts_at, l.program as jenis,
           x.assigned_tutor_id as bertugas, x.original_tutor_id as asli, (x.session_date - p.senin) / 7 + 1 as pekan
      from public.class_sessions x
      join p on p.id = x.period_id
      join public.lesson_slots l on l.id = x.slot_id
      where x.class_code = p_class_code and not x.is_cancelled),
  n as (select k, (array_agg(nama order by starts_at desc))[1] as nama from s group by k)
  select s.k, n.nama, 'harian', s.tgl, s.pekan, s.tgl, array_agg(distinct s.bertugas)
    from s join n on n.k = s.k group by s.k, n.nama, s.tgl, s.pekan
  union all
  select u.k, initcap(u.k), 'ujian', p.senin + (u.pekan - 1) * 7 + 4, u.pekan, u.buka, array[u.asli]
    from p cross join (
      select distinct on (private.exam_subject(s.k), s.pekan) private.exam_subject(s.k) as k, s.pekan, s.asli,
             max(s.tgl) over (partition by private.exam_subject(s.k), s.pekan) as buka
        from s
        order by private.exam_subject(s.k), s.pekan,
                 (s.k = 'speaking ' || case when s.pekan % 2 = 1 then 1 else 2 end) desc, s.starts_at desc) u
  union all
  select a.k, n.nama, 'awal', p.senin, 1, p.senin, array[a.asli]
    from p cross join (select distinct on (s.k) s.k, s.asli from s where s.pekan = 1 and s.jenis = 'intensive' order by s.k, s.starts_at) a
    join n on n.k = a.k
    where p.program = 'pim' and p.senin >= p.start_date
      and not exists (select 1 from s where s.k = a.k and s.tgl = p.senin)
$$;

-- Tutor: pernah ditugaskan di kelas dan mata pelajaran itu. Staff: semua.
create function private.can_see_grades(p_period_id uuid, p_class_code text, p_subject text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_staff() or (private.is_tutor() and exists (
    select 1 from public.class_sessions s
      where s.period_id = p_period_id and s.class_code = p_class_code and private.name_key(s.subject) = p_subject
        and not s.is_cancelled and (select auth.uid()) in (s.assigned_tutor_id, s.original_tutor_id)))
$$;

-- Tutor mengisi kolomnya sendiri sampai periode berakhir. Staff bisa memperbaiki kapan saja.
-- Tanggal yang belum tiba belum bisa diisi siapa pun.
create function private.can_fill_grade(p_period_id uuid, p_opens_on date, p_editors uuid[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_opens_on <= private.today_wita() and (private.is_staff() or (
    (select auth.uid()) = any (p_editors) and exists (
      select 1 from public.periods where id = p_period_id and status = 'aktif' and end_date >= private.today_wita())))
$$;

-- Kelas yang bisa dibuka di menu Nilai. Periode yang sudah berakhir lebih dari 4 bulan tidak ikut.
create function public.list_grade_classes()
returns table (period_id uuid, period_name text, start_date date, end_date date, status public.period_status,
  class_code text, subject text, subject_name text)
language plpgsql stable security definer set search_path = '' as $$
declare v_staff boolean := private.is_staff();
begin
  if not v_staff then perform private.require_tutor(); end if;
  return query
  select p.id, p.name, p.start_date, p.end_date, p.status, s.class_code, private.name_key(s.subject),
         (array_agg(s.subject order by s.starts_at desc))[1]
    from public.class_sessions s join public.periods p on p.id = s.period_id
    where not s.is_cancelled and s.class_code is not null and p.end_date >= private.today_wita() - 120
      and (v_staff or (select auth.uid()) in (s.assigned_tutor_id, s.original_tutor_id))
    group by p.id, s.class_code, private.name_key(s.subject)
    order by p.start_date desc, p.name, s.class_code, 7;
end $$;

-- { columns: [{kind, date, week, opens_on, can_fill}], students: [{id, full_name, stopped_on, scores: {"harian|2027-01-05": 75}, partner: {"1": 74}}] }
-- partner: rata-rata harian Speaking dari pasangannya (Speaking 1 atau 2) tiap pekan, sebab nilai pekannya digabung.
-- Nilai satu per satu milik tutor pasangannya tidak ikut dikirim.
create function public.get_grades(p_period_id uuid, p_class_code text, p_subject text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_exam text := private.exam_subject(p_subject);
begin
  if not private.can_see_grades(p_period_id, p_class_code, p_subject) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return (
    with c as materialized (select * from private.grade_columns(p_period_id, p_class_code)),
    e as (select x.id, t.full_name, x.stopped_on from public.enrollments x join public.students t on t.id = x.student_id
            where x.period_id = p_period_id and x.class_code = p_class_code),
    lain as (
      select r.id, r.week, round(avg(r.rata)) as rata from (
        select e.id, c.week, c.subject, round(avg(case when c.graded_on >= e.stopped_on then 0 else g.score end)) as rata
          from e cross join c
          left join public.grades g on g.enrollment_id = e.id and g.subject = c.subject and g.kind = 'harian' and g.graded_on = c.graded_on
          where c.kind = 'harian' and c.subject <> p_subject and private.exam_subject(c.subject) = v_exam
            and c.graded_on <= private.today_wita()
          group by e.id, c.week, c.subject) r
        where r.rata is not null group by r.id, r.week)
    select jsonb_build_object(
      'columns', (select coalesce(jsonb_agg(jsonb_build_object('kind', c.kind, 'date', c.graded_on, 'week', c.week, 'opens_on', c.opens_on,
          'can_fill', private.can_fill_grade(p_period_id, c.opens_on, c.editors)) order by c.graded_on), '[]')
        from c where c.subject = case when c.kind = 'ujian' then v_exam else p_subject end),
      'students', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'full_name', e.full_name, 'stopped_on', e.stopped_on,
          'scores', (select coalesce(jsonb_object_agg(g.kind || '|' || g.graded_on, g.score), '{}') from public.grades g
            where g.enrollment_id = e.id and g.subject = case when g.kind = 'ujian' then v_exam else p_subject end),
          'partner', (select coalesce(jsonb_object_agg(l.week, l.rata), '{}') from lain l where l.id = e.id)) order by lower(e.full_name), e.id), '[]')
        from e)));
end $$;

-- p_rows: [{"enrollment_id", "kind", "date", "score"}]; score null = dikosongkan. Semua masuk bersama atau semuanya batal.
create function public.save_grades(p_period_id uuid, p_class_code text, p_subject text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_exam text := private.exam_subject(p_subject);
  v_row record;
  v_subject text;
  v_n integer := 0;
begin
  if not private.can_see_grades(p_period_id, p_class_code, p_subject) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  -- Periode dan siswa dikunci supaya tidak diakhiri, pindah kelas, atau berhenti di tengah penyimpanan
  perform 1 from public.periods where id = p_period_id for share;
  perform 1 from public.enrollments where period_id = p_period_id and class_code = p_class_code order by id for share;
  for v_row in
    with c as materialized (select * from private.grade_columns(p_period_id, p_class_code))
    select x.*, e.id is not null and (e.stopped_on is null or x.date < e.stopped_on)
             and coalesce(private.can_fill_grade(p_period_id, c.opens_on, c.editors), false) as boleh
      from jsonb_to_recordset(p_rows) as x(enrollment_id uuid, kind text, date date, score smallint)
      left join public.enrollments e on e.id = x.enrollment_id and e.period_id = p_period_id and e.class_code = p_class_code
      left join c on c.kind = x.kind and c.graded_on = x.date and c.subject = case when x.kind = 'ujian' then v_exam else p_subject end
      order by x.enrollment_id, x.kind, x.date
  loop
    if not v_row.boleh then raise exception 'GRADE_LOCKED' using errcode = 'P0001'; end if;
    v_subject := case when v_row.kind = 'ujian' then v_exam else p_subject end;
    if v_row.score is null then
      delete from public.grades where enrollment_id = v_row.enrollment_id and subject = v_subject
        and kind = v_row.kind and graded_on = v_row.date;
    else
      insert into public.grades as g (enrollment_id, subject, kind, graded_on, score, filled_by)
        values (v_row.enrollment_id, v_subject, v_row.kind, v_row.date, v_row.score, auth.uid())
        on conflict (enrollment_id, subject, kind, graded_on)
          do update set score = excluded.score, filled_by = excluded.filled_by where g.score <> excluded.score;
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Dibaca Log Perubahan Data, supaya menyebut nama siswa dan bukan kode
create view public.grade_details with (security_invoker = true) as
select g.id, g.subject, g.kind, g.graded_on, g.score, e.class_code, s.full_name
  from public.grades g join public.enrollments e on e.id = g.enrollment_id join public.students s on s.id = e.student_id;

-- ===== Hak akses: dibaca langsung hanya oleh Staff. Tutor dan semua penyimpanan lewat fungsi. =====
alter table public.grades enable row level security;
revoke all on public.grades, public.grade_details from public, anon, authenticated, service_role;
grant select on public.grades, public.grade_details to authenticated;
create policy grades_select on public.grades for select to authenticated using ((select private.is_staff()));

revoke execute on function private.exam_subject(text), private.grade_columns(uuid, text), private.can_see_grades(uuid, text, text),
  private.can_fill_grade(uuid, date, uuid[]), public.list_grade_classes(), public.get_grades(uuid, text, text),
  public.save_grades(uuid, text, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.list_grade_classes(), public.get_grades(uuid, text, text),
  public.save_grades(uuid, text, text, jsonb) to authenticated;
