/** Membuat elemen dengan isi teks. Data pengguna tidak pernah disisipkan sebagai HTML. */
export function buat(tag, kelas, teks) {
  const el = document.createElement(tag);
  if (kelas) el.className = kelas;
  if (teks !== undefined) el.textContent = teks;
  return el;
}

/** Tombol kecil di dalam daftar; label lengkapnya menyebut objeknya untuk pembaca layar. */
export function tombolAksi(nama, objek, kerja) {
  const b = buat('button', 'tombol tombol-kecil', nama);
  b.type = 'button';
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
