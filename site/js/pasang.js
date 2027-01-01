// Tombol "Pasang aplikasi" di halaman masuk. Skrip biasa, karena tawaran pasang dari Chrome bisa datang sebelum modul siap.
// Android: memakai tawaran Chrome, atau petunjuk bila tidak ada. iPhone: Apple hanya mengizinkan lewat tombol Bagikan.
(() => {
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);
  const tombol = document.getElementById('pasang');
  const kotak = document.getElementById('dialog-pasang');
  const sudahTerpasang = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (sudahTerpasang || !(iphone || android)) return;

  let tawaran = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); tawaran = e; });
  window.addEventListener('appinstalled', () => {
    if (kotak.open) kotak.close();
    tombol.hidden = true;
    document.getElementById('terpasang').hidden = false;
  });
  for (const el of kotak.querySelectorAll('[data-untuk]')) el.hidden = el.dataset.untuk !== (iphone ? 'iphone' : 'android');
  document.getElementById('tutup-pasang').addEventListener('click', () => kotak.close());
  tombol.addEventListener('click', () => {
    if (!tawaran) return kotak.showModal();
    tawaran.prompt();
    tawaran = null; // hanya bisa dipakai sekali; berikutnya memakai petunjuk
  });
  tombol.hidden = false;
})();
