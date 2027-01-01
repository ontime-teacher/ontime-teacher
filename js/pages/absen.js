// PG-004 Absen (alur layar: tech spec 9.4)
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=6eb943f';
import { checkIn, sendSelfie } from '../services/attendance.js?v=6eb943f';
import { bacaQr, matikanKamera, nyalakanKamera } from '../lib/camera.js?v=6eb943f';
import { ambilLokasi } from '../lib/geolocation.js?v=6eb943f';
import { keJpeg } from '../lib/image.js?v=6eb943f';
import { kodeRuangan } from '../lib/kode-qr.js?v=6eb943f';
import { STATUS_HADIR } from '../lib/status.js?v=6eb943f';
import { jamWita } from '../lib/tanggal.js?v=6eb943f';
import { pesanForm, selamaMengirim } from '../ui/formulir.js?v=6eb943f';
import { pasangPitaOffline } from '../ui/kerangka.js?v=6eb943f';

const $ = (id) => document.getElementById(id);
const BATAS_LOKASI = 10_000;
const LAMA_SELFIE = 5 * 60_000;
const PESAN_KAMERA = {
  ditolak: 'Izin kamera ditolak, jadi QR tidak bisa dipindai.',
  tidak_ada: 'Kamera tidak ditemukan di perangkat ini.',
  dipakai: 'Kamera tidak bisa dinyalakan. Tutup aplikasi lain yang memakai kamera, lalu coba lagi.',
  tidak_didukung: 'Browser ini tidak bisa membuka kamera. Pakai Chrome atau Safari terbaru dengan alamat https.',
};
const tunggu = (ms) => new Promise((selesai) => { setTimeout(selesai, ms); });

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'tutor' });

let layar = 'mulai';
let giliran = 0; // naik tiap kali alur diganti, sehingga proses lama tahu dirinya sudah batal
let hentikanBaca = () => {};

function tampil(nama) {
  layar = nama;
  for (const el of document.querySelectorAll('[data-layar]')) el.hidden = el.dataset.layar !== nama;
  document.querySelector(`[data-layar="${nama}"] h1`)?.focus();
}

function matikanSemua() {
  giliran += 1;
  hentikanBaca();
  matikanKamera($('video-qr'));
  matikanKamera($('video-selfie'));
}

// ----- Lokasi: dicari sejak tombol Mulai ditekan, terus dicoba sampai terbaca atau ditolak -----
let lokasi, lokasiSelesai;
function mulaiLokasi(ke) {
  lokasi = null;
  $('lokasi').textContent = 'Mencari lokasi...';
  lokasiSelesai = (async () => {
    while (ke === giliran) {
      const l = await ambilLokasi(BATAS_LOKASI);
      if (ke !== giliran) return;
      if (!l.gagal) {
        lokasi = l;
        $('lokasi').textContent = 'Lokasi terbaca.';
        return;
      }
      if (l.gagal === 'ditolak') {
        $('lokasi').textContent = 'Izin lokasi ditolak. Anda tetap bisa absen, tetapi akan dicek Staff Akademik.';
        return;
      }
      $('lokasi').textContent = 'Lokasi belum terbaca, masih dicoba. Anda tetap bisa memindai QR.';
      await tunggu(1000);
    }
  })();
}

// ----- Pemindaian -----
async function mulai() {
  matikanSemua();
  const ke = giliran;
  $('info-qr').textContent = 'Menyalakan kamera...';
  tampil('pindai');
  mulaiLokasi(ke);
  const sebab = await nyalakanKamera($('video-qr'), { masihPerlu: () => ke === giliran });
  if (sebab === 'dibatalkan' || ke !== giliran) return;
  if (sebab) return tampilkanGagal({ judul: 'Kamera tidak bisa dipakai', pesan: PESAN_KAMERA[sebab], izin: sebab === 'ditolak' });
  // Dihitung sejak kamera siap, agar lamanya menjawab permintaan izin tidak menghabiskan waktu mencari lokasi
  const batasLokasi = Date.now() + BATAS_LOKASI;
  $('info-qr').textContent = 'Arahkan kamera ke QR di ruangan.';
  hentikanBaca = bacaQr($('video-qr'), async (isi) => {
    const code = kodeRuangan(isi);
    if (!code) { $('info-qr').textContent = 'Ini bukan QR ruangan OnTime Teacher.'; return; }
    hentikanBaca();
    navigator.vibrate?.(80);
    const pindaian = { scanRef: crypto.randomUUID(), code };
    matikanKamera($('video-qr'));
    $('info-kirim').textContent = lokasi ? 'Mengirim absen...' : 'QR terbaca. Menunggu lokasi, paling lama 10 detik...';
    tampil('kirim');
    await Promise.race([lokasiSelesai, tunggu(Math.max(0, batasLokasi - Date.now()))]);
    if (ke !== giliran) return;
    pindaian.lokasi = lokasi;
    giliran += 1; // pencarian lokasi berhenti di sini
    kirim(pindaian);
  });
}

