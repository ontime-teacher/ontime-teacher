// PG-009 Periode dan Jadwal. Tanpa parameter: daftar periode. Dengan ?periode=id: susunan jadwalnya.
import { jagaHalaman } from '../auth.js?v=ced62ec';
import { pasangPitaOffline } from '../ui/kerangka.js?v=ced62ec';
import { halamanDaftar } from './jadwal-daftar.js?v=ced62ec';
import { halamanSusun } from './jadwal-susun.js?v=ced62ec';

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const id = new URLSearchParams(location.search).get('periode');
await (id ? halamanSusun(profil, id) : halamanDaftar(profil));
