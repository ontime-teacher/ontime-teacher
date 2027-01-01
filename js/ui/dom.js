/** Membuat elemen dengan isi teks. Data pengguna tidak pernah disisipkan sebagai HTML. */
export function buat(tag, kelas, teks) {
  const el = document.createElement(tag);
  if (kelas) el.className = kelas;
  if (teks !== undefined) el.textContent = teks;
  return el;
}

const IKON = {
  Ubah: 'ubah', 'Ubah gedung': 'ubah', Hapus: 'hapus', Salin: 'salin', Nonaktifkan: 'daya', Aktifkan: 'daya', 'Reset password': 'kunci', 'Tambah ruangan': 'tambah',
  QR: 'qr', 'Cetak semua QR': 'cetak', 'Kembalikan ke Draf': 'tarik', 'Akhiri lebih awal': 'akhiri', Pulihkan: 'tarik', 'Ganti tutor': 'ganti', 'Perbaiki status': 'koreksi',
  Batalkan: 'batal', 'Tarik pengajuan': 'tarik', Setujui: 'setuju', Tolak: 'tutup', 'Pilih pengganti': 'ganti', 'Buka jadwal': 'jadwal', 'Lihat jadwal': 'lihat', 'Ajukan koreksi': 'koreksi', 'Lihat foto': 'lihat',
  Berhenti: 'batal', 'Ikut lagi': 'tarik',
};
// Cukup ikon di komputer karena artinya umum dikenal; tindakan lain selalu bertulisan supaya tidak salah tekan
const CUKUP_IKON = new Set(['Ubah', 'Salin']);
export const kelasIkon = (nama) => (IKON[nama] ? ` berikon ikon-${IKON[nama]}${CUKUP_IKON.has(nama) ? ' cukup-ikon' : ''}` : '');

/** Tombol kecil di dalam daftar; label lengkapnya menyebut objeknya untuk pembaca layar. */
export function tombolAksi(nama, objek, kerja) {
  const b = buat('button', `tombol tombol-kecil${kelasIkon(nama)}`, nama);
  b.type = 'button';
  b.title = nama;
  b.setAttribute('aria-label', `${nama}: ${objek}`);
  b.addEventListener('click', () => kerja(b));
  return b;
}

/** Baris tabel dari pasangan [label, isi]; label dipakai saat tabel menjadi kartu di HP. */
export function barisTabel(sel) {
  const tr = buat('tr');
  for (const [label, ...isi] of sel) {
    const td = buat('td');
    td.dataset.label = label;
    td.append(...isi);
    tr.append(td);
  }
  return tr;
}
