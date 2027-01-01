// PG-009 Periode dan Jadwal. Tanpa parameter: daftar periode. Dengan ?periode=id: susunan jadwalnya.
import { jagaHalaman } from '../auth.js?v=8c1f2d8';
import { pasangPitaOffline } from '../ui/kerangka.js?v=8c1f2d8';
import { halamanDaftar } from './jadwal-daftar.js?v=8c1f2d8';
import { halamanSusun } from './jadwal-susun.js?v=8c1f2d8';

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const id = new URLSearchParams(location.search).get('periode');
await (id ? halamanSusun(profil, id) : halamanDaftar(profil));
