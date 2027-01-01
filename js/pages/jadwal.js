// PG-009 Periode dan Jadwal. Tanpa parameter: daftar periode. Dengan ?periode=id: susunan jadwalnya.
import { jagaHalaman } from '../auth.js?v=fb92953';
import { pasangPitaOffline } from '../ui/kerangka.js?v=fb92953';
import { halamanDaftar } from './jadwal-daftar.js?v=fb92953';
import { halamanSusun } from './jadwal-susun.js?v=fb92953';

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const id = new URLSearchParams(location.search).get('periode');
await (id ? halamanSusun(profil, id) : halamanDaftar(profil));
