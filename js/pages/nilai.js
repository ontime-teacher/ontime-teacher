// Input Nilai, dipakai tutor dan staf. Nilai tersimpan sendiri begitu kotaknya ditinggalkan.
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=5c4c0e2';
import { getGrades, listGradeClasses, saveGrades } from '../services/nilai.js?v=5c4c0e2';
import { SARAN_AWAL, SARAN_HARIAN, bacaNilai, kunciNilai, nilaiPekan, pekanKini, saranUjian, sudahBerhenti } from '../lib/nilai.js?v=5c4c0e2';
import { hariIni, jamWita, tampilTanggal } from '../lib/tanggal.js?v=5c4c0e2';
import { barisTabel, buat } from '../ui/dom.js?v=5c4c0e2';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=5c4c0e2';

const $ = (id) => document.getElementById(id);
pasangPitaOffline();
const profil = await jagaHalaman();
const staf = profil.role === 'staff_akademik';
const alamat = new URLSearchParams(location.search);
let kelas = [], dipilih = null, data = null, pekan = 0, permintaan = 0;
const idKelas = (k) => `${k.period_id}|${k.class_code}`;

// ----- Simpan otomatis -----
const belum = new Map(); // "idSiswa|jenis|tanggal" -> { enrollment_id, kind, date, score }
let mengirim = null, jeda = 0, salahSimpan = null, pukul = '';

function tampilkanStatus() {
  const cacat = document.querySelectorAll('#baris [aria-invalid=true]').length, s = $('status');
  s.className = `status-simpan${salahSimpan || cacat ? ' salah' : ''}`;
  s.textContent = salahSimpan ? `${belum.size} nilai belum tersimpan. ${salahSimpan.message}`
    : cacat ? `${cacat} nilai belum tersimpan. Isi angka bulat 0 sampai 100.`
      : belum.size ? 'Menyimpan...' : pukul ? `Semua nilai tersimpan, pukul ${pukul}` : 'Nilai tersimpan otomatis';
  const terkunci = salahSimpan?.code === 'GRADE_LOCKED';
  $('simpan-lagi').hidden = !salahSimpan;
  $('simpan-lagi').textContent = terkunci ? 'Muat ulang nilai' : 'Simpan lagi';
}
function jadwalkan(ms) {
  clearTimeout(jeda);
  jeda = setTimeout(simpan, ms);
}
/** Mengirim semua yang belum tersimpan. Hasil: true bila tidak ada yang tertinggal. */
async function simpan() {
  clearTimeout(jeda);
  if (mengirim) { await mengirim; return belum.size ? simpan() : true; }
  if (!belum.size) return true;
  const kirim = [...belum];
  salahSimpan = null;
  tampilkanStatus();
  mengirim = saveGrades(dipilih, kirim.map(([, n]) => n));
  const hasil = await mengirim;
  mengirim = null;
  if (!hasil.ok) {
    salahSimpan = hasil.error;
    tampilkanStatus();
    if (hasil.error.code === 'NETWORK') jadwalkan(15_000);
    await periksaAksesUlang(hasil.error, profil);
    return false;
  }
  for (const [k, n] of kirim) {
    const siswa = data.students.find((s) => s.id === n.enrollment_id);
    if (n.score === null) delete siswa.scores[kunciNilai(n)]; else siswa.scores[kunciNilai(n)] = n.score;
    if (belum.get(k) === n) belum.delete(k); // bila diketik lagi selama mengirim, tetap menunggu giliran
  }
  pukul = jamWita(Date.now());
  tampilkanStatus();
  return belum.size ? simpan() : true;
}
$('simpan-lagi').addEventListener('click', () => {
  if (salahSimpan?.code !== 'GRADE_LOCKED') return simpan();
  lupakan();
  muat();
});
function lupakan() {
  clearTimeout(jeda);
  belum.clear();
  salahSimpan = null;
  pukul = '';
}
addEventListener('online', simpan);
document.addEventListener('visibilitychange', () => { if (document.hidden) simpan(); });
addEventListener('beforeunload', (e) => { if (belum.size || document.querySelector('#baris [aria-invalid=true]')) e.preventDefault(); });

/** Sebelum pindah kelas: nilai yang tertinggal harus tersimpan dulu. */
async function bolehPindah() {
  if (document.querySelector('#baris [aria-invalid=true]')) { toast('Perbaiki dulu nilai yang bertanda merah.', false); return false; }
  if (await simpan()) return true;
  toast('Nilai belum tersimpan. Coba lagi sebelum pindah.', false);
  return false;
}

