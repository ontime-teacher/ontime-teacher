/** Meminta konfirmasi untuk tindakan berisiko. Mengembalikan true hanya bila tombol lanjut ditekan. */
export function konfirmasi({ judul, teks, lanjut }) {
  const d = document.getElementById('dialog-konfirmasi');
  d.querySelector('h2').textContent = judul;
  d.querySelector('p').textContent = teks;
  d.querySelector('[value=lanjut]').textContent = lanjut;
  d.returnValue = '';
  d.showModal();
  return new Promise((selesai) => {
    d.addEventListener('close', () => selesai(d.returnValue === 'lanjut'), { once: true });
  });
}
