// PG-006 Pengajuan Saya
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=69dc317';
import { getPhotoUrl } from '../services/photos.js?v=69dc317';
import { PER_HALAMAN, listRequests, submitAbsence, submitCorrection, withdrawRequest } from '../services/requests.js?v=69dc317';
import { listMySessions } from '../services/sessions.js?v=69dc317';
import { getSettings } from '../services/settings.js?v=69dc317';
import { keJpeg } from '../lib/image.js?v=69dc317';
import { bisaDikoreksi } from '../lib/sesi-tutor.js?v=69dc317';
import { JENIS_PENGAJUAN, STATUS_HADIR, STATUS_PENGAJUAN } from '../lib/status.js?v=69dc317';
import { hariIni, jamWita, lamaHari, tambahHari, tampilHari, tampilTanggal, tanggalSah } from '../lib/tanggal.js?v=69dc317';
import { konfirmasi } from '../ui/dialog.js?v=69dc317';
import { buat, tombolAksi } from '../ui/dom.js?v=69dc317';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=69dc317';
import { tempatFoto } from '../ui/foto.js?v=69dc317';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=69dc317';

const $ = (id) => document.getElementById(id);
pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'tutor' });

const alamat = new URLSearchParams(location.search);
const jenis = Object.hasOwn(JENIS_PENGAJUAN, alamat.get('jenis')) ? alamat.get('jenis') : 'koreksi';
for (const a of document.querySelectorAll('.tab a')) if (a.dataset.jenis === jenis) a.setAttribute('aria-current', 'page');

const rentang = (a, b) => (a === b ? tampilTanggal(a) : `${tampilTanggal(a)} sampai ${tampilTanggal(b)}`);

// ----- Daftar pengajuan -----
let halaman = 1;
let permintaan = 0;

function barisPengajuan(p) {
  const li = buat('li');
  const isi = buat('div', 'tumpuk');
  isi.append(buat('strong', '', JENIS_PENGAJUAN[p.type]));
  if (p.type === 'koreksi') {
    isi.append(buat('span', '', `${p.session?.subject ?? 'Kelas'}, ${tampilTanggal(p.date_from)}${p.session ? ` pukul ${jamWita(p.session.starts_at)}` : ''}`),
      buat('span', 'kecil', `Jam datang ${jamWita(p.arrival_at)}`));
  } else isi.append(buat('span', '', rentang(p.date_from, p.date_to)));
  if (p.reason) isi.append(buat('span', 'kecil redup', p.reason));
  if (p.decision_note) isi.append(buat('span', 'kecil', `Catatan Staff Akademik: ${p.decision_note}`));
  if (p.photo_path) isi.append(tempatFoto(p.photo_path, `bukti ${p.session?.subject ?? 'koreksi'}, ${tampilTanggal(p.date_from)}`, getPhotoUrl));
  if (p.status === 'menunggu') {
    isi.append(tombolAksi('Tarik pengajuan', `${JENIS_PENGAJUAN[p.type]}, ${rentang(p.date_from, p.date_to)}`, (b) => tarik(p, b)));
  }
  li.append(isi, buat('span', `label ajuan-${p.status}`, STATUS_PENGAJUAN[p.status]));
  return li;
}

let muatKelasKoreksi = () => {}; // diisi saat tab Koreksi terbuka

async function tarik(p, tombol) {
  if (!(await konfirmasi({
    judul: 'Tarik pengajuan ini?', lanjut: 'Tarik pengajuan',
    teks: `${JENIS_PENGAJUAN[p.type]}, ${rentang(p.date_from, p.date_to)}. Staff Akademik tidak akan memprosesnya. Anda bisa mengajukan lagi dengan isian yang benar.`,
  }))) return;
  const hasil = await selamaMengirim(tombol, 'Menarik...', () => withdrawRequest(p.id));
  toast(hasil.ok ? 'Pengajuan ditarik' : hasil.error.code === 'CONFLICT' ? 'Pengajuan ini sudah diputuskan Staff Akademik.' : hasil.error.message, hasil.ok);
  if (!hasil.ok) await periksaAksesUlang(hasil.error, profil);
  muatDaftar();
  muatKelasKoreksi();
}

async function muatDaftar() {
  const ke = permintaan += 1;
  $('daftar-gagal').hidden = true;
  $('daftar').setAttribute('aria-busy', 'true');
  const hasil = await listRequests({ page: halaman });
  if (ke !== permintaan) return;
  $('daftar').setAttribute('aria-busy', 'false');
  if (!hasil.ok) {
    $('daftar-gagal-teks').textContent = hasil.error.message;
    $('daftar-gagal').hidden = false;
    return periksaAksesUlang(hasil.error, profil);
  }
  const akhir = Math.max(1, Math.ceil(hasil.data.total / PER_HALAMAN));
  if (halaman > akhir) { halaman = akhir; return muatDaftar(); }
  $('daftar').replaceChildren(...hasil.data.rows.map(barisPengajuan));
  $('daftar-kosong').hidden = hasil.data.total > 0;
  $('halaman').hidden = akhir === 1;
  $('halaman-teks').textContent = `Halaman ${halaman} dari ${akhir}`;
  $('sebelum').disabled = halaman === 1;
  $('sesudah').disabled = halaman === akhir;
}
$('sebelum').addEventListener('click', () => { halaman -= 1; muatDaftar(); });
$('sesudah').addEventListener('click', () => { halaman += 1; muatDaftar(); });
$('daftar-ulang').addEventListener('click', muatDaftar);

