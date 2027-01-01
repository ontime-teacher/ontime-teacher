// PG-013 Rekap Bulanan
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=3353f80';
import { getMonthlyRecap, listRecapDetails } from '../services/recap.js?v=3353f80';
import { listTutors } from '../services/users.js?v=3353f80';
import { PROGRAM, namaJam, namaKelas } from '../lib/jadwal.js?v=3353f80';
import { KOLOM_REKAP, keCsv, keLembar, namaFile, sesiUntuk } from '../lib/rekap.js?v=3353f80';
import { STATUS_HADIR, persen } from '../lib/status.js?v=3353f80';
import { jamWita, tampilBulan, tampilTanggal } from '../lib/tanggal.js?v=3353f80';
import { pasangBulan } from '../ui/bulan.js?v=3353f80';
import { barisTabel, buat } from '../ui/dom.js?v=3353f80';
import { pesanForm, selamaMengirim } from '../ui/formulir.js?v=3353f80';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=3353f80';

const $ = (id) => document.getElementById(id);
pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });

const alamat = new URLSearchParams(location.search);
let program = Object.hasOwn(PROGRAM, alamat.get('program')) ? alamat.get('program') : '';
let tutor = /^[0-9a-f-]{36}$/.test(alamat.get('tutor') ?? '') ? alamat.get('tutor') : '';
let tampil = null; // { bulan, program, rekap }: persis yang terlihat, dan itu pula yang diunduh
let permintaan = 0;

function barisRekap(r) {
  const tr = barisTabel([['Nama', buat('strong', '', r.full_name)], ...KOLOM_REKAP.map(([k, judul]) => {
    if (k === 'on_time_pct') return [judul, persen(r[k])];
    if (!r[k]) return [judul, '0'];
    const b = buat('button', 'tombol-angka', String(r[k]));
    b.type = 'button';
    b.setAttribute('aria-label', `${judul} ${r[k]}, ${r.full_name}. Lihat rincian`);
    b.addEventListener('click', () => bukaRincian(r, k, judul));
    return [judul, b];
  })]);
  return tr;
}

async function muat() {
  const ke = permintaan += 1;
  tampil = null;
  for (const id of ['gagal', 'hasil', 'kosong']) $(id).hidden = true;
  $('memuat-rekap').hidden = false;
  $('xlsx').disabled = $('csv').disabled = true;
  const minta = { bulan, program };
  const hasil = await getMonthlyRecap({ month: bulan, program, tutorId: tutor });
  if (ke !== permintaan) return;
  $('memuat-rekap').hidden = true;
  if (!hasil.ok) {
    $('gagal-teks').textContent = hasil.error.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(hasil.error, profil);
  }
  tampil = { ...minta, rekap: hasil.data };
  $('baris').replaceChildren(...hasil.data.map(barisRekap));
  $('hasil').hidden = hasil.data.length === 0;
  $('kosong').hidden = hasil.data.length > 0;
  $('xlsx').disabled = $('csv').disabled = hasil.data.length === 0;
  const jumlah = (k) => hasil.data.reduce((n, r) => n + r[k], 0);
  pesanForm($('belum-final'), [
    jumlah('needs_review') && `${jumlah('needs_review')} absen masih perlu dicek`,
    jumlah('unfinalized') && `${jumlah('unfinalized')} sesi belum punya status akhir`,
  ].filter(Boolean).join(' dan ').replace(/.$/, '$&, jadi angka di bawah masih bisa berubah.'));
}

