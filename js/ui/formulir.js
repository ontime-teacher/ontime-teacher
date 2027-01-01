// Menampilkan error per kolom dan mengunci tombol selama mengirim.
export function tampilkanSalah(form, salah) {
  let pertama = null;
  for (const wadah of form.querySelectorAll('[data-salah]')) {
    const masukan = form.elements[wadah.dataset.salah];
    const pesan = salah[wadah.dataset.salah] ?? '';
    wadah.textContent = pesan;
    masukan.setAttribute('aria-invalid', String(Boolean(pesan)));
    if (pesan) pertama ??= masukan;
  }
  pertama?.focus();
  return Boolean(pertama);
}

export function pesanForm(elemen, teks = '') {
  elemen.textContent = teks;
  elemen.hidden = !teks;
}

export async function selamaMengirim(tombol, teks, kerja) {
  const asal = tombol.textContent;
  tombol.disabled = true;
  tombol.textContent = teks;
  tombol.classList.add('mengirim');
  try { return await kerja(); } finally {
    tombol.disabled = false;
    tombol.textContent = asal;
    tombol.classList.remove('mengirim');
  }
}

export function pasangTampilkanPassword(centang, ...masukan) {
  centang.addEventListener('change', () => {
    for (const m of masukan) m.type = centang.checked ? 'text' : 'password';
  });
}
