// Skrip biasa setelah gambar logo: logo yang terakhir dikenal dipasang sebelum halaman tampil, supaya tidak berkedip.
(() => {
  const KUNCI = 'ontime-teacher-logo';
  const baca = () => { try { return JSON.parse(localStorage.getItem(KUNCI)) ?? {}; } catch { return {}; } };
  const asal = new Map();

  function pasang() {
    const { logo } = baca();
    const sah = typeof logo === 'string' && /^data:image\/(png|webp);base64,/.test(logo);
    for (const el of document.querySelectorAll('img[data-logo], link[rel=icon]')) {
      const sifat = el.tagName === 'LINK' ? 'href' : 'src';
      if (!asal.has(el)) asal.set(el, el.getAttribute(sifat));
      el.setAttribute(sifat, sah ? logo : asal.get(el));
      if (sifat === 'src') el.classList.toggle('logo-kustom', sah);
    }
  }

  window.logoOnTime = {
    baca,
    /** data: { logo, versi, dicek } */
    simpan(data) { try { localStorage.setItem(KUNCI, JSON.stringify(data)); } catch { /* penyimpanan diblokir */ } pasang(); },
  };
  addEventListener('storage', (e) => { if (e.key === KUNCI) pasang(); });
  pasang();
})();
