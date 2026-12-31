// PG-009 Periode dan Jadwal. Tanpa parameter: daftar periode. Dengan ?periode=id: susunan jadwalnya.
import { jagaHalaman } from '../auth.js';
import { pasangPitaOffline } from '../ui/kerangka.js';
import { halamanDaftar } from './jadwal-daftar.js';
import { halamanSusun } from './jadwal-susun.js';

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const id = new URLSearchParams(location.search).get('periode');
await (id ? halamanSusun(profil, id) : halamanDaftar(profil));
