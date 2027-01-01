// PG-007 Dasbor Hari Ini
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=5c4c0e2';
import { getPendingCounts } from '../services/reviews.js?v=5c4c0e2';
import { listNeedsSubstitute, listSessions } from '../services/sessions.js?v=5c4c0e2';
import { namaKelas } from '../lib/jadwal.js?v=5c4c0e2';
import { STATUS_HADIR } from '../lib/status.js?v=5c4c0e2';
import { hariIni, jamWita, tampilHari } from '../lib/tanggal.js?v=5c4c0e2';
import { gambarCincin } from '../ui/cincin.js?v=5c4c0e2';
import { barisTabel, buat, kelasIkon } from '../ui/dom.js?v=5c4c0e2';
import { pesanForm } from '../ui/formulir.js?v=5c4c0e2';
import { pasangPitaOffline } from '../ui/kerangka.js?v=5c4c0e2';

const $ = (id) => document.getElementById(id);
const JEDA = 30_000;

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
$('sapaan').textContent = `Halo, ${profil.full_name}`;

let gedung = new URLSearchParams(location.search).get('gedung') ?? '';
let data = null; // { hari, sesi, perlu, tunggu, pada }
let sedangMuat = false;
let tergambar = '';

const waktu = (s) => `${jamWita(s.starts_at)}-${jamWita(s.ends_at)}`;
const mulai = (s, kini) => Date.parse(s.starts_at) <= kini;
const belumDatang = (s, kini) => !s.is_cancelled && s.status === 'belum_absen' && mulai(s, kini);

function tautanSesi(s, teks) {
  const a = buat('a', `tombol tombol-kecil${kelasIkon(teks)}${teks === 'Pilih pengganti' ? ' tombol-kedua' : ''}`, teks);
  a.href = `./sesi.html?tanggal=${s.session_date}`;
  a.dataset.kunci = `${teks}-${s.session_id}`;
  a.setAttribute('aria-label', `${teks}: ${namaKelas(s)}, ${waktu(s)}, ${s.room_name}`);
  return a;
}

function barisSesi(s, kini) {
  const kelas = buat('div', 'tumpuk');
  kelas.append(buat('strong', '', namaKelas(s)), buat('span', 'kecil redup', `${s.room_name}, ${s.building_name}`));
  const tutor = buat('div', 'tumpuk');
  tutor.append(buat('span', '', s.assigned_tutor_name));
  if (s.is_substituted) tutor.append(buat('span', 'kecil redup', `Menggantikan ${s.original_tutor_name}`));

  const status = buat('div', 'tumpuk');
  if (s.is_cancelled) status.append(buat('span', 'label label-batal', 'Dibatalkan'), buat('span', 'kecil redup', s.cancel_reason));
  else {
    status.append(buat('span', `label hadir-${s.status}`, STATUS_HADIR[s.status]));
    if (s.checked_in_at) {
      status.append(buat('span', 'kecil redup', `Absen ${jamWita(s.checked_in_at)}${s.late_minutes ? `, terlambat ${s.late_minutes} menit` : ''}`));
    }
    if (belumDatang(s, kini)) {
      const menit = Math.floor((kini - Date.parse(s.starts_at)) / 60_000);
      status.append(buat('strong', 'kecil teks-penting', menit ? `Kelas sudah mulai ${menit} menit` : 'Kelas baru saja mulai'));
    }
    if (s.review_status === 'perlu_dicek') status.append(buat('span', 'label perlu-dicek', 'Perlu Dicek'));
  }

  const aksi = buat('div', 'aksi');
  const selesai = Date.parse(s.ends_at) <= kini;
  if (!s.is_cancelled && !selesai && !s.checked_in_at) aksi.append(tautanSesi(s, 'Ganti tutor'));
  const tr = barisTabel([['Jam', buat('strong', '', waktu(s))], ['Kelas', kelas], ['Tutor', tutor], ['Status', status], ['Tindakan', aksi]]);
  tr.classList.toggle('batal', s.is_cancelled);
  return tr;
}

function kartuAngka(nama, jumlah, kelas = '') {
  const d = buat('div', `angka ${kelas}`);
  d.append(buat('dt', '', nama), buat('dd', '', String(jumlah)));
  return d;
}

function isiGedung() {
  const ada = new Map([...data.sesi, ...data.perlu].map((s) => [s.building_id, s.building_name]));
  $('gedung').replaceChildren(new Option('Semua gedung', ''),
    ...[...ada].sort((a, b) => a[1].localeCompare(b[1], 'id')).map(([id, n]) => new Option(n, id)));
  // Pilihan tetap diingat walaupun hari ini gedung itu tidak punya sesi
  if (gedung && !ada.has(gedung)) $('gedung').append(new Option('Gedung tanpa sesi hari ini', gedung));
  $('gedung').value = gedung;
}

