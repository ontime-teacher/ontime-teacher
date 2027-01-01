// API-011 sampai API-015
import { supabase } from '../supabase-client.js?v=61f2d4b';
import { berhasil, gagal } from '../errors.js?v=61f2d4b';
import { simpanBaris } from './tabel.js?v=61f2d4b';

export async function listBuildings({ includeInactive = false } = {}) {
  let q = supabase.from('buildings')
    .select('id, name, latitude, longitude, radius_m, is_active, rooms(id, name, is_active)');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error, status } = await q.order('name').order('id').limit(100);
  if (error) return gagal(error, status);
  const urut = new Intl.Collator('id', { numeric: true }); // Ruang 2 sebelum Ruang 10
  return berhasil(data.map((g) => ({
    ...g,
    rooms: g.rooms.filter((r) => includeInactive || r.is_active).sort((a, b) => urut.compare(a.name, b.name)),
  })));
}

export const saveBuilding = (id, isi) => simpanBaris('buildings', id, isi);
export const saveRoom = (id, isi) => simpanBaris('rooms', id, isi);

export async function getRoomQr(roomId) {
  const { data, error, status } = await supabase.from('room_qr_codes')
    .select('code, created_at').eq('room_id', roomId).maybeSingle();
  if (error) return gagal(error, status);
  return data ? berhasil(data) : gagal({ code: 'NOT_FOUND' });
}

export async function regenerateRoomQr(roomId) {
  const { error, status } = await supabase.rpc('regenerate_room_qr', { p_room_id: roomId });
  return error ? gagal(error, status) : berhasil();
}
