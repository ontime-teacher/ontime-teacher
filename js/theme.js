// Dimuat sebagai skrip biasa di <head> agar halaman tidak berkedip putih saat mode gelap.
(() => {
  const KUNCI = 'ontime-teacher-theme';
  const gelap = matchMedia('(prefers-color-scheme: dark)');
  const baca = () => { try { return localStorage.getItem(KUNCI); } catch { return null; } };
  const terapkan = () => {
    const p = baca();
    document.documentElement.dataset.tema = p === 'gelap' || p === 'terang' ? p : gelap.matches ? 'gelap' : 'terang';
  };
  terapkan();
  gelap.addEventListener('change', terapkan);
  window.temaOnTime = {
    pilihan: () => baca() ?? 'perangkat',
    ubah(p) {
      try { p === 'perangkat' ? localStorage.removeItem(KUNCI) : localStorage.setItem(KUNCI, p); } catch { /* penyimpanan diblokir */ }
      terapkan();
    },
  };
})();