async function kirim(pindaian) {
  $('info-kirim').textContent = 'Mengirim absen...';
  tampil('kirim');
  const hasil = await checkIn(pindaian);
  if (hasil.ok) return setelahAbsen(hasil.data);
  const { code, message } = hasil.error;
  const bisaUlang = ['NETWORK', 'BUSY', 'UNKNOWN', 'RATE_LIMITED'].includes(code);
  tampilkanGagal({
    judul: bisaUlang ? 'Absen belum terkirim' : code === 'NO_SESSION' ? 'Belum ada kelas yang bisa diabsen' : 'Absen ditolak',
    pesan: code === 'NO_SESSION' ? 'Tidak ada kelas Anda yang terbuka sekarang. Cek jadwal di Beranda.' : message,
    koreksi: code === 'MARKED_ABSENT',
    pindaian: bisaUlang ? pindaian : null,
  });
  await periksaAksesUlang(hasil.error, profil);
}

// ----- Gagal -----
let ulangi = mulai;
function tampilkanGagal({ judul, pesan, izin = false, koreksi = izin, pindaian = null }) {
  matikanSemua();
  $('gagal-judul').textContent = judul;
  $('gagal-pesan').textContent = pesan;
  $('gagal-izin').hidden = !izin;
  $('gagal-koreksi').hidden = !koreksi;
  $('gagal-kirim').hidden = !pindaian;
  $('coba-lagi').textContent = pindaian ? 'Coba Lagi' : izin ? 'Coba nyalakan lagi' : 'Pindai lagi';
  ulangi = pindaian ? () => kirim(pindaian) : mulai;
  tampil('gagal');
}

// ----- Selfie -----
let absen = null; // jawaban server
let batasSelfie = 0; // menurut jam perangkat ini
let foto = null, alamatFoto = null, hitungMundur;

function setelahAbsen(data) {
  absen = data;
  if (!data.selfie_required) return tampilkanHasil();
  // Jam HP bisa salah, jadi sisa waktu dihitung dari jam server saat absen diterima
  const sisa = Date.parse(data.selfie_due_at) - (data.already ? Date.now() : Date.parse(data.checked_in_at));
  batasSelfie = Date.now() + (sisa > 0 && sisa <= LAMA_SELFIE ? sisa : LAMA_SELFIE);
  clearInterval(hitungMundur);
  hitungMundur = setInterval(perbaruiSisa, 1000);
  bukaSelfie();
}

function perbaruiSisa() {
  const detik = Math.max(0, Math.ceil((batasSelfie - Date.now()) / 1000));
  $('sisa').textContent = `Sisa waktu ${Math.floor(detik / 60)}.${String(detik % 60).padStart(2, '0')}`;
  if (detik === 0 && layar === 'selfie' && !$('kirim-foto').disabled) tampilkanHasil('Batas waktu selfie sudah lewat.');
}

function buangFoto() {
  if (alamatFoto) URL.revokeObjectURL(alamatFoto);
  foto = alamatFoto = null;
  $('pratinjau').removeAttribute('src');
}

/** keadaan: kamera, foto, atau mati */
function aturSelfie(keadaan) {
  $('video-selfie').hidden = keadaan !== 'kamera';
  $('pratinjau').hidden = keadaan !== 'foto';
  $('ambil').hidden = keadaan !== 'kamera';
  $('ulangi-foto').hidden = $('kirim-foto').hidden = keadaan !== 'foto';
  $('nyalakan').hidden = $('lewati').hidden = keadaan !== 'mati';
}

async function bukaSelfie() {
  matikanSemua();
  const ke = giliran;
  buangFoto();
  pesanForm($('pesan-selfie'));
  $('selfie-absen').textContent = `Absen Anda sudah tercatat pukul ${jamWita(absen.checked_in_at)}.`;
  aturSelfie('kamera');
  $('ambil').disabled = true;
  tampil('selfie');
  perbaruiSisa();
  const sebab = await nyalakanKamera($('video-selfie'), { depan: true, masihPerlu: () => ke === giliran });
  if (sebab === 'dibatalkan' || ke !== giliran) return;
  if (sebab) {
    aturSelfie('mati');
    return pesanForm($('pesan-selfie'), PESAN_KAMERA[sebab].replace(', jadi QR tidak bisa dipindai', ''));
  }
  $('ambil').disabled = false;
}

