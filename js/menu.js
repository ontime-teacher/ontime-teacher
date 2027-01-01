// Skrip biasa tepat setelah kepala halaman: menu digambar sebelum profil dimuat, supaya tidak berkedip saat pindah halaman.
// Peran yang diingat hanya untuk tampilan. Hak akses tetap diperiksa auth.js dan database.
(() => {
  const KUNCI = 'ontime-teacher-menu';
  const MENU = {
    tutor: [['beranda', 'Beranda'], ['riwayat', 'Riwayat'], ['pengajuan', 'Pengajuan'], ['akun', 'Akun']],
    staff_akademik: [['dasbor', 'Dasbor'], ['pemeriksaan', 'Pemeriksaan'], ['sesi', 'Sesi Harian'], ['jadwal', 'Jadwal'], ['curhat', 'Curhat'], ['rekap', 'Rekap'],
      ['pengguna', 'Pengguna'], ['ruangan', 'Ruangan'], ['pengaturan', 'Pengaturan'], ['log', 'Log'], ['akun', 'Akun']],
  };
  const menu = document.getElementById('menu');
  const simpan = (kerja) => { try { return kerja(sessionStorage); } catch { return null; } };
  let peranKini = null, tombol = null;

  /** Menu Staff: menu samping di desktop, menu lipat di layar kecil. */
  function pasangLipat() {
    tombol = document.createElement('button');
    tombol.type = 'button';
    tombol.className = 'tombol tombol-menu';
    tombol.textContent = 'Menu';
    tombol.setAttribute('aria-controls', 'menu');
    const atur = (buka) => {
      tombol.setAttribute('aria-expanded', String(buka));
      menu.classList.toggle('terbuka', buka);
    };
    atur(false);
    tombol.addEventListener('click', () => atur(tombol.getAttribute('aria-expanded') !== 'true'));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && tombol?.getAttribute('aria-expanded') === 'true') { atur(false); tombol.focus(); }
    });
    menu.before(tombol);
  }

  function pasang(peran) {
    simpan((s) => s.setItem(KUNCI, peran));
    if (!menu || peran === peranKini) return;
    sembunyikan();
    peranKini = peran;
    const kini = location.pathname.split('/').pop();
    const staf = peran === 'staff_akademik';
    menu.className = `menu ${staf ? 'menu-staf' : 'menu-tutor'}`;
    menu.replaceChildren(...MENU[peran].map(([nama, teks]) => {
      const a = document.createElement('a');
      a.href = `./${nama}.html`;
      a.className = `ke-${nama}`;
      a.textContent = teks;
      if (`${nama}.html` === kini) a.setAttribute('aria-current', 'page');
      // Halaman mulai diambil saat tautan disentuh, sebelum benar-benar ditekan
      a.addEventListener('pointerenter', () => {
        const l = document.createElement('link');
        l.rel = 'prefetch';
        l.href = a.href;
        document.head.append(l);
      }, { once: true });
      return a;
    }));
    menu.hidden = false;
    document.body.classList.toggle('staf', staf);
    if (staf) pasangLipat();
  }

  function sembunyikan() {
    peranKini = null;
    tombol?.remove();
    tombol = null;
    document.body.classList.remove('staf');
    if (menu) menu.hidden = true;
  }

  window.menuOnTime = { pasang, lupakan() { simpan((s) => s.removeItem(KUNCI)); sembunyikan(); } };
  const diingat = simpan((s) => s.getItem(KUNCI));
  if (Object.hasOwn(MENU, diingat ?? '')) pasang(diingat);
})();
