// PG-009 Periode dan Jadwal. Tanpa parameter: daftar periode. Dengan ?periode=id: susunan jadwalnya.
import { jagaHalaman } from '../auth.js?v=e6dacdc';
import { pasangPitaOffline } from '../ui/kerangka.js?v=e6dacdc';
import { halamanDaftar } from './jadwal-daftar.js?v=e6dacdc';
import { halamanSusun } from './jadwal-susun.js?v=e6dacdc';

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const id = new URLSearchParams(location.search).get('periode');
await (id ? halamanSusun(profil, id) : halamanDaftar(profil));