/** Nomor pengajuan berganti tiap isian berubah: kiriman ulang yang sama tidak ganda, isian baru tidak tertukar. */
function pasangForm(form, pesan, kirim) {
  let nomor = crypto.randomUUID();
  form.addEventListener('input', () => { nomor = crypto.randomUUID(); pesanForm($('berhasil')); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tombol = form.querySelector('[type=submit]');
    if (tombol.disabled) return;
    pesanForm(pesan);
    pesanForm($('berhasil'));
    const hasil = await kirim(tombol, nomor);
    if (!hasil) return; // isian belum lengkap atau tidak jadi
    if (!hasil.ok) {
      pesanForm(pesan, hasil.error.message);
      return periksaAksesUlang(hasil.error, profil);
    }
    nomor = crypto.randomUUID();
    form.reset();
    pesanForm($('berhasil'), hasil.data);
    $('berhasil').scrollIntoView({ block: 'center' });
    halaman = 1;
    muatDaftar();
    return true;
  });
}

// ----- Koreksi -----
async function siapkanKoreksi() {
  const form = $('form-koreksi');
  const isian = form.elements;
  let pilihan = new Map();
  let foto = null, alamatFoto = null, urutan = 0;
  let diminta = alamat.get('sesi');
  form.hidden = false;

  function buangFoto() {
    urutan += 1;
    if (alamatFoto) URL.revokeObjectURL(alamatFoto);
    foto = alamatFoto = null;
    $('pratinjau').hidden = true;
    $('pratinjau').removeAttribute('src');
  }

  function bantuJam() {
    const s = pilihan.get(isian.sesi.value);
    $('bantu-jam').textContent = s ? `Antara ${jamWita(s.opens_at)} dan sebelum ${jamWita(s.ends_at)} WITA.` : 'Jam Anda sebenarnya tiba di ruangan.';
  }

  async function muatSesi() {
    $('sesi-gagal').hidden = true;
    const atur = await getSettings();
    const hari = hariIni();
    const [sesi, tunggu] = atur.ok ? await Promise.all([
      listMySessions({ from: tambahHari(hari, -atur.data.correction_days - 1), to: hari }), listRequests({ type: 'koreksi', status: 'menunggu' })]) : [atur];
    const salah = [atur, sesi, tunggu].find((h) => h && !h.ok);
    if (salah) {
      $('sesi-gagal-teks').textContent = salah.error.message;
      $('sesi-gagal').hidden = false;
      $('koreksi-isi').hidden = true;
      return periksaAksesUlang(salah.error, profil);
    }
    const menunggu = new Set(tunggu.data.rows.map((p) => p.session_id));
    pilihan = new Map(sesi.data.filter((s) => bisaDikoreksi(s, atur.data.correction_days) && !menunggu.has(s.session_id))
      .reverse().map((s) => [s.session_id, s]));
    isian.sesi.replaceChildren(new Option('Pilih kelas...', ''), ...[...pilihan.values()].map((s) => (
      new Option(`${tampilTanggal(s.session_date)} ${jamWita(s.starts_at)}, ${s.subject} (${STATUS_HADIR[s.status]})`, s.session_id))));
    if (diminta && pilihan.has(diminta)) isian.sesi.value = diminta;
    else if (diminta) pesanForm($('pesan-koreksi'), 'Kelas itu tidak bisa dikoreksi: batas waktunya sudah lewat atau koreksinya masih menunggu.');
    diminta = null;
    $('koreksi-isi').hidden = pilihan.size === 0;
    $('koreksi-kosong').hidden = pilihan.size > 0;
    $('koreksi-kosong').textContent = `Tidak ada kelas yang bisa dikoreksi. Koreksi bisa diajukan sejak kelas mulai sampai ${atur.data.correction_days} hari setelah selesai.`;
    bantuJam();
  }

  isian.sesi.addEventListener('change', bantuJam);
  isian.foto.addEventListener('change', async () => {
    buangFoto();
    const ke = urutan;
    const berkas = isian.foto.files[0];
    if (!berkas) return;
    const url = URL.createObjectURL(berkas);
    const img = new Image();
    img.src = url;
    const hasil = await img.decode().then(() => keJpeg(img, img.naturalWidth, img.naturalHeight)).catch(() => null);
    URL.revokeObjectURL(url);
    if (ke !== urutan) return; // sudah memilih foto lain
    if (!hasil) {
      isian.foto.value = '';
      return tampilkanSalah(form, { foto: 'Foto ini tidak bisa dibaca. Pilih foto lain.' });
    }
    foto = hasil;
    alamatFoto = URL.createObjectURL(foto);
    $('pratinjau').src = alamatFoto;
    $('pratinjau').hidden = false;
    tampilkanSalah(form, {});
  });

  pasangForm(form, $('pesan-koreksi'), async (tombol, requestId) => {
    const s = pilihan.get(isian.sesi.value);
    const arrival = isian.jam.value;
    const reason = isian.alasan.value.trim();
    const salah = {};
    if (!s) salah.sesi = 'Pilih kelas yang ingin dikoreksi.';
    if (!arrival) salah.jam = 'Isi jam datang.';
    else if (s) {
      const datang = Date.parse(`${s.session_date}T${arrival}:00+08:00`);
      if (datang > Date.now()) salah.jam = 'Jam datang tidak boleh di masa depan.';
      else if (datang < Date.parse(s.opens_at) || datang >= Date.parse(s.ends_at)) salah.jam = `Isi jam antara ${jamWita(s.opens_at)} dan sebelum ${jamWita(s.ends_at)}.`;
    }
    if (reason.length < 5) salah.alasan = 'Isi alasan minimal 5 karakter.';
    if (!foto) salah.foto = isian.foto.files[0] ? 'Foto masih diproses. Tunggu sebentar.' : 'Pilih satu foto bukti.';
    if (tampilkanSalah(form, salah)) return null;
    const hasil = await selamaMengirim(tombol, 'Mengirim...', () => (
      submitCorrection({ tutorId: profil.id, requestId, sessionId: s.session_id, arrival, reason, foto })));
    if (hasil.ok) {
      buangFoto();
      muatSesi();
      return { ok: true, data: 'Pengajuan terkirim. Tunggu keputusan Staff Akademik.' };
    }
    if (['REQUEST_PENDING', 'CORRECTION_EXPIRED', 'NOT_FOUND'].includes(hasil.error.code)) muatSesi();
    return hasil;
  });
  muatKelasKoreksi = muatSesi;
  $('sesi-ulang').addEventListener('click', muatSesi);
  await muatSesi();
}

