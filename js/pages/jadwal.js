// PG-009 Periode dan Jadwal. Tanpa parameter: daftar periode. Dengan ?periode=id: susunan jadwalnya.
import { jagaHalaman } from '../auth.js?v=79064ab';
import { pasangPitaOffline } from '../ui/kerangka.js?v=79064ab';
import { halamanDaftar } from './jadwal-daftar.js?v=79064ab';
import { halamanSusun } from './jadwal-susun.js?v=79064ab';

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const id = new URLSearchParams(location.search).get('periode');
await (id ? halamanSusun(profil, id) : halamanDaftar(profil));
