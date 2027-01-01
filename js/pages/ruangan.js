// PG-012 Gedung dan Ruangan
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=ced62ec';
import { getRoomQr, listBuildings, regenerateRoomQr, saveBuilding, saveRoom } from '../services/buildings.js?v=ced62ec';
import { hapusBaris, listUnused } from '../services/tabel.js?v=ced62ec';
import { alamatPeta, ambilLokasi, bacaIsianTitik } from '../lib/geolocation.js?v=ced62ec';
import { gambarQr } from '../lib/qr.js?v=ced62ec';
import { konfirmasi } from '../ui/dialog.js?v=ced62ec';
import { buat, tombolAksi } from '../ui/dom.js?v=ced62ec';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=ced62ec';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=ced62ec';

const $ = (id) => document.getElementById(id);

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });

let bolehHapus = new Set(); // id gedung dan ruangan yang belum pernah dipakai
const nonaktif = () => buat('span', 'label', 'Nonaktif');

function kartuGedung(g) {
  const kartu = buat('section', 'kartu');
  const judul = buat('div', 'judul-baris');
  judul.append(buat('h2', '', g.name));
  if (!g.is_active) judul.append(nonaktif());

  const lokasi = buat('p', 'kecil');
  if (g.latitude === null) {
    lokasi.className = 'pesan kecil';
    lokasi.textContent = 'Titik lokasi belum diisi. Ruangan di gedung ini belum bisa dipakai di jadwal.';
  } else {
    const peta = buat('a', '', 'Lihat titik di peta');
    peta.href = alamatPeta({ lat: g.latitude, lng: g.longitude });
    peta.target = '_blank';
    peta.rel = 'noopener noreferrer';
    lokasi.append(`Radius absen ${g.radius_m} meter. `, peta);
  }

  const aksi = buat('div', 'aksi');
  aksi.append(tombolAksi('Ubah gedung', g.name, () => bukaGedung(g)));
  if (g.is_active) aksi.append(tombolAksi('Tambah ruangan', g.name, () => bukaRuangan(g)));
  const aktif = g.rooms.filter((r) => r.is_active);
  if (aktif.length > 1) aksi.append(tombolAksi('Cetak semua QR', g.name, (b) => cetakSemua(g, aktif, b)));
  aksi.append(tombolAksi(g.is_active ? 'Nonaktifkan' : 'Aktifkan', g.name, (b) => ubahAktif('gedung', g, b)));
  if (bolehHapus.has(g.id)) aksi.append(tombolAksi('Hapus', g.name, (b) => hapus('gedung', g, b)));

  const daftar = buat('ul', 'baris-daftar');
  for (const r of g.rooms) {
    const li = buat('li');
    const nama = buat('span', 'nama-baris', r.name);
    if (!r.is_active) nama.append(' ', nonaktif());
    const aksiRuang = buat('div', 'aksi');
    if (r.is_active) aksiRuang.append(tombolAksi('QR', r.name, (b) => bukaQr(g, r, b)));
    aksiRuang.append(
      tombolAksi('Ubah', r.name, () => bukaRuangan(g, r)),
      tombolAksi(r.is_active ? 'Nonaktifkan' : 'Aktifkan', r.name, (b) => ubahAktif('ruangan', r, b)),
    );
    if (bolehHapus.has(r.id)) aksiRuang.append(tombolAksi('Hapus', r.name, (b) => hapus('ruangan', r, b)));
    li.append(nama, aksiRuang);
    daftar.append(li);
  }
  kartu.append(judul, lokasi, aksi, g.rooms.length ? daftar : buat('p', 'redup', 'Belum ada ruangan.'));
  return kartu;
}

async function muat() {
  $('gagal').hidden = true;
  $('daftar').setAttribute('aria-busy', 'true');
  const [hasil, ...kosong] = await Promise.all([listBuildings({ includeInactive: $('tampil-nonaktif').checked }), listUnused('buildings'), listUnused('rooms')]);
  $('daftar').setAttribute('aria-busy', 'false');
  if (!hasil.ok) {
    $('gagal-teks').textContent = hasil.error.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(hasil.error, profil);
  }
  bolehHapus = new Set(kosong.flatMap((h) => (h.ok ? [...h.data] : []))); // gagal dicek: tombol Hapus tidak tampil
  $('daftar').replaceChildren(...hasil.data.map(kartuGedung));
  $('kosong').hidden = hasil.data.length > 0;
}

async function gagalAksi(hasil) {
  toast(hasil.error.message, false);
  await periksaAksesUlang(hasil.error, profil);
}

