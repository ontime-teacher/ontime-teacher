// PG-010 Sesi Harian
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=ced62ec';
import { cancelSessions, correctAttendance, listSessions, restoreSession, setSubstitute } from '../services/sessions.js?v=ced62ec';
import { listTutors } from '../services/users.js?v=ced62ec';
import { namaJam, namaKelas } from '../lib/jadwal.js?v=ced62ec';
import { STATUS_HADIR } from '../lib/status.js?v=ced62ec';
import { hariIni, hariMengajar, hariMengajarLain, jamWita, tampilHari, tanggalSah } from '../lib/tanggal.js?v=ced62ec';
import { barisTabel, buat, tombolAksi } from '../ui/dom.js?v=ced62ec';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=ced62ec';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=ced62ec';

const $ = (id) => document.getElementById(id);

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });

const diminta = new URLSearchParams(location.search).get('tanggal');
let tanggal = tanggalSah(diminta) ? diminta : hariIni();
let sesi = []; // semua sesi pada tanggal ini, tanpa saringan gedung
let dipilih = new Set();
let permintaan = 0;

const waktu = (s) => `${jamWita(s.starts_at)}-${jamWita(s.ends_at)}`;
const nama = (s) => `${namaKelas(s)}, ${waktu(s)}, ${s.room_name}`;
const belumMulai = (s) => Date.parse(s.starts_at) > Date.now();
const belumSelesai = (s) => Date.parse(s.ends_at) > Date.now();
const tampil = () => sesi.filter((s) => !$('gedung').value || s.building_id === $('gedung').value);

function selStatus(s) {
  const wadah = buat('div', 'tumpuk');
  if (s.is_cancelled) {
    wadah.append(buat('span', 'label label-batal', 'Dibatalkan'), buat('span', 'kecil redup', s.cancel_reason));
    return wadah;
  }
  wadah.append(buat('span', `label hadir-${s.status}`, STATUS_HADIR[s.status]));
  if (s.checked_in_at) {
    wadah.append(buat('span', 'kecil redup', `Absen ${jamWita(s.checked_in_at)}${s.late_minutes ? `, terlambat ${s.late_minutes} menit` : ''}`));
  }
  if (s.needs_substitute && belumSelesai(s)) wadah.append(buat('strong', 'kecil teks-penting', 'Perlu pengganti'));
  return wadah;
}

function barisSesi(s) {
  const kelas = buat('div', 'tumpuk');
  kelas.append(buat('strong', '', namaKelas(s)), buat('span', 'kecil redup', `${s.room_name}, ${s.building_name}`));

  const tutor = buat('div', 'tumpuk');
  tutor.append(buat('span', '', s.assigned_tutor_name));
  if (s.is_substituted) {
    const sebab = s.original_status ? ` (${STATUS_HADIR[s.original_status]})` : '';
    tutor.append(buat('span', 'kecil redup', `Menggantikan ${s.original_tutor_name}${sebab}`));
  }

  const jamSel = buat('div', 'tumpuk');
  jamSel.append(buat('strong', '', waktu(s)), buat('span', 'kecil redup', namaJam({ program: s.program, name: s.slot_name })));

  const pilih = buat('label', 'pilihan');
  if (!s.is_cancelled) {
    const c = buat('input');
    c.type = 'checkbox';
    c.checked = dipilih.has(s.session_id);
    c.setAttribute('aria-label', `Pilih ${nama(s)}`);
    c.addEventListener('change', () => {
      dipilih[c.checked ? 'add' : 'delete'](s.session_id);
      perbaruiPilihan();
    });
    pilih.append(c);
  }

  const aksi = buat('div', 'aksi');
  if (s.is_cancelled) {
    if (belumMulai(s)) aksi.append(tombolAksi('Pulihkan', nama(s), (b) => pulihkan(s, b)));
  } else {
    if (belumSelesai(s) && !s.checked_in_at) aksi.append(tombolAksi('Ganti tutor', nama(s), () => bukaPengganti(s)));
    if (!belumMulai(s)) aksi.append(tombolAksi('Perbaiki status', nama(s), () => bukaPerbaiki(s)));
    aksi.append(tombolAksi('Batalkan', nama(s), () => bukaBatal([s])));
  }
  const tr = barisTabel([['Pilih', pilih], ['Jam', jamSel], ['Kelas', kelas], ['Tutor', tutor], ['Status', selStatus(s)], ['Tindakan', aksi]]);
  tr.classList.toggle('batal', s.is_cancelled);
  return tr;
}

