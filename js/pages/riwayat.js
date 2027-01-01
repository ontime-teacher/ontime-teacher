// PG-005 Riwayat Saya
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=8c1f2d8';
import { getMonthlyRecap } from '../services/recap.js?v=8c1f2d8';
import { listMySessions } from '../services/sessions.js?v=8c1f2d8';
import { getSettings } from '../services/settings.js?v=8c1f2d8';
import { namaKelas } from '../lib/jadwal.js?v=8c1f2d8';
import { bisaDikoreksi } from '../lib/sesi-tutor.js?v=8c1f2d8';
import { STATUS_HADIR, persen } from '../lib/status.js?v=8c1f2d8';
import { akhirBulan, hariIni, jamWita, tampilHari } from '../lib/tanggal.js?v=8c1f2d8';
import { pasangBulan } from '../ui/bulan.js?v=8c1f2d8';
import { buat } from '../ui/dom.js?v=8c1f2d8';
import { pasangPitaOffline } from '../ui/kerangka.js?v=8c1f2d8';

const $ = (id) => document.getElementById(id);
pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'tutor' });
let permintaan = 0;

function kartuAngka(nama, isi, kelas = '') {
  const d = buat('div', `angka ${kelas}`);
  d.append(buat('dt', '', nama), buat('dd', '', String(isi)));
  return d;
}

function barisSesi(s, hariKoreksi) {
  const li = buat('li');
  const waktu = `${jamWita(s.starts_at)}-${jamWita(s.ends_at)}`;
  const isi = buat('div', 'tumpuk');
  isi.append(buat('span', 'kecil redup', tampilHari(s.session_date)), buat('strong', '', `${waktu} ${namaKelas(s)}`),
    buat('span', 'kecil redup', `${s.room_name}, ${s.building_name}`));
  if (s.is_substitute) isi.append(buat('span', 'kecil', 'Anda menggantikan tutor lain'));
  if (s.checked_in_at) isi.append(buat('span', 'kecil', `Datang ${jamWita(s.checked_in_at)}${s.late_minutes ? `, terlambat ${s.late_minutes} menit` : ''}`));
  if (s.review_note) isi.append(buat('span', 'kecil', `Catatan Staff Akademik: ${s.review_note}`));
  const kanan = buat('div', 'aksi baris-tengah');
  const tanda = (kelas, teks) => kanan.append(buat('span', `label ${kelas}`, teks));
  if (s.is_cancelled) tanda('label-batal', 'Dibatalkan');
  else {
    if (s.is_replaced) tanda('', 'Digantikan');
    if (s.status !== 'belum_absen' || !s.is_replaced) tanda(`hadir-${s.status}`, STATUS_HADIR[s.status]);
    if (s.review_status === 'perlu_dicek') tanda('perlu-dicek', 'Sedang dicek');
  }
  if (bisaDikoreksi(s, hariKoreksi)) {
    const a = buat('a', 'tombol tombol-kecil berikon ikon-koreksi', 'Ajukan koreksi');
    a.href = `./pengajuan.html?jenis=koreksi&sesi=${s.session_id}`;
    a.setAttribute('aria-label', `Ajukan koreksi: ${namaKelas(s)}, ${tampilHari(s.session_date)}, ${waktu}`);
    kanan.append(a);
  }
  li.append(isi, kanan);
  return li;
}

async function muat() {
  const ke = permintaan += 1;
  $('gagal').hidden = true;
  $('isi').hidden = true; // angka bulan lama tidak boleh terbaca sebagai bulan baru
  $('memuat-riwayat').hidden = false;
  const akhir = akhirBulan(bulan) < hariIni() ? akhirBulan(bulan) : hariIni();
  const [rekap, sesi, atur] = await Promise.all([
    getMonthlyRecap({ month: bulan, tutorId: profil.id }), listMySessions({ from: `${bulan}-01`, to: akhir }), getSettings()]);
  if (ke !== permintaan) return;
  $('memuat-riwayat').hidden = true;
  const salah = [rekap, sesi, atur].find((h) => !h.ok);
  if (salah) {
    $('gagal-teks').textContent = salah.error.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(salah.error, profil);
  }
  const r = rekap.data[0] ?? { assigned: 0, on_time: 0, late: 0, late_minutes: 0, absent: 0, sick: 0, leave: 0, on_time_pct: null };
  $('angka').replaceChildren(
    kartuAngka('Sesi bertugas', r.assigned),
    kartuAngka('Tepat Waktu', r.on_time, 'angka-tepat'),
    kartuAngka(r.late_minutes ? `Terlambat, total ${r.late_minutes} menit` : 'Terlambat', r.late, 'angka-terlambat'),
    kartuAngka('Tidak Hadir', r.absent, 'angka-tidak-hadir'),
    kartuAngka('Sakit atau Izin', r.sick + r.leave, 'angka-sakit'),
    kartuAngka('Persentase tepat waktu', persen(r.on_time_pct)),
  );
  const daftar = sesi.data.filter((s) => Date.parse(s.starts_at) <= Date.now()).reverse();
  $('daftar').replaceChildren(...daftar.map((s) => barisSesi(s, atur.data.correction_days)));
  $('kosong').hidden = daftar.length > 0;
  $('batas').textContent = `Koreksi bisa diajukan sampai ${atur.data.correction_days} hari setelah kelas selesai.`;
  $('isi').hidden = false;
}

let bulan = pasangBulan(new URLSearchParams(location.search).get('bulan'), (b) => {
  bulan = b;
  history.replaceState(null, '', `./riwayat.html?bulan=${b}`);
  muat();
});
$('ulang').addEventListener('click', muat);
await muat();
