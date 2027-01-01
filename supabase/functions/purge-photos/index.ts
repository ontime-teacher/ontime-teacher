import { bersihkanFoto } from '../_shared/foto.ts';
import { mulaiCron } from '../_shared/mulai.ts';

mulaiCron('purge-photos', (layanan) => bersihkanFoto(layanan));
