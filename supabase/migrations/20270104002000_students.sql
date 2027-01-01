-- Data siswa. students = orangnya, enrollments = keikutsertaannya di satu kelas pada satu periode.
-- Siswa yang lanjut ke bulan berikutnya tetap satu baris di students, sehingga riwayatnya tersambung.
-- Nilai (tahap berikutnya) menempel pada enrollments, jadi ikut terbawa saat siswa pindah kelas.

create table public.students (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  gender text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint students_name_len check (char_length(btrim(full_name)) between 2 and 80),
  constraint students_gender check (gender in ('L', 'P'))
);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  period_id uuid not null references public.periods(id) on delete cascade,
  class_code text not null,
  pt_grammar smallint,
  pt_speaking smallint,
  stopped_on date, -- hari pertama siswa tidak ikut lagi; kosong = masih ikut
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enrollments_class_code_len check (char_length(class_code) between 1 and 20),
  constraint enrollments_pt_grammar check (pt_grammar between 0 and 100),
  constraint enrollments_pt_speaking check (pt_speaking between 0 and 100),
  constraint enrollments_uq unique (student_id, period_id, class_code)
);
create index enrollments_period_idx on public.enrollments (period_id, class_code);

-- "  Andi   SAPUTRA " dan "andi saputra" dianggap nama yang sama
create function private.name_key(p_name text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(btrim(p_name), '\s+', ' ', 'g'))
$$;
create index students_name_key_idx on public.students (private.name_key(full_name));

create function private.clean_student() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.full_name := regexp_replace(btrim(new.full_name), '\s+', ' ', 'g');
  return new;
end $$;
create trigger students_clean before insert or update on public.students
  for each row execute function private.clean_student();

create function private.guard_enrollment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.class_code := private.clean_class_code(new.class_code);
  if new.stopped_on is not null and not exists (
      select 1 from public.periods where id = new.period_id and new.stopped_on between start_date and end_date) then
    raise exception 'STOP_DATE_INVALID' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger enrollments_guard before insert or update on public.enrollments
  for each row execute function private.guard_enrollment();

-- Siswa yang tidak lagi terdaftar di periode mana pun ikut dihapus, sehingga datanya tidak tertinggal
create function private.drop_orphan_student() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.students s where s.id = old.student_id
    and not exists (select 1 from public.enrollments e where e.student_id = s.id);
  return null;
end $$;
create trigger enrollments_orphan after delete on public.enrollments
  for each row execute function private.drop_orphan_student();

-- Menghapus periode dari aplikasi tidak boleh ikut menghapus siswa diam-diam.
-- Pembersihan harian (data lebih dari 2 tahun) tetap boleh.
create function private.guard_period_students() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.skip_audit', true), '') <> 'on'
     and exists (select 1 from public.enrollments where period_id = old.id) then
    raise exception 'PERIOD_HAS_STUDENTS' using errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger periods_students_guard before delete on public.periods
  for each row execute function private.guard_period_students();

create trigger students_updated before update on public.students for each row execute function private.set_updated_at();
create trigger enrollments_updated before update on public.enrollments for each row execute function private.set_updated_at();
create trigger students_audit after insert or update or delete on public.students
  for each row execute function private.audit_row();
create trigger enrollments_audit after insert or update or delete on public.enrollments
  for each row execute function private.audit_row();

-- ===== Hak akses: hanya Staff Akademik. Menambah dan mengubah hanya lewat fungsi. =====
alter table public.students enable row level security;
alter table public.enrollments enable row level security;
revoke all on public.students, public.enrollments from public, anon, authenticated, service_role;
grant select on public.students to authenticated;
grant select, delete, update (stopped_on) on public.enrollments to authenticated;
create policy students_select on public.students for select to authenticated using ((select private.is_staff()));
create policy enrollments_staff on public.enrollments for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

-- Siswa lama yang namanya sama, beserta kelas terakhirnya. Dipakai untuk menawarkan "siswa lama".
create function public.find_students(p_names text[])
returns table (student_id uuid, full_name text, gender text, period_id uuid, period_name text, class_code text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return query
  select s.id, s.full_name, s.gender, x.period_id, x.name, x.class_code
    from public.students s
    join lateral (select e.period_id, p.name, e.class_code, p.start_date from public.enrollments e
                    join public.periods p on p.id = e.period_id
                    where e.student_id = s.id order by p.start_date desc, e.created_at desc limit 1) x on true
    where private.name_key(s.full_name) in (select private.name_key(n) from unnest(p_names) n)
    order by x.start_date desc, s.id;
end $$;

-- p_rows: [{"student_id": uuid|null, "full_name", "gender", "class_code", "pt_grammar", "pt_speaking"}]
-- Semua baris masuk bersama atau semuanya batal. Nama yang sama dalam satu kiriman dianggap orang yang sama,
-- misalnya siswa yang ikut PIM dan ISM sekaligus.
create function public.add_students(p_period_id uuid, p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
  v_id uuid;
  v_baru jsonb := '{}';
  v_n integer := 0;
begin
  perform private.require_staff();
  perform 1 from public.periods where id = p_period_id for share;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'VALIDATION' using errcode = 'P0001';
  end if;
  for v_row in select * from jsonb_to_recordset(p_rows)
      as x(student_id uuid, full_name text, gender text, class_code text, pt_grammar smallint, pt_speaking smallint) loop
    v_id := coalesce(v_row.student_id, (v_baru ->> private.name_key(v_row.full_name))::uuid);
    if v_id is null then
      insert into public.students (full_name, gender) values (v_row.full_name, v_row.gender) returning id into v_id;
      v_baru := v_baru || jsonb_build_object(private.name_key(v_row.full_name), v_id);
    else
      perform 1 from public.students where id = v_id for update;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
      update public.students set gender = v_row.gender where id = v_id and gender is null and v_row.gender is not null;
    end if;
    begin
      insert into public.enrollments (student_id, period_id, class_code, pt_grammar, pt_speaking)
        values (v_id, p_period_id, v_row.class_code, v_row.pt_grammar, v_row.pt_speaking);
    exception when unique_violation then
      raise exception 'STUDENT_EXISTS' using errcode = 'P0001', detail = jsonb_build_object('full_name', v_row.full_name)::text;
    end;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Mengubah data siswa dan kelasnya sekaligus. Mengganti kode kelas = pindah kelas.
create function public.update_enrollment(p_id uuid, p_full_name text, p_gender text, p_class_code text,
  p_pt_grammar smallint, p_pt_speaking smallint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_student uuid;
begin
  perform private.require_staff();
  begin
    update public.enrollments set class_code = p_class_code, pt_grammar = p_pt_grammar, pt_speaking = p_pt_speaking
      where id = p_id returning student_id into v_student;
  exception when unique_violation then
    raise exception 'STUDENT_EXISTS' using errcode = 'P0001', detail = jsonb_build_object('full_name', p_full_name)::text;
  end;
  if v_student is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  update public.students set full_name = p_full_name, gender = p_gender where id = v_student;
end $$;

revoke execute on function private.name_key(text), private.clean_student(), private.guard_enrollment(), private.drop_orphan_student(),
  private.guard_period_students(), public.find_students(text[]), public.add_students(uuid, jsonb),
  public.update_enrollment(uuid, text, text, text, smallint, smallint) from public, anon, authenticated, service_role;
grant execute on function public.find_students(text[]), public.add_students(uuid, jsonb),
  public.update_enrollment(uuid, text, text, text, smallint, smallint) to authenticated;
