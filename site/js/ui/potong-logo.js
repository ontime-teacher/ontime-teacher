// Mengatur logo di dalam bingkai: geser (jari, mouse, tombol panah), perbesar (penggeser, cubit), dan bentuk bingkai.
const UKURAN = { persegi: [320, 320], lebar: [640, 320] };
const BATAS_LOGO = 390_000; // karakter; batas database 400.000
export const ZOOM_MAKS = 6;

/** kanvas: tempat mengatur. saatUbah dipanggil setiap kali gambar berubah. */
export function pengaturLogo(kanvas, saatUbah) {
  let sumber = null, bentuk = 'lebar', zoom = 1, x = 0, y = 0; // x, y: jarak titik tengah gambar dari tengah bingkai
  const jari = new Map();
  const skala = () => zoom * Math.min(kanvas.width / sumber.width, kanvas.height / sumber.height);

  function lukis(tujuan, perkecil = 1) {
    const k = tujuan.getContext('2d'), s = skala() * perkecil;
    k.clearRect(0, 0, tujuan.width, tujuan.height);
    k.imageSmoothingQuality = 'high';
    k.drawImage(sumber, tujuan.width / 2 + x * perkecil - sumber.width * s / 2, tujuan.height / 2 + y * perkecil - sumber.height * s / 2, sumber.width * s, sumber.height * s);
  }
  function terapkan() {
    if (!sumber) return;
    // Gambar yang lebih kecil dari bingkai tetap di dalam; yang lebih besar tetap menutupi bingkai
    const bx = Math.abs(sumber.width * skala() - kanvas.width) / 2, by = Math.abs(sumber.height * skala() - kanvas.height) / 2;
    x = Math.max(-bx, Math.min(bx, x));
    y = Math.max(-by, Math.min(by, y));
    lukis(kanvas);
    saatUbah();
  }
  function perbesar(nilai) {
    const baru = Math.max(1, Math.min(ZOOM_MAKS, nilai));
    x *= baru / zoom;
    y *= baru / zoom;
    zoom = baru;
    terapkan();
  }
  const geser = (dx, dy) => { x += dx; y += dy; terapkan(); };
  const jarak = () => { const [a, b] = [...jari.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

  kanvas.addEventListener('pointerdown', (e) => {
    kanvas.setPointerCapture(e.pointerId);
    jari.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  kanvas.addEventListener('pointermove', (e) => {
    const lama = jari.get(e.pointerId);
    if (!lama || !sumber) return;
    const awal = jari.size === 2 ? jarak() : 0;
    jari.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (awal) return perbesar(zoom * jarak() / awal);
    const rasio = kanvas.width / kanvas.getBoundingClientRect().width;
    geser((e.clientX - lama.x) * rasio, (e.clientY - lama.y) * rasio);
  });
  for (const n of ['pointerup', 'pointercancel']) kanvas.addEventListener(n, (e) => jari.delete(e.pointerId));
  kanvas.addEventListener('keydown', (e) => {
    const arah = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
    if (!arah) return;
    e.preventDefault();
    geser(...arah);
  });

  const atur = {
    get bentuk() { return bentuk; },
    get zoom() { return zoom; },
    perbesar,
    pilihBentuk(b) {
      bentuk = b;
      [kanvas.width, kanvas.height] = UKURAN[b];
      zoom = 1; x = 0; y = 0;
      terapkan();
    },
    muat(gambar) {
      sumber = gambar;
      if (gambar) atur.pilihBentuk(gambar.width / gambar.height > 1.3 ? 'lebar' : 'persegi');
    },
    pratinjau: () => kanvas.toDataURL('image/png'),
    /** Data URL yang pasti muat di database, atau null. */
    hasil() {
      for (const perkecil of [1, 0.6, 0.35]) {
        const k = document.createElement('canvas');
        k.width = Math.round(kanvas.width * perkecil);
        k.height = Math.round(kanvas.height * perkecil);
        lukis(k, perkecil);
        const logo = k.toDataURL('image/png');
        if (logo.length <= BATAS_LOGO) return logo;
      }
      return null;
    },
  };
  return atur;
}
