// Menu, pita offline, kondisi memuat, dan toast. Tidak mengenal Supabase.
// Menu hanya memuat halaman yang sudah dibuat; tambahkan bersama halamannya.
const MENU = {
  tutor: [['beranda.html', 'Beranda'], ['riwayat.html', 'Riwayat'], ['pengajuan.html', 'Pengajuan'], ['akun.html', 'Akun']],
  staff_akademik: [['dasbor.html', 'Dasbor'], ['pemeriksaan.html', 'Pemeriksaan'], ['sesi.html', 'Sesi Harian'], ['jadwal.html', 'Jadwal'],
    ['rekap.html', 'Rekap'], ['pengguna.html', 'Pengguna'],
    ['ruangan.html', 'Ruangan'], ['pengaturan.html', 'Pengaturan'], ['log.html', 'Log'], ['akun.html', 'Akun']],
};

const $ = (id) => document.getElementById(id);

/** Menu Staff: menu samping di desktop, menu lipat di layar kecil. */
function pasangMenuLipat(menu) {
  document.body.classList.add('staf');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tombol tombol-menu';
  b.textContent = 'Menu';
  b.setAttribute('aria-controls', 'menu');
  const atur = (buka) => {
    b.setAttribute('aria-expanded', String(buka));
    menu.classList.toggle('terbuka', buka);
  };
  atur(false);
  b.addEventListener('click', () => atur(b.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && b.getAttribute('aria-expanded') === 'true') { atur(false); b.focus(); }
  });
  menu.before(b);
}

export function pasangKerangka(profil) {
  const menu = $('menu');
  if (menu && !profil.must_change_password && profil.privacy_ack_at) {
    const kini = location.pathname.split('/').pop();
    const staf = profil.role === 'staff_akademik';
    menu.className = `menu ${staf ? 'menu-staf' : 'menu-tutor'}`;
    menu.replaceChildren(...MENU[profil.role].map(([file, nama]) => {
      const a = document.createElement('a');
      a.href = `./${file}`;
      a.textContent = nama;
      if (file === kini) a.setAttribute('aria-current', 'page');
      return a;
    }));
    menu.hidden = false;
    if (staf) pasangMenuLipat(menu);
  }
  $('memuat').hidden = true;
  $('konten').hidden = false;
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

export function toast(pesan) {
  $('toast').textContent = pesan;
  clearTimeout(toast.jeda);
  toast.jeda = setTimeout(() => { $('toast').textContent = ''; }, 5000);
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
    toast('Tidak ada koneksi. Isian Anda tetap ada, kirim lagi setelah tersambung.');
  }, true);
  addEventListener('online', perbarui);
  addEventListener('offline', perbarui);
  perbarui();
}
