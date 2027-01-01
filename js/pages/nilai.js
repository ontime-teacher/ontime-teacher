// Input Nilai, dipakai tutor dan staf. Nilai tersimpan sendiri begitu kotaknya ditinggalkan.
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=8c1f2d8';
import { listPeriods, listSchedules } from '../services/periods.js?v=8c1f2d8';
import { listEnrollments } from '../services/siswa.js?v=8c1f2d8';
import { getGrades, listGradeClasses, saveGrades } from '../services/nilai.js?v=8c1f2d8';
import { SARAN_AWAL, SARAN_HARIAN, bacaNilai, kunciNilai, nilaiPekan, pekanKini, saranUjian, sudahBerhenti } from '../lib/nilai.js?v=8c1f2d8';
import { hariIni, jamWita, tambahHari, tampilTanggal } from '../lib/tanggal.js?v=8c1f2d8';
import { barisTabel, buat } from '../ui/dom.js?v=8c1f2d8';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=8c1f2d8';
import { gambarJalur, ingatPeriode, periodeAwal, pilihanPeriode } from '../ui/periode.js?v=8c1f2d8';

const $ = (id) => document.getElementById(id);
pasangPitaOffline();
const profil = await jagaHalaman();
const staf = profil.role === 'staff_akademik';
const alamat = new URLSearchParams(location.search);
let periode = new Map(), idPeriode = '', kelas = [], dipilih = null, data = null, pekan = Number(alamat.get('minggu')) || 0, permintaan = 0;
/** Kelas di periode yang sedang dipilih. */
const kelasPeriode = () => kelas.filter((k) => k.period_id === idPeriode);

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

// ----- Pilihan periode, kelas, pelajaran -----
function samakanPilihan() {
  const ada = kelasPeriode();
  $('periode').value = idPeriode;
  $('kelas').replaceChildren(...[...new Set(ada.map((k) => k.class_code))].map((x) => new Option(x, x)));
  $('pelajaran').replaceChildren(...ada.filter((k) => k.class_code === dipilih?.class_code).map((k) => new Option(k.subject_name, k.subject)));
  $('kelas').disabled = $('pelajaran').disabled = !dipilih;
  if (!dipilih) return;
  $('kelas').value = dipilih.class_code;
  $('pelajaran').value = dipilih.subject;
}
/** Kelas yang paling mirip dengan pilihan sebelumnya, supaya tidak perlu memilih ulang. */
const termirip = (daftar, kode, mapel) => daftar.find((k) => k.class_code === kode && k.subject === mapel)
  ?? daftar.find((k) => k.class_code === kode) ?? daftar[0] ?? null;
async function pindah(baru, k) {
  if (!(await bolehPindah())) return samakanPilihan();
  idPeriode = baru;
  dipilih = k;
  data = null;
  pekan = 0;
  lupakan();
  samakanPilihan();
  history.replaceState(null, '', `./nilai.html?${new URLSearchParams(k ? { periode: baru, kelas: k.class_code, pelajaran: k.subject } : { periode: baru })}`);
  await muat();
}
$('periode').addEventListener('change', () => {
  const baru = $('periode').value;
  pindah(baru, termirip(kelas.filter((k) => k.period_id === baru), dipilih?.class_code, dipilih?.subject));
});
$('kelas').addEventListener('change', () => pindah(idPeriode, termirip(kelasPeriode(), $('kelas').value, dipilih.subject)));
$('pelajaran').addEventListener('change', () => pindah(idPeriode, termirip(kelasPeriode(), dipilih.class_code, $('pelajaran').value)));

