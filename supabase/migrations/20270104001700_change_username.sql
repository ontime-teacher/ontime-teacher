-- Staf mengganti username. Alamat login di Auth diubah Edge Function set-username setelah ini berhasil.
-- Mengembalikan username lama, agar bisa dipulihkan bila Auth gagal. Perubahannya tercatat di Log.
create function public.service_set_username(p_actor uuid, p_user_id uuid, p_username text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  perform private.assert_staff_actor(p_actor);
  select username into v_old from public.profiles where id = p_user_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  update public.profiles set username = btrim(p_username) where id = p_user_id;
  return v_old;
end $$;

revoke execute on function public.service_set_username(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.service_set_username(uuid, uuid, text) to service_role;
