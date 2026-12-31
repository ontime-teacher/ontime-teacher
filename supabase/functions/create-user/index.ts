import { buatPengguna } from '../_shared/akun.ts';
import { domainAkun, mulai } from '../_shared/mulai.ts';

mulai('create-user', buatPengguna(domainAkun()));
