export type Profil = {
  id: string;
  username: string;
  role: 'tutor' | 'staff_akademik';
  is_active: boolean;
  must_change_password: boolean;
};

export type Pemanggil = { id: string; email: string; jwt: string; profil: Profil };

/** Semua hal yang menyentuh Supabase, dipisah agar aturan fungsi dapat diuji sendiri. */
export type Layanan = {
  pengguna(jwt: string): Promise<{ id: string; email: string } | null>;
  profil(id: string): Promise<Profil | null>;
  rpc(nama: string, isi: Record<string, unknown>): Promise<unknown>;
  buatAkun(email: string, password: string): Promise<string>;
  hapusAkun(id: string): Promise<void>;
  ubahEmail(id: string, email: string): Promise<void>;
  ubahPassword(id: string, password: string): Promise<void>;
  aturBlokir(id: string, blokir: boolean): Promise<void>;
  passwordBenar(email: string, password: string): Promise<boolean>;
  cabutSesiLain(jwt: string): Promise<void>;
  /** Mengembalikan path yang benar-benar terhapus. */
  hapusFoto(path: string[]): Promise<string[]>;
};

export type Aksi = (
  isi: Record<string, unknown>,
  pemanggil: Pemanggil,
  layanan: Layanan,
) => Promise<Record<string, unknown>>;

/** Kesalahan yang aman ditampilkan ke pengguna. */
export class Galat extends Error {
  code: string;
  fieldErrors: Record<string, string>;
  detail: Record<string, unknown>;
  constructor(code: string, fieldErrors: Record<string, string> = {}, detail: Record<string, unknown> = {}) {
    super(code);
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.detail = detail;
  }
}