// ----- Pilihan kelas, pelajaran, pekan -----
function isiPelajaran() {
  const sama = kelas.filter((k) => idKelas(k) === $('kelas').value);
  $('pelajaran').replaceChildren(...sama.map((k) => new Option(k.subject_name, k.subject)));
  return sama;
}
function samakanPilihan() {
  $('kelas').value = idKelas(dipilih);
  isiPelajaran();
  $('pelajaran').value = dipilih.subject;
}
async function pilih(k) {
  if (!k) return;
  if (dipilih && !(await bolehPindah())) return samakanPilihan();
  dipilih = k;
  data = null;
  pekan = 0;
  lupakan();
  samakanPilihan();
  history.replaceState(null, '', `./nilai.html?${new URLSearchParams({ periode: k.period_id, kelas: k.class_code, pelajaran: k.subject })}`);
  await muat();
}
$('kelas').addEventListener('change', () => { const sama = isiPelajaran(); pilih(sama.find((k) => k.subject === dipilih?.subject) ?? sama[0]); });
$('pelajaran').addEventListener('change', () => pilih(kelas.find((k) => idKelas(k) === $('kelas').value && k.subject === $('pelajaran').value)));

async function muatKelas() {
  const hasil = await listGradeClasses();
  if (!hasil.ok) return hasil;
  kelas = hasil.data;
  const grup = new Map();
  for (const k of kelas) {
    if (!grup.has(k.period_id)) { const g = document.createElement('optgroup'); g.label = k.period_name; grup.set(k.period_id, g); }
    const g = grup.get(k.period_id);
    if (![...g.children].some((o) => o.value === idKelas(k))) g.append(new Option(k.class_code, idKelas(k)));
  }
  $('kelas').replaceChildren(...grup.values());
  const kini = hariIni(), q = (n) => alamat.get(n);
  dipilih = kelas.find((k) => k.period_id === q('periode') && k.class_code === q('kelas') && k.subject === q('pelajaran'))
    ?? kelas.find((k) => k.status === 'aktif' && k.start_date <= kini) ?? kelas[0] ?? null;
  if (dipilih) samakanPilihan();
  return hasil;
}

async function muat() {
  const ke = permintaan += 1;
  for (const x of ['gagal', 'isi', 'kosong']) $(x).hidden = true;
  $('memuat-nilai').hidden = false;
  let salah = null;
  if (!kelas.length) { const h = await muatKelas(); if (!h.ok) salah = h.error; }
  if (!salah && dipilih) {
    const h = await getGrades(dipilih);
    if (ke !== permintaan) return;
    if (h.ok) data = h.data; else salah = h.error;
  }
  $('memuat-nilai').hidden = true;
  $('saringan').hidden = !kelas.length;
  if (salah) {
    $('gagal-teks').textContent = salah.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(salah, profil);
  }
  const pesan = !dipilih ? (staf ? 'Belum ada kelas yang bisa dinilai. Aktifkan periode dulu di menu Jadwal.' : 'Belum ada kelas untuk Anda. Kelas muncul di sini setelah jadwalnya diaktifkan Staff Akademik.')
    : data.students.length ? '' : staf ? 'Belum ada siswa di kelas ini. Tambahkan di menu Siswa.' : 'Belum ada siswa di kelas ini. Hubungi Staff Akademik.';
  $('kosong').textContent = pesan;
  $('kosong').hidden = !pesan;
  if (pesan) return;
  const semua = [...new Set(data.columns.map((k) => k.week))].sort((a, b) => a - b);
  if (!semua.includes(pekan)) pekan = pekanKini(data.columns, hariIni());
  $('pekan').replaceChildren(...semua.map((w) => {
    const b = buat('button', '', `Minggu ${w}`);
    b.type = 'button';
    b.addEventListener('click', () => { 
      if (w === pekan) return;
      if (document.querySelector('#baris [aria-invalid=true]')) return toast('Perbaiki dulu nilai yang bertanda merah.', false);
      pekan = w;
      gambar();
      simpan();
    });
    return b;
  }));
  tampilkanSaran();
  $('isi').hidden = false;
  gambar();
}
$('ulang').addEventListener('click', muat);

function tampilkanSaran() {
  const baris = [...SARAN_HARIAN, ...saranUjian(dipilih.subject), ...(data.columns.some((k) => k.kind === 'awal') ? [SARAN_AWAL] : [])];
  $('saran').replaceChildren(...baris.map(([nama, isi]) => {
    const d = buat('div');
    d.append(buat('dt', '', nama), buat('dd', '', isi));
    return d;
  }));
}

