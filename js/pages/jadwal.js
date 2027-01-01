// PG-009 Periode dan Jadwal. Tanpa parameter: daftar periode. Dengan ?periode=id: susunan jadwalnya.
import { jagaHalaman } from '../auth.js?v=61f2d4b';
import { pasangPitaOffline } from '../ui/kerangka.js?v=61f2d4b';
import { halamanDaftar } from './jadwal-daftar.js?v=61f2d4b';
import { halamanSusun } from './jadwal-susun.js?v=61f2d4b';

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const id = new URLSearchParams(location.search).get('periode');
await (id ? halamanSusun(profil, id) : halamanDaftar(profil));
