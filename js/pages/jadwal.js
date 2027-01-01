// PG-009 Periode dan Jadwal. Tanpa parameter: daftar periode. Dengan ?periode=id: susunan jadwalnya.
import { jagaHalaman } from '../auth.js?v=b1cbb3e';
import { pasangPitaOffline } from '../ui/kerangka.js?v=b1cbb3e';
import { halamanDaftar } from './jadwal-daftar.js?v=b1cbb3e';
import { halamanSusun } from './jadwal-susun.js?v=b1cbb3e';

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const id = new URLSearchParams(location.search).get('periode');
await (id ? halamanSusun(profil, id) : halamanDaftar(profil));