$('ambil').addEventListener('click', async () => {
  const v = $('video-selfie');
  if (!v.videoWidth) return;
  pesanForm($('pesan-selfie'));
  const hasil = await selamaMengirim($('ambil'), 'Memproses...', () => keJpeg(v, v.videoWidth, v.videoHeight));
  if (layar !== 'selfie') return;
  if (!hasil) return pesanForm($('pesan-selfie'), 'Foto tidak bisa diproses. Coba ambil lagi.');
  foto = hasil;
  alamatFoto = URL.createObjectURL(foto);
  $('pratinjau').src = alamatFoto;
  matikanKamera(v);
  aturSelfie('foto');
});

$('kirim-foto').addEventListener('click', async () => {
  pesanForm($('pesan-selfie'));
  $('ulangi-foto').disabled = true;
  const hasil = await selamaMengirim($('kirim-foto'), 'Mengirim...', () => (
    sendSelfie({ tutorId: profil.id, attendanceId: absen.attendance_id, foto })));
  $('ulangi-foto').disabled = false;
  if (hasil.ok) return tampilkanHasil();
  if (hasil.error.code === 'SELFIE_EXPIRED') return tampilkanHasil('Batas waktu selfie sudah lewat.');
  pesanForm($('pesan-selfie'), hasil.error.message);
  await periksaAksesUlang(hasil.error, profil);
});
$('ulangi-foto').addEventListener('click', bukaSelfie);
$('nyalakan').addEventListener('click', bukaSelfie);
$('lewati').addEventListener('click', () => tampilkanHasil('Selfie tidak dikirim.'));

// ----- Hasil. Hanya dipanggil setelah server menjawab bahwa absen tercatat. -----
const jarak = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${m} m`);

function tampilkanHasil(tanpaSelfie = '') {
  matikanSemua();
  clearInterval(hitungMundur);
  buangFoto();
  const a = absen;
  $('hasil-judul').textContent = a.already ? 'Sudah tercatat' : 'Absen berhasil';
  $('hasil-status').textContent = STATUS_HADIR[a.status];
  $('hasil-status').className = `label label-besar hadir-${a.status}`;
  $('hasil-jam').textContent = jamWita(a.checked_in_at);
  $('hasil-telat').textContent = a.late_minutes ? `Terlambat ${a.late_minutes} menit` : '';
  $('hasil-kelas').textContent = `${a.subject}, ${a.room_name}, ${a.building_name}`;
  $('hasil-lokasi').textContent = { di_dalam: `Di dalam area, ${jarak(a.distance_m)}`, di_luar: `Di luar area, ${jarak(a.distance_m)} dari gedung`, tidak_terbaca: 'Lokasi tidak terbaca' }[a.gps];
  const alasan = [
    a.review_status === 'perlu_dicek' && { di_luar: 'lokasi di luar area gedung', tidak_terbaca: 'lokasi tidak terbaca' }[a.gps],
    tanpaSelfie && 'selfie tidak terkirim',
  ].filter(Boolean);
  pesanForm($('hasil-cek'), alasan.length
    ? `${tanpaSelfie ? `${tanpaSelfie} ` : ''}Absen tetap tercatat, tetapi perlu dicek Staff Akademik karena ${alasan.join(' dan ')}.` : '');
  tampil('hasil');
}

// ----- Meninggalkan halaman: kamera tidak boleh tetap menyala -----
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (layar === 'pindai') {
    matikanSemua();
    pesanForm($('info-mulai'), 'Kamera dimatikan karena aplikasi sempat ditinggalkan. Tekan Mulai untuk memindai lagi.');
    tampil('mulai');
  } else if (layar === 'selfie' && !foto) {
    matikanSemua();
    aturSelfie('mati');
    pesanForm($('pesan-selfie'), 'Kamera dimatikan karena aplikasi sempat ditinggalkan.');
  }
});
addEventListener('pagehide', matikanSemua);
$('mulai').addEventListener('click', () => { pesanForm($('info-mulai')); mulai(); });
$('coba-lagi').addEventListener('click', () => ulangi());