function gambar() {
  if (!data) return;
  const kini = Date.now();
  $('terakhir').textContent = `Data terakhir pukul ${jamWita(data.pada, true)}`;
  // Tidak digambar ulang bila sama, agar fokus dan posisi baca tidak terganggu tiap 30 detik
  const sidik = JSON.stringify([data.hari, data.sesi, data.perlu, data.tunggu, gedung, Math.floor(kini / 60_000)]);
  if (sidik === tergambar) return;
  tergambar = sidik;
  const fokus = document.activeElement?.dataset?.kunci;

  isiGedung();
  $('tanggal').textContent = tampilHari(data.hari);
  const cocok = (s) => !gedung || s.building_id === gedung;
  const sesi = data.sesi.filter(cocok);
  const jalan = sesi.filter((s) => !s.is_cancelled);
  const jumlah = (...st) => jalan.filter((s) => st.includes(s.status)).length;
  $('angka').replaceChildren(
    kartuAngka('Belum Absen', jumlah('belum_absen')),
    kartuAngka('Tepat Waktu', jumlah('tepat_waktu'), 'angka-tepat'),
    kartuAngka('Terlambat', jumlah('terlambat'), 'angka-terlambat'),
    kartuAngka('Tidak Hadir', jumlah('tidak_hadir'), 'angka-tidak-hadir'),
    kartuAngka('Sakit atau Izin', jumlah('sakit', 'izin'), 'angka-sakit'),
    kartuAngka('Dibatalkan', sesi.length - jalan.length, 'angka-batal'),
  );
  const hadir = jumlah('tepat_waktu', 'terlambat');
  gambarCincin($('cincin'), {
    bagian: [[jumlah('tepat_waktu'), 'cincin-tepat'], [jumlah('terlambat'), 'cincin-terlambat'], [jumlah('tidak_hadir'), 'cincin-tidak-hadir'], [jumlah('sakit', 'izin'), 'cincin-sakit']],
    total: jalan.length, tengah: `${hadir}/${jalan.length}`, bawah: 'kelas diabsen', label: `${hadir} dari ${jalan.length} kelas hari ini sudah diabsen tutor`,
  });
  const telat = jalan.filter((s) => belumDatang(s, kini) && Date.parse(s.ends_at) > kini).length;
  pesanForm($('belum-datang'), telat ? `${telat} kelas sudah mulai, tetapi tutornya belum absen.` : '');

  const perlu = data.perlu.filter((s) => cocok(s) && Date.parse(s.ends_at) > kini);
  $('perlu').hidden = perlu.length === 0;
  $('perlu-daftar').replaceChildren(...perlu.map((s) => {
    const li = buat('li');
    const isi = buat('div', 'tumpuk');
    isi.append(buat('strong', '', `${s.session_date === data.hari ? 'Hari ini' : tampilHari(s.session_date)}, ${waktu(s)}`),
      buat('span', '', `${namaKelas(s)}, ${s.room_name}, ${s.building_name}`),
      buat('span', 'kecil redup', `${s.assigned_tutor_name} (${STATUS_HADIR[s.status]})`));
    li.append(isi, tautanSesi(s, 'Pilih pengganti'));
    return li;
  }));

  const t = data.tunggu;
  const tunggu = [[t.reviews, 'absen'], [t.corrections, 'koreksi'], [t.leaves, 'izin']].filter(([n]) => n).map(([n, x]) => `${n} ${x}`);
  pesanForm($('tunggu'), tunggu.length ? `Menunggu keputusan Anda, semua tanggal: ${tunggu.join(', ')}. ` : '');
  if (tunggu.length) {
    const a = buat('a', '', 'Buka Pemeriksaan');
    a.href = `./pemeriksaan.html?tab=${t.reviews ? 'absen' : t.corrections ? 'koreksi' : 'izin'}`;
    $('tunggu').append(a);
  }

  $('baris').replaceChildren(...sesi.map((s) => barisSesi(s, kini)));
  $('tabel').hidden = sesi.length === 0;
  $('kosong').hidden = sesi.length > 0;
  $('kosong').textContent = gedung && data.sesi.length ? 'Tidak ada sesi hari ini di gedung ini' : 'Tidak ada sesi hari ini';
  $('isi').hidden = false;
  if (fokus) [...document.querySelectorAll('[data-kunci]')].find((x) => x.dataset.kunci === fokus)?.focus();
}

async function muat() {
  if (sedangMuat) return;
  sedangMuat = true;
  const hari = hariIni();
  const [sesi, perlu, tunggu] = await Promise.all([listSessions({ date: hari }), listNeedsSubstitute({ from: hari }), getPendingCounts()]);
  sedangMuat = false;
  $('memuat-dasbor').hidden = true;
  const salah = [sesi, perlu, tunggu].find((h) => !h.ok);
  $('gagal').hidden = !salah;
  if (salah) {
    $('gagal-teks').textContent = data
      ? `${salah.error.message} Yang tampil adalah data pukul ${jamWita(data.pada, true)}.` : salah.error.message;
    return periksaAksesUlang(salah.error, profil);
  }
  data = { hari, sesi: sesi.data, perlu: perlu.data, tunggu: tunggu.data, pada: Date.now() };
  gambar();
}

$('gedung').addEventListener('change', () => {
  gedung = $('gedung').value;
  history.replaceState(null, '', gedung ? `./dasbor.html?gedung=${encodeURIComponent(gedung)}` : './dasbor.html');
  gambar();
});
$('segarkan').addEventListener('click', muat);
$('ulang').addEventListener('click', muat);
setInterval(() => { if (!document.hidden) muat(); }, JEDA);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - (data?.pada ?? 0) >= JEDA) muat();
});
await muat();
