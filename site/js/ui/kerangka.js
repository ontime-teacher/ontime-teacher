// Menu, pita offline, kondisi memuat, dan toast. Tidak mengenal Supabase.
const $ = (id) => document.getElementById(id);
const KUNCI_TOAST = 'ontime-teacher-toast';

export function pasangKerangka(profil) {
  if (profil.must_change_password || !profil.privacy_ack_at) window.menuOnTime.lupakan();
  else window.menuOnTime.pasang(profil.role);
  $('memuat').hidden = true;
  $('konten').hidden = false;
  document.documentElement.dataset.baru = '';
  setTimeout(() => delete document.documentElement.dataset.baru, 1500);
  try {
    const titipan = sessionStorage.getItem(KUNCI_TOAST);
    sessionStorage.removeItem(KUNCI_TOAST);
    if (titipan) toast(titipan);
  } catch { /* penyimpanan diblokir */ }
}

/** Menampilkan kegagalan memuat halaman. Tidak pernah selesai, sehingga kode halaman berhenti. */
export function tampilkanGagal(pesan, bisaUlang = true) {
  const kotak = document.createElement('div');
  kotak.className = 'kartu satu-kolom';
  kotak.setAttribute('role', 'alert');
  const p = document.createElement('p');
  p.textContent = pesan;
  kotak.append(p);
  if (bisaUlang) {
    const b = document.createElement('button');
    b.className = 'tombol tombol-utama';
    b.textContent = 'Coba Lagi';
    b.addEventListener('click', () => location.reload());
    kotak.append(b);
  }
  $('memuat').replaceChildren(kotak);
  $('memuat').className = '';
  return new Promise(() => {});
}

/** Pemberitahuan singkat. berhasil=false untuk kegagalan, yang tampil lebih lama. */
export function toast(pesan, berhasil = true) {
  const wadah = $('toast');
  const isi = document.createElement('div');
  isi.className = `toast-isi${berhasil ? '' : ' toast-gagal'}`;
  const teks = document.createElement('span');
  teks.textContent = pesan;
  const tutup = document.createElement('button');
  tutup.type = 'button';
  tutup.className = 'toast-tutup';
  tutup.setAttribute('aria-label', 'Hilangkan pemberitahuan');
  const pergi = () => { isi.classList.add('toast-pergi'); setTimeout(() => isi.remove(), 180); };
  tutup.addEventListener('click', pergi);
  isi.append(teks, tutup);
  wadah.replaceChildren(isi);
  if (wadah.showPopover) { // dibuka ulang agar berada di atas dialog yang sedang terbuka
    wadah.popover = 'manual';
    if (wadah.matches(':popover-open')) wadah.hidePopover();
    wadah.showPopover();
  }
  clearTimeout(toast.jeda);
  toast.jeda = setTimeout(pergi, berhasil ? 5000 : 8000);
}

/** Toast yang baru tampil di halaman berikutnya. */
export function titipToast(pesan) {
  try { sessionStorage.setItem(KUNCI_TOAST, pesan); } catch { /* penyimpanan diblokir */ }
}

export function pasangPitaOffline() {
  const perbarui = () => {
    $('offline').hidden = navigator.onLine;
    document.documentElement.toggleAttribute('data-offline', !navigator.onLine);
  };
  // Isian tetap ada; hanya pengirimannya yang ditahan. Dialog konfirmasi tidak mengirim apa pun.
  document.addEventListener('submit', (e) => {
    if (navigator.onLine || e.target.method === 'dialog') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    toast('Tidak ada koneksi. Isian Anda tetap ada, kirim lagi setelah tersambung.', false);
  }, true);
  addEventListener('online', perbarui);
  addEventListener('offline', perbarui);
  perbarui();
}
