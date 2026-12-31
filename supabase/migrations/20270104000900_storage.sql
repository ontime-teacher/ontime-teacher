insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attendance-photos', 'attendance-photos', false, 307200, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 307200,
  allowed_mime_types = array['image/jpeg'];

create function private.can_upload_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid text := auth.uid()::text;
  v_part text[] := string_to_array(p_name, '/');
  v_id uuid;
begin
  if not private.is_tutor() or cardinality(v_part) <> 3 or v_part[1] <> v_uid
     or v_part[3] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
    return false;
  end if;
  v_id := left(v_part[3], 36)::uuid;
  if v_part[2] = 'selfie' then
    return exists (select 1 from public.attendance a
      where a.id = v_id and a.tutor_id = auth.uid()
        and a.selfie_path is null and a.selfie_due_at > now());
  end if;
  return v_part[2] = 'koreksi'
    and (select count(*) from storage.objects o
         where o.bucket_id = 'attendance-photos' and o.name like v_uid || '/koreksi/%'
           and o.created_at > now() - interval '1 day') < 20;
end $$;
revoke execute on function private.can_upload_photo(text) from public;
grant execute on function private.can_upload_photo(text) to authenticated;

create policy attendance_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'attendance-photos' and private.can_upload_photo(name));
create policy attendance_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'attendance-photos' and ((select private.is_staff())
    or ((select private.is_tutor()) and split_part(name, '/', 1) = (select auth.uid())::text)));
-- Tanpa policy UPDATE dan DELETE: file tidak dapat diganti atau dihapus dari browser.
