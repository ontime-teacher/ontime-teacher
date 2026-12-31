-- Data fiktif untuk lokal dan staging. Jangan dijalankan di produksi.
insert into public.buildings (name, latitude, longitude, radius_m) values
  ('Gedung Contoh A', -5.100000, 119.500000, 100),
  ('Gedung Contoh B', -5.110000, 119.510000, 100)
on conflict (name) do nothing;
insert into public.rooms (building_id, name)
select b.id, v.room
  from (values ('Gedung Contoh A', 'Ruang 1'), ('Gedung Contoh A', 'Ruang 2'),
               ('Gedung Contoh B', 'Ruang 3')) as v(building, room)
  join public.buildings b on b.name = v.building
on conflict (building_id, name) do nothing;
