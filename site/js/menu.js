// Skrip biasa tepat setelah kepala halaman: menu digambar sebelum profil dimuat, supaya tidak berkedip saat pindah halaman.
// Peran yang diingat hanya untuk tampilan. Hak akses tetap diperiksa auth.js dan database.
(() => {
  const KUNCI = 'ontime-teacher-menu', KUNCI_NAMA = 'ontime-teacher-nama', KUNCI_BUKA = 'ontime-teacher-submenu', KUNCI_GULIR = 'ontime-teacher-gulir';
  const KUNCI_RINGKAS = 'ontime-teacher-samping', KUNCI_PERIODE = 'ontime-teacher-periode';
  // Satu tautan: ke (halaman), teks, ikon; q = [nama parameter, nilai yang cocok...], nilai pertama dipakai pada tautan.
  const TUTOR = [
    { ke: 'beranda', teks: 'Beranda' }, { ke: 'riwayat', teks: 'Riwayat' },
    { ke: 'nilai', teks: 'Nilai' }, { ke: 'pengajuan', teks: 'Pengajuan' }, { ke: 'akun', teks: 'Akun' },
  ];
  const STAF = [
    { isi: [{ ke: 'dasbor', teks: 'Dashboard' }] },
    { judul: 'Absensi', isi: [
      { teks: 'Absensi', ikon: 'hadir', sub: [
        { ke: 'sesi', teks: 'Sesi Harian' },
        { ke: 'pemeriksaan', teks: 'Pemeriksaan Absen', q: ['tab', 'absen'] },
        { ke: 'pemeriksaan', teks: 'Izin dan Koreksi', ikon: 'koreksi', q: ['tab', 'koreksi', 'izin'] },
        { ke: 'rekap', teks: 'Rekap' },
      ] },
    ] },
    { judul: 'Akademik', isi: [
      { teks: 'Jadwal', ikon: 'jadwal', sub: [
        { ke: 'jadwal', teks: 'Periode dan Jadwal', ikon: 'program' },
        { ke: 'curhat', teks: 'Curhat Tutor' },
      ] },
      { teks: 'Siswa', ikon: 'siswa', sub: [
        { ke: 'siswa', teks: 'Data Siswa', ikon: 'pengguna' },
        { ke: 'nilai', teks: 'Input Nilai' },
        { ke: 'rekap-nilai', teks: 'Rekap Nilai', ikon: 'rekap' },
      ] },
    ] },
    { judul: 'Data', isi: [{ ke: 'pengguna', teks: 'Pengguna' }, { ke: 'ruangan', teks: 'Gedung dan Ruangan' }] },
    { judul: 'Sistem', isi: [
      { teks: 'Pengaturan', ikon: 'pengaturan', sub: [
        { ke: 'pengaturan', teks: 'Aturan Absen', ikon: 'aturan', q: ['bagian', 'aturan'] },
        { ke: 'pengaturan', teks: 'Jam Pelajaran', ikon: 'jam', q: ['bagian', 'jam'] },
        { ke: 'pengaturan', teks: 'Program', ikon: 'program', q: ['bagian', 'program'] },
        { ke: 'pengaturan', teks: 'Logo', ikon: 'gambar', q: ['bagian', 'logo'] },
      ] },
      { teks: 'Log', ikon: 'log', sub: [
        { ke: 'log', teks: 'WhatsApp', ikon: 'wa', q: ['tab', 'whatsapp'] },
        { ke: 'log', teks: 'Perubahan Data', ikon: 'perubahan', q: ['tab', 'perubahan'] },
      ] },
    ] },
  ];

  const akar = document.documentElement;
  const menu = document.getElementById('menu');
  const kepala = document.querySelector('.kepala');
  const lebar = matchMedia('(min-width: 1024px)');
  const coba = (kerja) => { try { return kerja(); } catch { return null; } }; // penyimpanan bisa diblokir
  const ingat = (k, v) => coba(() => sessionStorage.setItem(k, v));
  const baca = (k) => coba(() => sessionStorage.getItem(k));
  const buat = (tag, kelas, teks) => {
    const e = document.createElement(tag);
    if (kelas) e.className = kelas;
    if (teks) e.textContent = teks;
    return e;
  };
  const kini = location.pathname.split('/').pop();
  const cari = new URLSearchParams(location.search);
  let peranKini = null, bingkai = [], lepas = null, isiAkun = null;

  /** Tautan halaman ini. Bila nilai parameternya tidak dikenal, dipakai tautan pertama untuk halaman yang sama. */
  function tautanKini(semua) {
    const sama = semua.filter((t) => `${t.ke}.html` === kini);
    return sama.find((t) => !t.q || t.q.slice(1).includes(cari.get(t.q[0]))) ?? sama[0];
  }

  function tautan(t, aktif) {
    const a = buat('a', `ke-${t.ikon ?? t.ke}`);
    a.append(buat('span', 'menu-teks', t.teks));
    a.href = `./${t.ke}.html${t.q ? `?${t.q[0]}=${t.q[1]}` : ''}`;
    if (t === aktif) a.setAttribute('aria-current', 'page');
    // Halaman mulai diambil saat tautan disentuh, sebelum benar-benar ditekan
    a.addEventListener('pointerenter', () => {
      const l = document.createElement('link');
      l.rel = 'prefetch';
      l.href = a.href;
      document.head.append(l);
    }, { once: true });
    return a;
  }

  /** Gerakan menu dinyalakan saat pertama ditekan, supaya menu tidak ikut bergerak ketika halaman baru dibuka. */
  function gerakkan() {
    document.body.classList.add('gerak');
    void kepala.offsetWidth;
  }
  const ringkas = () => lebar.matches && akar.dataset.samping === 'ringkas';
  function aturRingkas(ya) {
    gerakkan();
    if (ya) akar.dataset.samping = 'ringkas'; else delete akar.dataset.samping;
    coba(() => (ya ? localStorage.setItem(KUNCI_RINGKAS, 'ringkas') : localStorage.removeItem(KUNCI_RINGKAS)));
  }

  function kelompok(g, aktif, terbuka) {
    const wadah = buat('div', 'menu-kelompok'), tombol = buat('button', `menu-induk ke-${g.ikon}`), lipat = buat('div', 'submenu'), isi = buat('div', 'submenu-isi');
    const punyaAktif = g.sub.includes(aktif);
    tombol.type = 'button';
    tombol.append(buat('span', 'menu-teks', g.teks));
    lipat.id = `submenu-${g.ikon}`;
    tombol.setAttribute('aria-controls', lipat.id);
    if (punyaAktif) wadah.classList.add('berisi-aktif');
    const atur = (buka) => {
      tombol.setAttribute('aria-expanded', String(buka));
      wadah.classList.toggle('terbuka', buka);
    };
    atur(punyaAktif || terbuka.has(g.ikon));
    tombol.addEventListener('click', () => {
      // Saat menu samping hanya ikon, submenu butuh tempat: menunya dilebarkan dulu
      if (ringkas()) { aturRingkas(false); perbaruiTombol(); atur(true); } else atur(tombol.getAttribute('aria-expanded') !== 'true');
      wadah.classList.contains('terbuka') ? terbuka.add(g.ikon) : terbuka.delete(g.ikon);
      ingat(KUNCI_BUKA, [...terbuka].join(','));
    });
    isi.append(...g.sub.map((t) => tautan(t, aktif)));
    lipat.append(isi);
    wadah.append(tombol, lipat);
    return wadah;
  }

  let perbaruiTombol = () => {};

  /** Bar atas, penunjuk lokasi, dan laci menu. Hanya untuk Staff. */
  function pasangBingkai(aktif) {
    const henti = new AbortController(), opsi = { signal: henti.signal };
    lepas = () => henti.abort();

    const bar = buat('div', 'bar-atas'), garis = buat('button', 'tombol-ikon tombol-garis'), tutup = buat('button', 'tombol-ikon tutup-laci'), tirai = buat('div', 'tirai');
    garis.type = tutup.type = 'button';
    garis.setAttribute('aria-label', 'Menu');
    garis.setAttribute('aria-controls', 'menu');
    tutup.setAttribute('aria-label', 'Tutup menu');

    const laci = (buka) => {
      if (document.body.classList.contains('laci-buka') === buka) return;
      gerakkan();
      document.body.classList.toggle('laci-buka', buka);
      const utama = document.querySelector('main');
      if (utama) utama.inert = buka;
      bar.inert = buka;
      perbaruiTombol();
      (buka ? tutup : garis).focus();
    };
    perbaruiTombol = () => garis.setAttribute('aria-expanded', String(lebar.matches ? !ringkas() : document.body.classList.contains('laci-buka')));
    garis.addEventListener('click', () => {
      if (lebar.matches) { aturRingkas(!ringkas()); perbaruiTombol(); } else laci(true);
    });
    tutup.addEventListener('click', () => laci(false));
    tirai.addEventListener('click', () => laci(false));
    lebar.addEventListener('change', () => { laci(false); perbaruiTombol(); }, opsi);

    const akun = buat('div', 'akun'), tombolAkun = buat('button', 'tombol-akun'), inisial = buat('span', 'inisial'), nama = buat('span', 'akun-nama'), daftar = buat('div', 'akun-daftar');
    inisial.setAttribute('aria-hidden', 'true');
    tombolAkun.type = 'button';
    tombolAkun.append(inisial, nama);
    daftar.id = 'akun-daftar';
    daftar.hidden = true;
    tombolAkun.setAttribute('aria-controls', 'akun-daftar');
    const keAkun = tautan({ ke: 'akun', teks: 'Akun' }, null), keluar = buat('button', 'ke-keluar');
    if (kini === 'akun.html') keAkun.setAttribute('aria-current', 'page');
    keluar.type = 'button';
    keluar.append(buat('span', '', 'Keluar'));
    keluar.disabled = true;
    daftar.append(keAkun, keluar);
    akun.append(tombolAkun, daftar);
    const aturAkun = (buka) => { daftar.hidden = !buka; tombolAkun.setAttribute('aria-expanded', String(buka)); };
    aturAkun(false);
    tombolAkun.addEventListener('click', () => aturAkun(daftar.hidden));
    document.addEventListener('click', (e) => { if (!akun.contains(e.target)) aturAkun(false); }, opsi);
    akun.addEventListener('focusout', (e) => { if (e.relatedTarget && !akun.contains(e.relatedTarget)) aturAkun(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!daftar.hidden) { aturAkun(false); tombolAkun.focus(); } else laci(false);
    }, opsi);

    isiAkun = (teks, kerja) => {
      nama.textContent = teks || 'Akun';
      inisial.textContent = (teks || 'A').trim()[0].toUpperCase();
      tombolAkun.setAttribute('aria-label', `Akun saya${teks ? `: ${teks}` : ''}`);
      if (!kerja) return;
      keluar.disabled = false;
      keluar.onclick = () => { keluar.disabled = true; kerja(); };
    };
    isiAkun(baca(KUNCI_NAMA));

    bar.append(garis, buat('span', 'bar-nama', 'OnTime Teacher'), akun);

    const remah = buat('nav', 'remah');
    remah.setAttribute('aria-label', 'Lokasi halaman');
    const induk = STAF.flatMap((b) => b.isi).find((g) => g.sub?.includes(aktif));
    const sini = aktif?.teks ?? (kini === 'akun.html' ? 'Akun' : '');
    if (sini && sini !== 'Dashboard') {
      const pulang = buat('a', '', 'Dashboard');
      pulang.href = './dasbor.html';
      remah.append(pulang);
      if (induk) remah.append(buat('span', '', induk.teks));
    }
    const ujung = buat('span', 'remah-ujung', sini);
    ujung.setAttribute('aria-current', 'page');
    remah.append(ujung);

    kepala.append(tutup);
    kepala.after(tirai, bar, remah);
    bingkai = [tirai, bar, remah, tutup];
    perbaruiTombol();

    addEventListener('pagehide', () => ingat(KUNCI_GULIR, kepala.scrollTop), opsi);
  }

  function pasang(peran) {
    ingat(KUNCI, peran);
    if (!menu || peran === peranKini) return;
    sembunyikan();
    peranKini = peran;
    const staf = peran === 'staff_akademik';
    menu.className = `menu ${staf ? 'menu-staf' : 'menu-tutor'}`;
    if (!staf) menu.replaceChildren(...TUTOR.map((t) => tautan(t, tautanKini(TUTOR))));
    else {
      if (coba(() => localStorage.getItem(KUNCI_RINGKAS)) === 'ringkas') akar.dataset.samping = 'ringkas';
      const aktif = tautanKini(STAF.flatMap((b) => b.isi.flatMap((t) => t.sub ?? t)));
      const terbuka = new Set((baca(KUNCI_BUKA) ?? '').split(',').filter(Boolean));
      menu.replaceChildren(...STAF.map((b) => {
        const bagian = buat('div', 'menu-bagian');
        if (b.judul) {
          bagian.setAttribute('role', 'group');
          bagian.setAttribute('aria-label', `Bagian ${b.judul}`);
          bagian.append(buat('p', 'menu-judul', b.judul));
        }
        bagian.append(...b.isi.map((t) => (t.sub ? kelompok(t, aktif, terbuka) : tautan(t, aktif))));
        return bagian;
      }));
      for (const t of menu.querySelectorAll('.menu-bagian > a, .menu-induk')) t.title = t.textContent;
      document.body.classList.add('staf');
      pasangBingkai(aktif);
    }
    menu.hidden = false;
    if (staf) pulihkanGulir();
  }

  /** Posisi gulir menu samping tetap saat pindah halaman. Dipanggil setelah menu tampil, karena menu tersembunyi tidak bisa digulir. */
  function pulihkanGulir() {
    kepala.scrollTop = Number(baca(KUNCI_GULIR)) || 0;
    const aktif = menu.querySelector('[aria-current]')?.getBoundingClientRect();
    if (!aktif) return;
    if (aktif.bottom > innerHeight - 16) kepala.scrollTop += aktif.bottom - innerHeight + 16;
    else if (aktif.top < 16) kepala.scrollTop += aktif.top - 16;
  }

  function sembunyikan() {
    peranKini = null;
    lepas?.();
    lepas = isiAkun = null;
    for (const e of bingkai) e.remove();
    bingkai = [];
    delete akar.dataset.samping;
    document.body.classList.remove('staf', 'laci-buka', 'gerak');
    if (menu) menu.hidden = true;
  }

  window.menuOnTime = {
    pasang,
    /** Nama dan tindakan keluar untuk tombol akun di bar atas. */
    akun(nama, keluar) { ingat(KUNCI_NAMA, nama); isiAkun?.(nama, keluar); },
    lupakan() {
      for (const k of [KUNCI, KUNCI_NAMA, KUNCI_BUKA, KUNCI_GULIR, KUNCI_PERIODE]) coba(() => sessionStorage.removeItem(k));
      sembunyikan();
    },
  };
  const diingat = baca(KUNCI);
  if (diingat === 'tutor' || diingat === 'staff_akademik') pasang(diingat);
})();
