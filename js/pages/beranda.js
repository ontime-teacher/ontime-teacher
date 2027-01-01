// PG-003 Beranda Tutor
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=79064ab';
import { listMySessions } from '../services/sessions.js?v=79064ab';
import { namaJam, namaKelas } from '../lib/jadwal.js?v=79064ab';
import { absenTerbuka, sesiTerdekat } from '../lib/sesi-tutor.js?v=79064ab';
import { STATUS_HADIR } from '../lib/status.js?v=79064ab';
import { hariIni, jamWita, tambahHari, tampilHari } from '../lib/tanggal.js?v=79064ab';
import { buat } from '../ui/dom.js?v=79064ab';
import { buatJam } from '../ui/jam.js?v=79064ab';
import { pasangPitaOffline } from '../ui/kerangka.js?v=79064ab';

const HARI_KE_DEPAN = 7;
const $ = (id) => document.getElementById(id);

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'tutor' });
$('sapaan').textContent = `Halo, ${profil.full_name}`;

const jam = buatJam();
$('terdekat-isi').append(jam.akar);
let sesi = null; // null: belum pernah berhasil dimuat
let dimuat = { tanggal: '', pada: 0 };

const waktu = (s) => `${jamWita(s.starts_at)}-${jamWita(s.ends_at)}`;
const tempat = (s) => `${s.room_name}, ${s.building_name}`;

function teksHitung(s, kini) {
  const mulai = Date.parse(s.starts_at) > kini;
  const menit = Math.ceil((Date.parse(mulai ? s.starts_at : s.ends_at) - kini) / 60_000);
  const lama = [Math.floor(menit / 60) && `${Math.floor(menit / 60)} jam`, menit % 60 && `${menit % 60} menit`].filter(Boolean).join(' ');
  return `${mulai ? 'Mulai' : 'Selesai'} ${lama} lagi`;
}

function gambarTerdekat(s, hari) {
  $('terdekat').hidden = !s;
  if (!s) return;
  const kini = Date.now();
  const nantiHari = s.session_date !== hari;
  $('terdekat-judul').textContent = Date.parse(s.starts_at) <= kini ? 'Kelas sedang berlangsung' : 'Kelas berikutnya';
  $('terdekat-hari').textContent = nantiHari ? tampilHari(s.session_date) : 'Hari ini';
  $('terdekat-jam').textContent = waktu(s);
  $('terdekat-mapel').textContent = namaKelas(s);
  $('terdekat-tempat').textContent = tempat(s);
  $('terdekat-ganti').hidden = !s.is_substitute;

  jam.atur(s);
  $('hitung').hidden = nantiHari;
  $('hitung').textContent = nantiHari ? '' : teksHitung(s, kini);

  const buka = absenTerbuka(s, kini);
  $('absen').disabled = !buka;
  $('absen').textContent = buka ? 'Absen Sekarang'
    : `Dibuka ${nantiHari ? `${tampilHari(s.session_date).split(',')[0]} ` : ''}pukul ${jamWita(s.opens_at)}`;
}

function barisSesi(s, hari, terdekat) {
  const li = buat('li', s === terdekat ? 'sesi-terdekat' : '');
  const isi = buat('div', 'tumpuk');
  isi.append(buat('strong', '', `${waktu(s)} ${namaKelas(s)}`), buat('span', 'kecil redup', tempat(s)),
    buat('span', 'kecil redup', namaJam({ program: s.program, name: s.slot_name })));
  if (s.is_substitute) isi.append(buat('span', 'kecil', 'Anda menggantikan tutor lain'));
  if (s.checked_in_at) {
    isi.append(buat('span', 'kecil', `Absen ${jamWita(s.checked_in_at)}${s.late_minutes ? `, terlambat ${s.late_minutes} menit` : ''}`));
  }
  const label = buat('div', 'aksi');
  const tanda = (kelas, teks) => label.append(buat('span', `label ${kelas}`, teks));
  if (s.is_cancelled) tanda('label-batal', 'Dibatalkan');
  else {
    if (s.is_replaced) tanda('', 'Digantikan');
    // "Belum Absen" hanya berguna untuk kelas hari ini yang memang harus diabsen
    if (s.status !== 'belum_absen' || (!s.is_replaced && s.session_date === hari)) tanda(`hadir-${s.status}`, STATUS_HADIR[s.status]);
    if (s.review_status === 'perlu_dicek') tanda('perlu-dicek', 'Sedang dicek');
  }
  if (s.is_cancelled || s.is_replaced) li.classList.add('redup');
  li.append(isi, label);
  return li;
}

function gambar() {
  if (!sesi) return;
  const hari = hariIni();
  const terdekat = sesiTerdekat(sesi);
  gambarTerdekat(terdekat, hari);
  $('tanggal-kini').textContent = tampilHari(hari);
  const kini = sesi.filter((s) => s.session_date === hari);
  $('hari-ini').replaceChildren(...kini.map((s) => barisSesi(s, hari, terdekat)));
  $('kosong').hidden = kini.length > 0;

  const nanti = Map.groupBy(sesi.filter((s) => s.session_date > hari), (s) => s.session_date);
  $('mendatang').replaceChildren(...[...nanti].map(([tanggal, daftar]) => {
    const bagian = buat('section', 'kelompok');
    const ul = buat('ul', 'baris-daftar');
    ul.append(...daftar.map((s) => barisSesi(s, hari, terdekat)));
    bagian.append(buat('h3', '', tampilHari(tanggal)), ul);
    return bagian;
  }));
  $('mendatang-kosong').hidden = nanti.size > 0;
  $('isi').hidden = false;
}

async function muat() {
  const hari = hariIni();
  $('gagal').hidden = true;
  $('ulang').disabled = true;
  const hasil = await listMySessions({ from: hari, to: tambahHari(hari, HARI_KE_DEPAN) });
  $('ulang').disabled = false;
  $('memuat-sesi').hidden = true;
  if (!hasil.ok) {
    $('gagal-teks').textContent = sesi ? `${hasil.error.message} Jadwal di bawah mungkin belum yang terbaru.` : hasil.error.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(hasil.error, profil);
  }
  sesi = hasil.data;
  dimuat = { tanggal: hari, pada: Date.now() };
  gambar();
}

// Tombol absen terbuka tepat waktu tanpa memuat ulang; jadwal diambil lagi saat halaman dibuka kembali
setInterval(() => (dimuat.tanggal && dimuat.tanggal !== hariIni() ? muat() : gambar()), 15_000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - dimuat.pada > 30_000) muat();
});
$('absen').addEventListener('click', () => location.assign('./absen.html'));
$('ulang').addEventListener('click', muat);
await muat();