function perbaruiPilihan() {
  const n = dipilih.size;
  $('bilah').hidden = n === 0;
  $('jumlah-pilih').textContent = `${n} sesi dipilih`;
  const bisa = tampil().filter((s) => !s.is_cancelled);
  $('pilih-semua').checked = bisa.length > 0 && bisa.every((s) => dipilih.has(s.session_id));
  $('pilih-semua').indeterminate = n > 0 && !$('pilih-semua').checked;
}

function gambar() {
  const daftar = tampil();
  dipilih = new Set(daftar.filter((s) => !s.is_cancelled && dipilih.has(s.session_id)).map((s) => s.session_id));
  $('baris').replaceChildren(...daftar.map(barisSesi));
  $('tabel').hidden = daftar.length === 0;
  $('kosong').hidden = daftar.length > 0;
  $('kosong').textContent = sesi.length > 0 ? 'Tidak ada sesi di gedung ini pada tanggal ini'
    : `Tidak ada sesi pada tanggal ini${hariMengajar(tanggal) ? '' : '. Hari mengajar adalah Senin sampai Kamis.'}`;
  $('batal-semua').hidden = !sesi.some((s) => !s.is_cancelled);
  const perlu = sesi.filter((s) => s.needs_substitute && belumSelesai(s)).length;
  pesanForm($('perlu'), perlu ? `${perlu} sesi perlu tutor pengganti karena tutornya sakit atau izin.` : '');
  perbaruiPilihan();
}

function isiGedung() {
  const lama = $('gedung').value;
  const ada = new Map(sesi.map((s) => [s.building_id, s.building_name]));
  $('gedung').replaceChildren(new Option('Semua gedung', ''),
    ...[...ada].sort((a, b) => a[1].localeCompare(b[1], 'id')).map(([id, n]) => new Option(n, id)));
  $('gedung').value = ada.has(lama) ? lama : '';
}

async function muat() {
  const ke = permintaan += 1;
  $('tanggal').value = tanggal;
  $('judul-tanggal').textContent = tampilHari(tanggal);
  $('gagal').hidden = true;
  $('hasil').setAttribute('aria-busy', 'true');
  const hasil = await listSessions({ date: tanggal });
  if (ke !== permintaan) return; // tanggal sudah diganti lagi
  $('hasil').setAttribute('aria-busy', 'false');
  $('hasil').hidden = !hasil.ok; // jangan tampilkan sesi tanggal lain di bawah judul baru
  if (!hasil.ok) {
    $('gagal-teks').textContent = hasil.error.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(hasil.error, profil);
  }
  sesi = hasil.data;
  isiGedung();
  gambar();
}

function pindah(baru) {
  tanggal = baru;
  dipilih.clear();
  // Sesi tanggal lama tidak boleh terlihat di bawah judul tanggal baru, terutama saat koneksi lambat
  sesi = [];
  for (const n of ['tabel', 'bilah', 'batal-semua', 'perlu']) $(n).hidden = true;
  $('hasil').hidden = false;
  $('kosong').hidden = false;
  $('kosong').textContent = 'Memuat sesi...';
  history.replaceState(null, '', `./sesi.html?tanggal=${tanggal}`);
  muat();
}

async function pulihkan(s, tombol) {
  const hasil = await selamaMengirim(tombol, 'Memulihkan...', () => restoreSession(s.session_id));
  toast(hasil.ok ? 'Sesi dipulihkan' : hasil.error.code === 'SESSION_CONFLICT'
    ? 'Tidak bisa dipulihkan: tutor atau ruangannya sudah dipakai sesi lain pada jam itu.' : hasil.error.message, hasil.ok);
  if (!hasil.ok) await periksaAksesUlang(hasil.error, profil);
  muat();
}

// ----- Pengganti -----
const formGanti = $('form-ganti');
let diganti = null;