async function ubahAktif(jenis, x, tombol) {
  const aktifkan = !x.is_active;
  if (!aktifkan && !(await konfirmasi({
    judul: `Nonaktifkan ${x.name}?`,
    teks: `${jenis === 'gedung' ? 'Gedung' : 'Ruangan'} ini tidak bisa dipilih lagi untuk jadwal baru. Riwayatnya tetap tersimpan.`,
    lanjut: 'Nonaktifkan',
  }))) return;
  const simpan = jenis === 'gedung' ? saveBuilding : saveRoom;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => simpan(x.id, { is_active: aktifkan }));
  if (!hasil.ok) return gagalAksi(hasil);
  toast(`${x.name} ${aktifkan ? 'diaktifkan' : 'dinonaktifkan'}`);
  muat();
}

async function hapus(jenis, x, tombol) {
  if (!(await konfirmasi({
    judul: `Hapus ${x.name}?`,
    teks: `${jenis === 'gedung' ? 'Gedung' : 'Ruangan'} ini belum pernah dipakai di jadwal. Setelah dihapus tidak bisa dikembalikan${jenis === 'gedung' ? '' : ', dan QR-nya tidak berlaku lagi'}.`,
    lanjut: 'Hapus',
  }))) return;
  const hasil = await selamaMengirim(tombol, 'Menghapus...', () => hapusBaris(jenis === 'gedung' ? 'buildings' : 'rooms', x.id));
  if (!hasil.ok) await gagalAksi(hasil);
  else toast(`${x.name} dihapus`);
  muat();
}

/** Menghubungkan dialog formulir: periksa isian, kirim, lalu tampilkan hasilnya. */
function pasangForm(nama, siapkan) {
  const dialog = $(`dialog-${nama}`);
  const form = $(`form-${nama}`);
  const pesan = form.querySelector('.pesan-gagal');
  form.querySelector('[data-batal]').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tombol = form.querySelector('[type=submit]');
    if (tombol.disabled) return;
    pesanForm(pesan);
    const { salah, kirim } = siapkan(form.elements);
    if (tampilkanSalah(form, salah)) return;
    const hasil = await selamaMengirim(tombol, 'Menyimpan...', kirim);
    if (!hasil.ok) {
      if (hasil.error.code === 'DUPLICATE') tampilkanSalah(form, { [form.dataset.nama]: 'Nama ini sudah dipakai.' });
      else pesanForm(pesan, hasil.error.message);
      return periksaAksesUlang(hasil.error, profil);
    }
    dialog.close();
    toast('Data tersimpan');
    muat();
  });
  return () => {
    form.reset();
    tampilkanSalah(form, {});
    pesanForm(pesan);
    dialog.showModal();
    return form.elements;
  };
}

// ----- Gedung -----
let gedung = null;
const tampilGedung = pasangForm('gedung', (el) => {
  const nama = el['nama-gedung'].value.trim();
  const { titik, salah: salahTitik } = el.titik.value.trim() ? bacaIsianTitik(el.titik.value) : { titik: { lat: null, lng: null } };
  const radius = Number(el.radius.value);
  const salah = {};
  if (nama.length < 2) salah['nama-gedung'] = 'Nama minimal 2 karakter.';
  if (salahTitik) salah.titik = salahTitik;
  if (!Number.isInteger(radius) || radius < 20 || radius > 1000) salah.radius = 'Isi angka bulat 20 sampai 1000.';
  const id = gedung?.id;
  return { salah, kirim: () => saveBuilding(id, { name: nama, latitude: titik.lat, longitude: titik.lng, radius_m: radius }) };
});

/** Tautan pemeriksa mengikuti isian, sehingga titik bisa dicek sebelum disimpan. */
function perbaruiCekTitik() {
  const { titik } = bacaIsianTitik($('titik').value);
  $('cek-titik').hidden = !titik;
  if (titik) $('cek-titik').href = alamatPeta(titik);
}
$('titik').addEventListener('input', () => {
  $('info-lokasi').textContent = '';
  // Tautan Google Maps langsung diganti angkanya agar terlihat apa yang akan disimpan
  if (/^\s*https?:/i.test($('titik').value)) {
    const { titik } = bacaIsianTitik($('titik').value);
    if (titik) $('titik').value = `${titik.lat.toFixed(6)}, ${titik.lng.toFixed(6)}`;
  }
  perbaruiCekTitik();
});

function bukaGedung(g = null) {
  gedung = g;
  const el = tampilGedung();
  $('judul-gedung').textContent = g ? `Ubah ${g.name}` : 'Tambah gedung';
  $('info-lokasi').textContent = '';
  perbaruiCekTitik();
  if (!g) return;
  el['nama-gedung'].value = g.name;
  el.titik.value = g.latitude === null ? '' : `${g.latitude.toFixed(6)}, ${g.longitude.toFixed(6)}`;
  el.radius.value = g.radius_m;
  perbaruiCekTitik();
}

