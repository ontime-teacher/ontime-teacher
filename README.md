# OnTime Teacher

Absensi dan pengingat kelas untuk tutor. HTML/CSS/JavaScript di GitHub Pages, backend Supabase.

Repo ini public. **Jangan** memasukkan data tutor, nomor WhatsApp, foto, QR asli, secret key, atau token.

## Menjalankan di komputer sendiri

1. `npm install`
2. `npm run mulai`, lalu buka http://localhost:5500/

Alamat lokal memakai proyek Supabase staging. Login baru berfungsi setelah migrasi dan Edge Function dipasang di sana.

| Perintah | Kegunaan |
| --- | --- |
| `npm run uji:db` | Memasang semua migrasi di PostgreSQL sementara (PGlite) dan menguji aturannya |
| `npm run uji:fungsi` | Menguji Edge Function akun dengan Auth tiruan dan database dari migrasi |
| `npm run uji:tipe` | Memeriksa tipe Edge Function dengan Deno (mengunduh Deno saat pertama kali) |
| `npm run uji:situs` | Menguji situs di Chrome dengan server Supabase tiruan |

Uji lokal tidak mewakili Auth, Storage, Vault, Cron, dan pg_net asli, versi PostgreSQL proyek, atau permintaan serentak. Semuanya tetap diuji di staging.

## Menerbitkan

Situs: https://muflihh222.github.io/ontime-teacher/ (sementara memakai Supabase staging)

1. Commit dan push `main`.
2. `npm run terbit` memeriksa pola rahasia, lalu mengirim isi folder `site/` saja ke branch `gh-pages`.

## Yang harus diingat

- CSP di setiap HTML memuat URL proyek staging. Tambahkan URL produksi bersama `PRODUKSI` di `config.js`.
- `site/js/vendor/supabase-js.js` adalah `@supabase/supabase-js` 2.121.0 yang digabung dengan esbuild.
- `site/js/vendor/write-excel-file.js` berasal dari `write-excel-file/universal-single-thread`, bukan versi `browser`, karena versi itu memakai worker yang ditolak CSP.
- Menu di `site/js/ui/kerangka.js` ditambah setiap kali satu halaman selesai.
- Rahasia Edge Function yang harus diisi: `AUTH_EMAIL_DOMAIN` (sama dengan di `config.js`) dan `ALLOWED_ORIGINS`. Kunci Supabase disediakan platform lewat `SUPABASE_SECRET_KEYS` dan `SUPABASE_PUBLISHABLE_KEYS`, nama kunci `default`.
- Rahasia `send-whatsapp`: `FONNTE_TOKEN`, `CRON_SECRET` (sama dengan `cron_secret` di Vault), dan `WA_HANYA_KE` berisi nomor `62...` dipisah koma. `WA_HANYA_KE` wajib diisi di staging agar nomor contoh milik orang lain tidak menerima pesan; kosongkan di produksi.
- Aturan username dan nomor ada di `site/js/lib/` dan `supabase/functions/_shared/validasi.ts`. Ubah keduanya bersamaan; ujinya membandingkan hasilnya.