// ----- Sakit dan izin -----
function siapkanAbsen() {
  const form = $('form-absen');
  const isian = form.elements;
  const sakit = jenis === 'sakit';
  $('judul-absen').textContent = sakit ? 'Lapor sakit' : 'Ajukan izin';
  $('info-absen').textContent = sakit
    ? 'Laporan langsung tercatat dan Staff Akademik diberi tahu lewat WhatsApp.'
    : 'Izin perlu disetujui Staff Akademik. Selama masih menunggu, kelas Anda tetap berjalan seperti biasa.';
  $('label-alasan').textContent = sakit ? 'Catatan (boleh kosong)' : 'Alasan';
  $('bantu-alasan').textContent = sakit ? 'Tidak perlu menulis diagnosis.' : 'Minimal 5 karakter.';
  $('kirim-absen').textContent = sakit ? 'Laporkan sakit' : 'Kirim pengajuan izin';
  const awal = () => {
    isian.dari.min = isian.sampai.min = hariIni();
    isian.dari.value = isian.sampai.value = hariIni();
  };
  form.hidden = false;
  awal();
  form.addEventListener('reset', () => setTimeout(awal));
  isian.dari.addEventListener('change', () => {
    if (tanggalSah(isian.dari.value) && isian.sampai.value < isian.dari.value) isian.sampai.value = isian.dari.value;
  });

  pasangForm(form, $('pesan-absen'), async (tombol, requestId) => {
    const from = isian.dari.value, to = isian.sampai.value;
    const reason = isian['alasan-absen'].value.trim();
    const salah = {};
    if (!tanggalSah(from) || from < hariIni()) salah.dari = 'Pilih hari ini atau sesudahnya.';
    if (!tanggalSah(to) || to < from) salah.sampai = 'Tidak boleh sebelum tanggal mulai.';
    else if (!salah.dari && lamaHari(from, to) > 32) salah.sampai = 'Maksimal 32 hari dalam satu pengajuan.';
    if (!sakit && reason.length < 5) salah['alasan-absen'] = 'Isi alasan minimal 5 karakter.';
    if (tampilkanSalah(form, salah)) return null;
    // Tutor tidak punya cara membatalkan laporan sakit, jadi tanggalnya dipastikan dulu
    if (sakit && !(await konfirmasi({
      judul: 'Laporkan sakit?', lanjut: 'Ya, laporkan',
      teks: `${from === to ? tampilHari(from) : rentang(from, to)}. Kelas Anda pada tanggal itu langsung ditandai Sakit dan tidak bisa Anda batalkan sendiri.`,
    }))) return null;
    const hasil = await selamaMengirim(tombol, 'Mengirim...', () => submitAbsence({ requestId, type: jenis, from, to, reason }));
    if (!hasil.ok) return hasil;
    const n = hasil.data.affected_sessions;
    return { ok: true, data: `Pengajuan terkirim. ${sakit && n !== null ? `${n} kelas ditandai Sakit. ` : ''}Jangan lupa cari pengganti.` };
  });
}

if (jenis === 'koreksi') siapkanKoreksi(); else siapkanAbsen();
await muatDaftar();
