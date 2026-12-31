import { Galat } from './jenis.ts';

// Aturan username dan nomor sama dengan site/js/lib/ dan constraint di database.
export const normalkanUsername = (teks: string) => teks.trim().replace(/\s+/g, ' ').toLowerCase();

export const usernameSah = (teks: string) => {
  const u = normalkanUsername(teks);
  return u.length >= 3 && u.length <= 30 && /^[a-z0-9]+((\. |\.| )[a-z0-9]+)*$/.test(u);
};

export const alamatInternal = (teks: string, domain: string) =>
  `${normalkanUsername(teks).replaceAll(' ', '_')}@${domain}`;

export const normalkanNomor = (teks: string) =>
  teks.replace(/[\s().-]/g, '').replace(/^\+62/, '62').replace(/^0/, '62');

export const nomorSah = (nomor: string) => /^62[0-9]{8,13}$/.test(nomor);

export const teks = (nilai: unknown) => (typeof nilai === 'string' ? nilai : '');

export function idPengguna(nilai: unknown): string {
  const id = teks(nilai);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new Galat('VALIDATION');
  return id;
}

/** 12 karakter acak tanpa yang mirip (0/O, 1/l/I), selalu memuat huruf besar, huruf kecil, dan angka. */
export function passwordAcak(): string {
  const HURUF = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const batas = 256 - (256 % HURUF.length); // buang sisa agar peluang tiap karakter sama
  for (;;) {
    let hasil = '';
    while (hasil.length < 12) {
      for (const b of crypto.getRandomValues(new Uint8Array(24))) {
        if (b < batas && hasil.length < 12) hasil += HURUF[b % HURUF.length];
      }
    }
    if (/[A-Z]/.test(hasil) && /[a-z]/.test(hasil) && /[0-9]/.test(hasil)) return hasil;
  }
}
