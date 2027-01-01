// Rekap Nilai: rata-rata tiap minggu, nilai yang masih kosong, dan unduhan Excel satu periode.
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=8c1f2d8';
import { listPeriods } from '../services/periods.js?v=8c1f2d8';
import { getGradeRecap } from '../services/nilai.js?v=8c1f2d8';
import { belumDiisi, hasilPekan, lembarNilai, namaFileNilai, pelajaranKelas } from '../lib/rekap-nilai.js?v=8c1f2d8';
import { hariIni, tampilTanggal } from '../lib/tanggal.js?v=8c1f2d8';
import { barisTabel, buat } from '../ui/dom.js?v=8c1f2d8';
import { selamaMengirim } from '../ui/formulir.js?v=8c1f2d8';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=8c1f2d8';
import { gambarJalur, periodeAwal, pilihanPeriode } from '../ui/periode.js?v=8c1f2d8';
import { unduh } from '../ui/unduh.js?v=8c1f2d8';

const $ = (id) => document.getElementById(id);
pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
let periode = new Map(), pilihan = new URLSearchParams(location.search).get('periode') ?? '', data = [], permintaan = 0;

async function muat() {
  const ke = permintaan += 1;
  for (const x of ['gagal', 'isi', 'kosong']) $(x).hidden = true;
  $('memuat-rekap').hidden = false;
  $('xlsx').disabled = true;
  let salah = null;
  if (!periode.size) {
    const h = await listPeriods();
    if (h.ok) {
      periode = new Map(h.data.rows.map((p) => [p.id, p]));
      pilihan = periodeAwal(h.data.rows, pilihan, hariIni());
      $('periode').replaceChildren(...h.data.rows.map(pilihanPeriode));
      $('periode').value = pilihan;
    } else salah = h.error;
  }
  if (!salah && pilihan) {
    gambarJalur($('jalur'), pilihan, 'rekap-nilai');
    const h = await getGradeRecap(pilihan);
    if (ke !== permintaan) return;
    if (h.ok) data = h.data; else salah = h.error;
  }
  $('memuat-rekap').hidden = true;
  $('saringan').hidden = !periode.size;
  if (salah) {
    $('gagal-teks').textContent = salah.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(salah, profil);
  }
  const p = periode.get(pilihan), berisi = data.filter((k) => k.columns.length);
  const dulu = $('kelas').value;
  $('kelas').replaceChildren(...berisi.map((k) => new Option(k.class_code, k.class_code)));
  if (berisi.some((k) => k.class_code === dulu)) $('kelas').value = dulu;
  $('kelas').disabled = $('pelajaran').disabled = !berisi.length;
  const pesan = !p ? 'Belum ada periode. Buat periode dulu di menu Jadwal.'
    : p.status === 'draf' ? `${p.name} belum diaktifkan, jadi belum ada nilainya.`
      : !berisi.length ? 'Periode ini tidak punya kelas yang dinilai.'
        : data.every((k) => !k.students.length) ? 'Belum ada siswa di periode ini. Tambahkan di menu Data Siswa.' : '';
  $('kosong').textContent = pesan;
  $('kosong').hidden = !pesan;
  isiPelajaran();
  if (pesan) return;
  $('xlsx').disabled = false;
  $('isi').hidden = false;
  gambar();
  gambarBelum();
}

const kelasKini = () => data.find((k) => k.class_code === $('kelas').value);
function isiPelajaran() {
  const dulu = $('pelajaran').value, ada = kelasKini() ? pelajaranKelas(kelasKini()) : [];
  $('pelajaran').replaceChildren(...ada.map((x) => new Option(x.nama, x.kunci)));
  if (ada.some((x) => x.kunci === dulu)) $('pelajaran').value = dulu;
}

function gambar() {
  const kelas = kelasKini(), p = pelajaranKelas(kelas).find((x) => x.kunci === $('pelajaran').value), kini = hariIni();
  $('kepala').replaceChildren(buat('th', '', 'Nama'), ...p.pekan.map((w) => buat('th', '', `Minggu ${w}`)));
  const baris = kelas.students.map((s) => {
    const nama = buat('div', 'tumpuk');
    nama.append(buat('strong', '', s.full_name));
    if (s.stopped_on) nama.append(buat('span', 'kecil redup', `Berhenti mulai ${tampilTanggal(s.stopped_on)}`));
    return barisTabel([['Nama', nama], ...p.pekan.map((w) => {
      const h = hasilPekan(p, w, s, kini), isi = buat('div', 'tumpuk');
      isi.append(buat('strong', 'nilai-akhir', String(h.akhir ?? '-')));
      if (h.harian !== null || h.ujian !== null) isi.append(buat('span', 'kecil redup', `Harian ${h.harian ?? '-'}, Exam ${h.ujian ?? '-'}`));
      return [`Minggu ${w}`, isi];
    })]);
  });
  $('baris').replaceChildren(...(baris.length ? baris : [barisTabel([['Nama', 'Belum ada siswa di kelas ini']])]));
}

function gambarBelum() {
  const daftar = belumDiisi(data, hariIni());
  $('info-belum').textContent = daftar.length ? 'Sampai hari ini, di semua kelas periode ini. Siswa yang alpa tetap perlu diisi 0.' : 'Semua nilai sampai hari ini sudah terisi.';
  $('belum').replaceChildren(...daftar.map((b) => {
    const li = buat('li'), isi = buat('div', 'tumpuk'), a = buat('a', 'tombol tombol-kecil berikon ikon-koreksi', 'Buka nilai');
    isi.append(buat('strong', '', `${b.class_code}, ${b.nama}`), buat('span', 'kecil redup', `${b.jumlah} nilai kosong di Minggu ${b.pekan.join(', ')}, diisi ${b.tutors.join(' dan ') || 'tutor yang sudah tidak ada'}`));
    a.href = `./nilai.html?${new URLSearchParams({ periode: pilihan, kelas: b.class_code, pelajaran: b.subject, minggu: b.pekan[0] })}`;
    a.setAttribute('aria-label', `Buka nilai: ${b.class_code}, ${b.nama}, Minggu ${b.pekan.join(', ')}, ${b.tutors.join(' dan ')}`);
    li.append(isi, a);
    return li;
  }));
}

$('periode').addEventListener('change', () => {
  pilihan = $('periode').value;
  history.replaceState(null, '', `./rekap-nilai.html?periode=${pilihan}`);
  muat();
});
$('kelas').addEventListener('change', () => { isiPelajaran(); gambar(); });
$('pelajaran').addEventListener('change', gambar);
$('ulang').addEventListener('click', muat);
$('xlsx').addEventListener('click', async () => {
  const nama = namaFileNilai(periode.get(pilihan).name), isi = data;
  try {
    await selamaMengirim($('xlsx'), 'Membuat file...', async () => {
      const { default: tulis } = await import('../vendor/write-excel-file.js?v=8c1f2d8');
      unduh(await tulis(lembarNilai(isi, hariIni())).toBlob(), nama);
    });
  } catch { toast('File Excel gagal dibuat. Periksa internet lalu coba lagi.', false); }
});
await muat();
