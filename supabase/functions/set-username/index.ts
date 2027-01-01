import { gantiUsername } from '../_shared/akun.ts';
import { domainAkun, mulai } from '../_shared/mulai.ts';

mulai('set-username', gantiUsername(domainAkun()));