// ----- Tabel -----
const bentukHari = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short' });
const bentukTanggal = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const judul = (k) => { const t = new Date(`${k.date}T00:00:00Z`); return k.kind === 'ujian' ? 'Exam' : `${bentukHari.format(t)} ${bentukTanggal.format(t)}`; };

function gambar() {
  const kolom = data.columns.filter((k) => k.week === pekan), kini = hariIni();
  [...$('pekan').children].forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === `Minggu ${pekan}`)));
  $('kepala').replaceChildren(buat('th', '', 'Nama'), ...kolom.map((k) => buat('th', '', judul(k))), buat('th', '', 'Rata-rata'));
  $('baris').replaceChildren(...data.students.map((s) => barisSiswa(s, kolom, kini)));
  const ket = [];
  if (kolom.some((k) => k.kind === 'awal')) ket.push('Senin pertama hanya dicatat dan tidak masuk rata-rata.');
  if (kolom.some((k) => !k.can_fill && k.opens_on > kini)) ket.push('Kotak abu-abu belum waktunya diisi.');
  if (kolom.some((k) => !k.can_fill && k.opens_on <= kini)) ket.push(dipilih.end_date < kini || dipilih.status !== 'aktif' ? 'Periode sudah berakhir. Untuk perbaikan, hubungi Staff Akademik.' : 'Kotak abu-abu yang sudah lewat diisi oleh tutor lain.');
  if (/^speaking \d$/.test(dipilih.subject)) ket.push('Rata-rata menggabungkan Speaking 1, Speaking 2, dan satu ujian bersama.');
  $('keterangan-nilai').textContent = ket.join(' ');
  tampilkanStatus();
}

function barisSiswa(s, kolom, kini) {
  const akhir = buat('strong', 'nilai-akhir');
  const kunci = (k) => `${s.id}|${kunciNilai(k)}`;
  const nilai = (k) => (belum.has(kunci(k)) ? belum.get(kunci(k)).score : s.scores[kunciNilai(k)] ?? null);
  const hitung = () => { akhir.textContent = nilaiPekan(kolom, s, nilai, s.partner[pekan], kini).akhir ?? '-'; };
  const sel = kolom.map((k) => {
    const henti = sudahBerhenti(s, k.date);
    if (!k.can_fill || henti) return [judul(k), buat('span', 'nilai-tetap', String((henti ? (k.opens_on <= kini ? 0 : null) : nilai(k)) ?? '-'))];
    const m = buat('input', 'masukan masukan-nilai');
    m.type = 'text';
    m.inputMode = 'numeric';
    m.maxLength = 3;
    m.autocomplete = 'off';
    m.value = nilai(k) ?? '';
    m.setAttribute('aria-label', `${judul(k)}, ${s.full_name}`);
    m.addEventListener('input', () => {
      const n = bacaNilai(m.value);
      if (n === undefined) belum.delete(kunci(k));
      else {
        m.removeAttribute('aria-invalid');
        if (n === (s.scores[kunciNilai(k)] ?? null) && !mengirim) belum.delete(kunci(k));
        else belum.set(kunci(k), { enrollment_id: s.id, kind: k.kind, date: k.date, score: n });
        jadwalkan(2500);
      }
      hitung();
      tampilkanStatus();
    });
    m.addEventListener('change', () => {
      if (bacaNilai(m.value) === undefined) { m.setAttribute('aria-invalid', 'true'); tampilkanStatus(); } else simpan();
    });
    m.addEventListener('focus', () => m.select());
    m.addEventListener('keydown', (e) => {
      // Enter dan panah turun-naik berpindah siswa di kolom yang sama, seperti di Excel
      const arah = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!arah) return;
      e.preventDefault();
      const td = m.closest('td'), tr = td.parentElement;
      let lain = tr;
      do lain = arah > 0 ? lain.nextElementSibling : lain.previousElementSibling; while (lain && !lain.children[td.cellIndex].querySelector('input'));
      if (lain) lain.children[td.cellIndex].querySelector('input').focus(); else m.blur();
    });
    return [judul(k), m];
  });
  const nama = buat('div', 'tumpuk');
  nama.append(buat('strong', '', s.full_name));
  if (s.stopped_on) nama.append(buat('span', 'kecil redup', `Berhenti mulai ${tampilTanggal(s.stopped_on)}`));
  hitung();
  return barisTabel([['Nama', nama], ...sel, ['Rata-rata', akhir]]);
}

await muat();
