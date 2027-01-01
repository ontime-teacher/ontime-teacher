// PG-008 Pemeriksaan dan Pengajuan
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=8c1f2d8';
import { getPhotoUrl } from '../services/photos.js?v=8c1f2d8';
import { PER_HALAMAN, decideRequest, listRequests } from '../services/requests.js?v=8c1f2d8';
import { getPendingCounts, listReviews, reviewAttendance } from '../services/reviews.js?v=8c1f2d8';
import { STATUS_HADIR } from '../lib/status.js?v=8c1f2d8';
import { hariIni, jamWita, lamaHari, tampilHari, tampilTanggal } from '../lib/tanggal.js?v=8c1f2d8';
import { buat, tombolAksi } from '../ui/dom.js?v=8c1f2d8';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=8c1f2d8';
import { tempatFoto } from '../ui/foto.js?v=8c1f2d8';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=8c1f2d8';

const $ = (id) => document.getElementById(id);
const KOSONG = { absen: 'Tidak ada absen yang perlu dicek', koreksi: 'Tidak ada koreksi yang menunggu', izin: 'Tidak ada izin yang menunggu' };
const ALASAN = { gps_tidak_terbaca: 'Lokasi tidak terbaca', di_luar_area: 'Di luar area gedung', selfie_tidak_ada: 'Selfie tidak ada' };

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const diminta = new URLSearchParams(location.search).get('tab');
const tab = Object.hasOwn(KOSONG, diminta) ? diminta : 'absen';
let halaman = 1;
let permintaan = 0;