// ----- Rincian -----
let rincianKe = 0;
async function bukaRincian(r, kunci, judul) {
  const ke = rincianKe += 1;
  const { bulan: month, program: prog } = tampil;
  $('judul-rincian').textContent = `${judul}: ${r.full_name}`;
  $('info-rincian').textContent = `${tampilBulan(month)}${prog ? `, ${PROGRAM[prog]}` : ''}`;
  $('baris-rincian').replaceChildren();
  $('tabel-rincian').hidden = true;
  $('pesan-rincian').hidden = false;
  $('pesan-rincian').textContent = 'Memuat...';
  if (!$('dialog-rincian').open) $('dialog-rincian').showModal();
  const hasil = await listRecapDetails({ tutorId: r.tutor_id, month, program: prog });
  if (ke !== rincianKe) return;
  if (!hasil.ok) {
    $('pesan-rincian').textContent = hasil.error.message;
    return periksaAksesUlang(hasil.error, profil);
  }
  const daftar = sesiUntuk(kunci, r.tutor_id, hasil.data);
  $('baris-rincian').replaceChildren(...daftar.map((s) => {
    const waktu = buat('div', 'tumpuk');
    waktu.append(buat('strong', '', tampilTanggal(s.session_date)), buat('span', 'kecil redup', `${jamWita(s.starts_at)}-${jamWita(s.ends_at)}, ${namaJam({ program: s.program, name: s.slot_name })}`));
    const kelas = buat('div', 'tumpuk');
    kelas.append(buat('span', '', namaKelas(s)), buat('span', 'kecil redup', `${s.room_name}, ${s.building_name}`));
    const bertugas = s.assigned_tutor_id === r.tutor_id;
    const st = bertugas ? s.status : s.original_status;
    const status = buat('div', 'tumpuk');
    if (st) status.append(buat('span', `label hadir-${st}`, STATUS_HADIR[st]));
    if (bertugas && s.checked_in_at) status.append(buat('span', 'kecil', `Absen ${jamWita(s.checked_in_at)}${s.late_minutes ? `, terlambat ${s.late_minutes} menit` : ''}`));
    if (s.is_substituted) status.append(buat('span', 'kecil', bertugas ? `Menggantikan ${s.original_tutor_name}` : `Digantikan ${s.assigned_tutor_name}`));
    if (bertugas && s.review_status === 'perlu_dicek') status.append(buat('span', 'label perlu-dicek', 'Perlu Dicek'));
    return barisTabel([['Waktu', waktu], ['Kelas', kelas], ['Status', status]]);
  }));
  $('tabel-rincian').hidden = daftar.length === 0;
  $('pesan-rincian').hidden = daftar.length > 0;
  $('pesan-rincian').textContent = 'Datanya baru saja berubah. Tutup, lalu muat ulang rekap.';
}
$('tutup-rincian').addEventListener('click', () => $('dialog-rincian').close());
$('dialog-rincian').addEventListener('close', () => { rincianKe += 1; });

// ----- Unduhan -----
function unduh(blob, nama) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nama;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
$('csv').addEventListener('click', () => {
  unduh(new Blob([keCsv(tampil.rekap)], { type: 'text/csv;charset=utf-8' }), namaFile(tampil.bulan, 'csv'));
});
$('xlsx').addEventListener('click', async () => {
  const { rekap, bulan: b } = tampil;
  try {
    await selamaMengirim($('xlsx'), 'Membuat file...', async () => {
      const { default: tulis } = await import('../vendor/write-excel-file.js?v=3353f80');
      const blob = await tulis(keLembar(rekap), { sheet: `Rekap ${b}`, stickyRowsCount: 1, columns: [{ width: 30 }, ...KOLOM_REKAP.map(() => ({ width: 12 }))] }).toBlob();
      unduh(blob, namaFile(b, 'xlsx'));
    });
  } catch { toast('File Excel gagal dibuat. Periksa internet lalu coba lagi, atau unduh CSV.', false); }
});

// ----- Saringan -----
function catatAlamat() {
  const q = new URLSearchParams({ bulan });
  if (program) q.set('program', program);
  if (tutor) q.set('tutor', tutor);
  history.replaceState(null, '', `./rekap.html?${q}`);
}
let bulan = pasangBulan(alamat.get('bulan'), (b) => { bulan = b; catatAlamat(); muat(); });
$('program').append(...Object.entries(PROGRAM).map(([k, v]) => new Option(v, k)));
$('program').value = program;
$('program').addEventListener('change', () => { program = $('program').value; catatAlamat(); muat(); });
$('tutor').addEventListener('change', () => { tutor = $('tutor').value; catatAlamat(); muat(); });
$('ulang').addEventListener('click', muat);
listTutors().then((h) => {
  if (h.ok) $('tutor').append(...h.data.map((t) => new Option(t.is_active ? t.full_name : `${t.full_name} (nonaktif)`, t.id)));
  if (tutor && ![...$('tutor').options].some((o) => o.value === tutor)) $('tutor').append(new Option('Tutor terpilih', tutor));
  $('tutor').value = tutor;
});
await muat();