async function bukaPengganti(s) {
  diganti = s;
  formGanti.reset();
  tampilkanSalah(formGanti, {});
  pesanForm($('pesan-ganti'));
  $('info-ganti').textContent = `${nama(s)}. Tutor sekarang: ${s.assigned_tutor_name}.${belumMulai(s) || ['sakit', 'izin'].includes(s.status) ? '' : ` Kelas sudah mulai, jadi ${s.assigned_tutor_name} akan dicatat Tidak Hadir.`}`;
  const pilihan = formGanti.elements.pengganti;
  pilihan.replaceChildren(new Option('Memuat...', ''));
  $('dialog-ganti').showModal();
  const hasil = await listTutors();
  if (diganti !== s) return;
  if (!hasil.ok) {
    pilihan.replaceChildren(new Option('Pilih...', ''));
    pesanForm($('pesan-ganti'), hasil.error.message);
    return periksaAksesUlang(hasil.error, profil);
  }
  // Tanda ini hanya membantu memilih; bentrok tetap diputuskan database
  const sibuk = (id) => sesi.find((x) => !x.is_cancelled && x.assigned_tutor_id === id
    && x.starts_at < s.ends_at && s.starts_at < x.ends_at);
  const calon = hasil.data.filter((t) => t.is_active && t.id !== s.assigned_tutor_id).map((t) => {
    const x = sibuk(t.id);
    const catatan = [t.id === s.original_tutor_id && 'tutor asal', x && `mengajar di ${x.room_name}`].filter(Boolean).join(', ');
    return { x, opsi: new Option(t.full_name + (catatan ? ` (${catatan})` : ''), t.id) };
  }).sort((a, b) => Boolean(a.x) - Boolean(b.x)); // yang kosong lebih dulu
  pilihan.replaceChildren(new Option('Pilih...', ''), ...calon.map((c) => c.opsi));
  if (!calon.length) pesanForm($('pesan-ganti'), 'Belum ada tutor aktif lain. Tambahkan dulu di menu Pengguna.');
}

formGanti.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = formGanti.querySelector('[type=submit]');
  if (tombol.disabled) return;
  pesanForm($('pesan-ganti'));
  const tutor = formGanti.elements.pengganti;
  if (tampilkanSalah(formGanti, tutor.value ? {} : { pengganti: 'Pilih tutor pengganti.' })) return;
  const s = diganti;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => (
    setSubstitute(s.session_id, tutor.value, formGanti.elements['alasan-ganti'].value.trim())));
  if (!hasil.ok) {
    if (['TUTOR_CONFLICT', 'TUTOR_ABSENT', 'TUTOR_INACTIVE'].includes(hasil.error.code)) {
      tampilkanSalah(formGanti, { pengganti: hasil.error.message });
    } else pesanForm($('pesan-ganti'), hasil.error.message);
    return periksaAksesUlang(hasil.error, profil);
  }
  $('dialog-ganti').close();
  toast('Tutor pengganti tersimpan');
  muat();
});
$('dialog-ganti').addEventListener('close', () => { diganti = null; });

// ----- Perbaikan status -----
const formPerbaiki = $('form-perbaiki');
let diperbaiki = null;

/** Tutor yang sudah digantikan tidak mengajar, jadi tidak bisa dicatat hadir. */
function sesuaikanPerbaiki() {
  const el = formPerbaiki.elements;
  const digantikan = el['tutor-perbaiki'].value !== diperbaiki.assigned_tutor_id;
  const hadir = el['status-perbaiki'].querySelector('[value=hadir]');
  hadir.disabled = digantikan;
  if (digantikan && el['status-perbaiki'].value === 'hadir') el['status-perbaiki'].value = '';
  $('kolom-jam-perbaiki').hidden = el['status-perbaiki'].value !== 'hadir';
}

function bukaPerbaiki(s) {
  diperbaiki = s;
  formPerbaiki.reset();
  tampilkanSalah(formPerbaiki, {});
  pesanForm($('pesan-perbaiki'));
  const el = formPerbaiki.elements;
  const jejak = s.is_substituted && s.original_status;
  $('info-perbaiki').textContent = `${nama(s)}. Status sekarang: ${s.assigned_tutor_name} ${STATUS_HADIR[s.status]}${jejak ? `, ${s.original_tutor_name} ${STATUS_HADIR[s.original_status]}` : ''}.`;
  el['tutor-perbaiki'].replaceChildren(new Option(s.assigned_tutor_name, s.assigned_tutor_id),
    ...(jejak ? [new Option(`${s.original_tutor_name} (digantikan)`, s.original_tutor_id)] : []));
  $('kolom-tutor-perbaiki').hidden = !jejak;
  el['jam-perbaiki'].value = s.checked_in_at ? jamWita(s.checked_in_at).replace('.', ':') : '';
  sesuaikanPerbaiki();
  $('dialog-perbaiki').showModal();
}
for (const n of ['tutor-perbaiki', 'status-perbaiki']) $(n).addEventListener('change', sesuaikanPerbaiki);

