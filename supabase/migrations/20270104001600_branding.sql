-- Logo aplikasi. Boleh dibaca tanpa login karena tampil di halaman masuk. logo kosong: ikon jam bawaan.
create table public.branding (
  id smallint primary key default 1,
  logo text,
  updated_at timestamptz not null default now(),
  constraint branding_single check (id = 1),
  -- Hanya gambar titik (bukan SVG), paling besar sekitar 300 KB
  constraint branding_logo check (char_length(logo) <= 400000 and logo ~ '^data:image/(png|webp);base64,[A-Za-z0-9+/]+={0,2}$')
);
insert into public.branding (id) values (1);

alter table public.branding enable row level security;
revoke all on public.branding from public, anon, authenticated, service_role;
grant select on public.branding to anon, authenticated;
create policy branding_select on public.branding for select to anon, authenticated using (true);

-- Satu-satunya jalan mengubah. Isi gambar tidak ikut ditulis ke riwayat perubahan.
create function public.set_logo(p_logo text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_staff();
  v_old text;
  v_time timestamptz;
begin
  select logo into v_old from public.branding where id = 1 for update;
  insert into public.branding as b (id, logo, updated_at) values (1, p_logo, clock_timestamp())
    on conflict (id) do update set logo = excluded.logo, updated_at = excluded.updated_at
    returning updated_at into v_time;
  if v_old is distinct from p_logo then
    insert into public.audit_logs (actor_id, action, entity, entity_id, old_value, new_value)
    values (v_actor, 'update', 'branding', '1',
      jsonb_build_object('logo', case when v_old is null then 'Ikon jam' else 'Logo sebelumnya' end),
      jsonb_build_object('logo', case when p_logo is null then 'Ikon jam' else 'Logo baru' end));
  end if;
  return v_time;
end $$;
revoke execute on function public.set_logo(text) from public, anon, authenticated, service_role;
grant execute on function public.set_logo(text) to authenticated;