/** Staf melihat semua periode, termasuk Draf. Tutor hanya periode yang punya kelasnya. */
async function muatPilihan() {
  const [k, p] = await Promise.all([listGradeClasses(), staf ? listPeriods() : null]);
  const salah = [k, p].find((h) => h && !h.ok);
  if (salah) return salah;
  kelas = k.data;
  const batas = tambahHari(hariIni(), -120); // sama dengan list_grade_classes
  const rows = staf ? p.data.rows.filter((x) => x.end_date >= batas)
    : [...new Map(kelas.map((x) => [x.period_id, { id: x.period_id, name: x.period_name, status: x.status, start_date: x.start_date }])).values()];
  periode = new Map(rows.map((x) => [x.id, x]));
  $('periode').replaceChildren(...rows.map(pilihanPeriode));
  idPeriode = periodeAwal(rows, idPeriode || alamat.get('periode'), hariIni());
  dipilih = termirip(kelasPeriode(), dipilih?.class_code ?? alamat.get('kelas'), dipilih?.subject ?? alamat.get('pelajaran'));
  samakanPilihan();
  return k;
}

function tampilkanKosong(teks, ...tautan) {
  $('kosong-teks').textContent = teks;
  $('kosong-aksi').replaceChildren(...tautan.map(([ke, nama, ikon]) => {
    const a = buat('a', `tombol berikon ikon-${ikon}`, nama);
    a.href = `./${ke}.html${idPeriode ? `?periode=${idPeriode}` : ''}`;
    return a;
  }));
  $('kosong').hidden = false;
}
const KE_JADWAL = ['jadwal', 'Buka jadwal', 'jadwal'], KE_SISWA = ['siswa', 'Buka data siswa', 'lihat'];
/** Menjelaskan mengapa periode ini belum punya kelas yang bisa dinilai. Hasil: galat, bila ada. */
async function jelaskanKosong(ke) {
  if (!staf) return tampilkanKosong('Belum ada kelas untuk Anda. Kelas muncul di sini setelah jadwalnya diaktifkan Staff Akademik.');
  const p = periode.get(idPeriode);
  if (!p) return tampilkanKosong('Belum ada periode. Buat periode dulu di menu Jadwal.', KE_JADWAL);
  if (p.status !== 'draf') return tampilkanKosong('Periode ini tidak punya kelas yang bisa dinilai.', KE_JADWAL);
  const [s, j] = await Promise.all([listEnrollments(idPeriode), listSchedules(idPeriode)]);
  if (ke !== permintaan) return null;
  const salah = [s, j].find((h) => !h.ok);
  if (salah) return salah.error;
  tampilkanKosong(j.data.length
    ? `${p.name} belum diaktifkan. Sudah ada ${j.data.length} baris jadwal dan ${s.data.length} siswa. Nilai bisa diisi setelah periodenya diaktifkan di menu Jadwal, karena saat itulah tanggal pertemuannya dibuat.`
    : `${p.name} belum punya jadwal. Isi jadwalnya dulu, lalu aktifkan periodenya supaya nilai bisa diisi.`, KE_JADWAL, KE_SISWA);
  return null;
}

async function muat() {
  const ke = permintaan += 1;
  for (const x of ['gagal', 'isi', 'kosong']) $(x).hidden = true;
  $('memuat-nilai').hidden = false;
  let salah = null;
  if (!periode.size) { const h = await muatPilihan(); if (!h.ok) salah = h.error; }
  if (!salah) {
    if (staf) gambarJalur($('jalur'), idPeriode, 'nilai'); else ingatPeriode(idPeriode);
    if (dipilih) {
      const h = await getGrades(dipilih);
      if (ke !== permintaan) return;
      if (h.ok) data = h.data; else salah = h.error;
    } else {
      salah = await jelaskanKosong(ke) ?? null;
      if (ke !== permintaan) return;
    }
  }
  $('memuat-nilai').hidden = true;
  $('saringan').hidden = !periode.size;
  if (salah) {
    $('gagal-teks').textContent = salah.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(salah, profil);
  }
  if (!dipilih) return;
  if (!data.students.length) {
    return staf ? tampilkanKosong(`Belum ada siswa di kelas ${dipilih.class_code}. Tambahkan di menu Data Siswa dengan kode kelas yang sama persis.`, KE_SISWA)
      : tampilkanKosong('Belum ada siswa di kelas ini. Hubungi Staff Akademik.');
  }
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