formPerbaiki.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = formPerbaiki.querySelector('[type=submit]');
  if (tombol.disabled) return;
  pesanForm($('pesan-perbaiki'));
  const el = formPerbaiki.elements;
  const pilihan = el['status-perbaiki'].value, hadir = pilihan === 'hadir';
  const arrival = el['jam-perbaiki'].value, reason = el['alasan-perbaiki'].value.trim();
  const salah = {};
  if (!pilihan) salah['status-perbaiki'] = 'Pilih status yang benar.';
  if (hadir && !arrival) salah['jam-perbaiki'] = 'Isi jam datang.';
  if (reason.length < 3) salah['alasan-perbaiki'] = 'Isi alasan minimal 3 karakter.';
  if (tampilkanSalah(formPerbaiki, salah)) return;
  const s = diperbaiki;
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => correctAttendance({
    sessionId: s.session_id, tutorId: el['tutor-perbaiki'].value, reason, ...(hadir ? { arrival } : { status: pilihan }) }));
  if (!hasil.ok) {
    if (hasil.error.code === 'ARRIVAL_INVALID') tampilkanSalah(formPerbaiki, { 'jam-perbaiki': 'Paling awal 60 menit sebelum kelas, sebelum kelas selesai, dan tidak di masa depan.' });
    else pesanForm($('pesan-perbaiki'), hasil.error.message);
    return periksaAksesUlang(hasil.error, profil);
  }
  $('dialog-perbaiki').close();
  toast('Status absen diperbaiki');
  muat();
});

// ----- Pembatalan -----
const formBatal = $('form-batal');
let dibatalkan = null; // { daftar, semua }

function bukaBatal(daftar, semua = false) {
  dibatalkan = { daftar, semua };
  formBatal.reset();
  tampilkanSalah(formBatal, {});
  pesanForm($('pesan-batal'));
  const n = daftar.length;
  $('judul-batal').textContent = semua ? `Batalkan semua ${n} sesi, ${tampilHari(tanggal)}?`
    : n === 1 ? 'Batalkan sesi ini?' : `Batalkan ${n} sesi?`;
  $('info-batal').textContent = semua ? 'Berlaku untuk semua gedung pada tanggal ini.' : n === 1 ? nama(daftar[0]) : '';
  const mulai = daftar.filter((s) => !belumMulai(s)).length;
  const absen = daftar.filter((s) => s.checked_in_at).length;
  pesanForm($('awas-batal'), [
    mulai && `${mulai} sesi sudah mulai atau selesai, jadi pembatalannya tidak bisa dipulihkan.`,
    absen && `${absen} sesi sudah diabsen, dan absensinya tidak akan dihitung.`,
  ].filter(Boolean).join(' '));
  $('dialog-batal').showModal();
}

formBatal.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = formBatal.querySelector('[type=submit]');
  if (tombol.disabled) return;
  pesanForm($('pesan-batal'));
  const reason = formBatal.elements['alasan-batal'].value.trim();
  if (tampilkanSalah(formBatal, reason.length < 3 ? { 'alasan-batal': 'Isi alasan minimal 3 karakter.' } : {})) return;
  const { daftar, semua } = dibatalkan;
  const hasil = await selamaMengirim(tombol, 'Membatalkan...', () => cancelSessions(
    semua ? { reason, date: tanggal } : { reason, sessionIds: daftar.map((s) => s.session_id) }));
  if (!hasil.ok) {
    pesanForm($('pesan-batal'), hasil.error.code === 'NOT_FOUND' ? 'Sesi ini sudah dibatalkan orang lain.' : hasil.error.message);
    return periksaAksesUlang(hasil.error, profil);
  }
  $('dialog-batal').close();
  toast(`${hasil.data} sesi dibatalkan`);
  dipilih.clear();
  muat();
});

for (const n of ['ganti', 'perbaiki', 'batal']) $(`tutup-${n}`).addEventListener('click', () => $(`dialog-${n}`).close());
$('batal-semua').addEventListener('click', () => bukaBatal(sesi.filter((s) => !s.is_cancelled), true));
$('batal-pilih').addEventListener('click', () => bukaBatal(sesi.filter((s) => dipilih.has(s.session_id))));
$('pilih-semua').addEventListener('change', () => {
  dipilih = new Set($('pilih-semua').checked ? tampil().filter((s) => !s.is_cancelled).map((s) => s.session_id) : []);
  gambar();
});
$('gedung').addEventListener('change', gambar);
$('tanggal').addEventListener('change', () => { if (tanggalSah($('tanggal').value)) pindah($('tanggal').value); });
$('sebelum').addEventListener('click', () => pindah(hariMengajarLain(tanggal, -1)));
$('sesudah').addEventListener('click', () => pindah(hariMengajarLain(tanggal, 1)));
$('hari-ini').addEventListener('click', () => pindah(hariIni()));
$('ulang').addEventListener('click', muat);
await muat();