$('lokasi-saya').addEventListener('click', async () => {
  $('info-lokasi').textContent = '';
  const l = await selamaMengirim($('lokasi-saya'), 'Mencari lokasi...', () => ambilLokasi());
  if (l.gagal) {
    $('info-lokasi').textContent = l.gagal === 'ditolak'
      ? 'Izin lokasi ditolak. Izinkan lokasi di pengaturan browser, atau salin titiknya dari Google Maps.'
      : 'Lokasi tidak terbaca. Coba lagi di dekat jendela, atau salin titiknya dari Google Maps.';
    return;
  }
  $('titik').value = `${l.lat.toFixed(6)}, ${l.lng.toFixed(6)}`;
  perbaruiCekTitik();
  $('info-lokasi').textContent = l.akurasi > 50
    ? `Ketelitiannya hanya sekitar ${l.akurasi} meter. Lebih baik ulangi dengan HP di gedung itu, atau salin titik dari Google Maps.`
    : `Ketelitian sekitar ${l.akurasi} meter.`;
});

// ----- Ruangan -----
let ruangan = null;
const tampilRuangan = pasangForm('ruangan', (el) => {
  const nama = el['nama-ruangan'].value.trim();
  const { g, r } = ruangan;
  return {
    salah: nama ? {} : { 'nama-ruangan': 'Isi nama ruangan.' },
    kirim: () => saveRoom(r?.id, r ? { name: nama } : { building_id: g.id, name: nama }),
  };
});

function bukaRuangan(g, r = null) {
  ruangan = { g, r };
  const el = tampilRuangan();
  $('judul-ruangan').textContent = r ? `Ubah ${r.name}` : `Tambah ruangan di ${g.name}`;
  if (r) el['nama-ruangan'].value = r.name;
}

// ----- QR -----
let qr = null; // { g, r, code } yang sedang tampil

function lembarQr({ g, r, code }) {
  const lembar = buat('section', 'lembar');
  lembar.append(buat('h1', '', r.name), buat('p', '', g.name), gambarQr(code, `QR absen ${r.name}, ${g.name}`),
    buat('p', '', 'Buka OnTime Teacher, tekan Absen Sekarang, lalu pindai'));
  return lembar;
}

function tampilkanQr() {
  $('judul-qr').textContent = `${qr.r.name}, ${qr.g.name}`;
  $('gambar-qr').replaceChildren(gambarQr(qr.code, `QR absen ${qr.r.name}, ${qr.g.name}`));
}

async function bukaQr(g, r, tombol) {
  const hasil = await selamaMengirim(tombol, 'Memuat...', () => getRoomQr(r.id));
  if (!hasil.ok) return gagalAksi(hasil);
  qr = { g, r, code: hasil.data.code };
  $('info-qr').hidden = true;
  tampilkanQr();
  $('dialog-qr').showModal();
}

// Isi cetakan sengaja tidak dikosongkan setelah mencetak: sebagian browser HP memberi tanda selesai terlalu cepat.
function cetak(lembar) {
  $('cetak').replaceChildren(...lembar.map(lembarQr));
  window.print();
}

async function cetakSemua(g, daftar, tombol) {
  const hasil = await selamaMengirim(tombol, 'Menyiapkan...', () => Promise.all(daftar.map((r) => getRoomQr(r.id))));
  const salah = hasil.find((h) => !h.ok);
  if (salah) return gagalAksi(salah);
  cetak(hasil.map((h, i) => ({ g, r: daftar[i], code: h.data.code })));
}

$('cetak-qr').addEventListener('click', () => cetak([qr]));
$('dialog-qr').addEventListener('close', () => { $('gambar-qr').replaceChildren(); qr = null; });
$('ganti-qr').addEventListener('click', async () => {
  const { g, r } = qr;
  if (!(await konfirmasi({
    judul: `Buat ulang QR ${r.name}?`,
    teks: 'QR yang sudah ditempel langsung tidak berlaku. Tutor tidak bisa absen di ruangan ini sampai QR baru ditempel.',
    lanjut: 'Buat ulang QR',
  }))) return;
  const hasil = await selamaMengirim($('ganti-qr'), 'Membuat...', async () => {
    const ganti = await regenerateRoomQr(r.id);
    return ganti.ok ? getRoomQr(r.id) : ganti;
  });
  if (!hasil.ok) {
    // Di dalam dialog, karena toast tertutup oleh dialog. Kodenya mungkin sudah terganti.
    pesanForm($('info-qr'), `${hasil.error.message} Tutup lalu buka lagi QR ini sebelum mencetak.`);
    return periksaAksesUlang(hasil.error, profil);
  }
  qr = { g, r, code: hasil.data.code };
  $('cetak').replaceChildren(); // jangan sampai QR lama tercetak lagi
  tampilkanQr();
  pesanForm($('info-qr'), 'QR baru sudah berlaku. Cetak, lalu ganti yang lama di ruangan.');
});

$('tambah').addEventListener('click', () => bukaGedung());
$('tampil-nonaktif').addEventListener('change', muat);
$('ulang').addEventListener('click', muat);
await muat();