const tanggalWita = (iso) => new Date(Date.parse(iso) + 8 * 36e5).toISOString().slice(0, 10);
const waktuSesi = (s) => `${tampilHari(tanggalWita(s.starts_at))}, ${jamWita(s.starts_at)}-${jamWita(s.ends_at)}`;
const jarak = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${m} meter`);

/** Isi kartu: [judul, rincian, foto]. Rincian berupa pasangan [nama, isi]. */
const RAKIT = {
  absen: (a) => ({
    id: a.attendance_id, tutor: a.assigned_tutor_name, objek: `${a.assigned_tutor_name}, ${a.subject}, ${waktuSesi(a)}`,
    foto: a.selfie_path, tanpaFoto: 'Selfie tidak ada',
    rincian: [['Kelas', `${a.subject}, ${waktuSesi(a)}`], ['Ruangan', `${a.room_name}, ${a.building_name}`],
      ['Status', `${STATUS_HADIR[a.status]}${a.late_minutes ? ` ${a.late_minutes} menit` : ''}${a.checked_in_at ? `, absen ${jamWita(a.checked_in_at)}` : ''}`],
      ['Perlu dicek karena', a.review_reasons.map((r) => ALASAN[r] ?? r).join(', ')],
      ['Jarak dari gedung', a.distance_m === null ? 'Tidak diketahui' : jarak(a.distance_m)]],
  }),
  koreksi: (p) => ({
    id: p.id, tutor: p.tutor.full_name, objek: `${p.tutor.full_name}, koreksi ${p.session.subject}, ${waktuSesi(p.session)}`,
    foto: p.photo_path, tanpaFoto: 'Foto sudah dihapus', jam: jamWita(p.arrival_at).replace('.', ':'),
    rincian: [['Kelas', `${p.session.subject}, ${waktuSesi(p.session)}`], ['Jam datang menurut tutor', jamWita(p.arrival_at)], ['Alasan', p.reason],
      ['Diajukan', `${tampilTanggal(tanggalWita(p.created_at))} pukul ${jamWita(p.created_at)}`]],
  }),
  izin: (p) => ({
    id: p.id, tutor: p.tutor.full_name, objek: `${p.tutor.full_name}, izin ${tampilTanggal(p.date_from)}`,
    awas: p.date_from <= hariIni() ? 'Tanggal izin ini sudah tiba atau lewat.' : '',
    rincian: [['Tanggal', p.date_from === p.date_to ? tampilHari(p.date_from)
      : `${tampilTanggal(p.date_from)} sampai ${tampilTanggal(p.date_to)} (${lamaHari(p.date_from, p.date_to)} hari)`],
    ['Alasan', p.reason], ['Diajukan', `${tampilTanggal(tanggalWita(p.created_at))} pukul ${jamWita(p.created_at)}`]],
  }),
};

function kartu(baris) {
  const b = RAKIT[tab](baris);
  const li = buat('li', 'kartu kartu-periksa');
  const kiri = buat('div', 'isi-konten');
  const dl = buat('dl', 'rincian');
  for (const [nama, isi] of b.rincian) { const d = buat('div'); d.append(buat('dt', '', nama), buat('dd', '', isi)); dl.append(d); }
  kiri.append(buat('h2', '', b.tutor), dl);
  if (b.awas) kiri.append(buat('p', 'pesan kecil', b.awas));
  const kanan = buat('div', 'isi-konten');
  if (tab !== 'izin') kanan.append(b.foto ? tempatFoto(b.foto, b.objek, getPhotoUrl) : buat('p', 'redup', b.tanpaFoto));
  const aksi = buat('div', 'aksi');
  const setuju = tombolAksi('Setujui', b.objek, () => buka(b, true));
  setuju.classList.add('tombol-utama');
  aksi.append(setuju, tombolAksi('Tolak', b.objek, () => buka(b, false)));
  kanan.append(aksi);
  li.append(kiri, kanan);
  return li;
}

async function muatJumlah() {
  const hasil = await getPendingCounts();
  if (!hasil.ok) return; // angka di tab hanya pelengkap
  const n = { absen: hasil.data.reviews, koreksi: hasil.data.corrections, izin: hasil.data.leaves };
  for (const a of document.querySelectorAll('.tab a')) a.textContent = `${a.dataset.nama} (${n[a.dataset.tab]})`;
}

async function muat() {
  const ke = permintaan += 1;
  $('gagal').hidden = true;
  $('daftar').setAttribute('aria-busy', 'true');
  muatJumlah();
  const hasil = tab === 'absen' ? await listReviews({ page: halaman }) : await listRequests({ type: tab, status: 'menunggu', page: halaman });
  if (ke !== permintaan) return;
  $('memuat-daftar').hidden = true;
  $('daftar').setAttribute('aria-busy', 'false');
  if (!hasil.ok) {
    $('gagal-teks').textContent = hasil.error.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(hasil.error, profil);
  }
  const { rows, total } = hasil.data;
  const akhir = Math.max(1, Math.ceil(total / PER_HALAMAN));
  if (halaman > akhir) { halaman = akhir; return muat(); }
  $('daftar').replaceChildren(...rows.map(kartu));
  $('kosong').hidden = total > 0;
  $('halaman').hidden = akhir === 1;
  $('halaman-teks').textContent = `Halaman ${halaman} dari ${akhir}`;
  $('sebelum').disabled = halaman === 1;
  $('sesudah').disabled = halaman === akhir;
}

// ----- Keputusan -----
const form = $('form-putusan');
let putusan = null; // { b, setuju }
const AKIBAT = {
  absen: ['Status kehadiran semula dipertahankan.', 'Status berubah menjadi Tidak Hadir, dan tutor bisa membaca alasannya.'],
  koreksi: ['Status dihitung ulang dari jam datang ini.', 'Status absensi tidak berubah, dan tutor bisa membaca alasannya.'],
  izin: ['Kelas tutor pada tanggal itu ditandai Izin dan perlu pengganti.', 'Kelas tetap berjalan seperti biasa, dan tutor bisa membaca alasannya.'],
};

function buka(b, setuju) {
  putusan = { b, setuju };
  form.reset();
  tampilkanSalah(form, {});
  pesanForm($('pesan-putusan'));
  $('judul-putusan').textContent = setuju ? `Setujui ${tab}?` : `Tolak ${tab}?`;
  $('info-putusan').textContent = b.objek;
  $('akibat').textContent = AKIBAT[tab][setuju ? 0 : 1];
  $('kolom-jam').hidden = !(setuju && tab === 'koreksi');
  form.elements.jam.value = b.jam ?? '';
  $('label-catatan').textContent = setuju ? 'Catatan (boleh kosong)' : 'Alasan penolakan';
  $('kirim-putusan').textContent = setuju ? 'Setujui' : 'Tolak';
  $('dialog-putusan').showModal();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = $('kirim-putusan');
  if (tombol.disabled) return;
  pesanForm($('pesan-putusan'));
  const { b, setuju } = putusan;
  const note = form.elements.catatan.value.trim();
  const sesuaikan = setuju && tab === 'koreksi';
  const salah = {};
  if (!setuju && note.length < 3) salah.catatan = 'Isi alasan minimal 3 karakter.';
  if (sesuaikan && !form.elements.jam.value) salah.jam = 'Isi jam datang.';
  if (tampilkanSalah(form, salah)) return;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => (tab === 'absen'
    ? reviewAttendance({ id: b.id, approve: setuju, note })
    : decideRequest({ id: b.id, approve: setuju, note, arrival: sesuaikan ? form.elements.jam.value : null })));
  if (!hasil.ok && !['CONFLICT', 'NOT_FOUND'].includes(hasil.error.code)) {
    if (hasil.error.code === 'ARRIVAL_INVALID') tampilkanSalah(form, { jam: 'Jam datang harus sebelum kelas selesai dan paling cepat 60 menit sebelum kelas mulai.' });
    else {
      pesanForm($('pesan-putusan'), hasil.error.code === 'SESSION_CLOSED'
        ? 'Kelas ini sudah dibatalkan atau tutornya sudah diganti, jadi tidak bisa disetujui. Tolak dengan alasan.' : hasil.error.message);
    }
    return periksaAksesUlang(hasil.error, profil);
  }
  $('dialog-putusan').close();
  toast(hasil.ok ? (setuju ? 'Disetujui' : 'Ditolak') : hasil.error.message, hasil.ok);
  muat();
});
$('tutup-putusan').addEventListener('click', () => $('dialog-putusan').close());

for (const a of document.querySelectorAll('.tab a')) if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
$('kosong').textContent = KOSONG[tab];
$('judul').textContent = tab === 'absen' ? 'Pemeriksaan Absen' : 'Izin dan Koreksi';
$('keterangan').textContent = tab === 'absen' ? 'Absen yang perlu dilihat sebelum dihitung di rekap' : 'Pengajuan tutor yang menunggu keputusan Anda';
$('ulang').addEventListener('click', muat);
$('sebelum').addEventListener('click', () => { halaman -= 1; muat(); });
$('sesudah').addEventListener('click', () => { halaman += 1; muat(); });
await muat();
