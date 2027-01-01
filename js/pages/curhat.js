// Menu Curhat: staf mencatat kapan seorang tutor tidak bisa mengajar. Dipakai sebagai peringatan di susunan jadwal.
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=00aaee6';
import { deleteCurhat, listCurhat, saveCurhat } from '../services/curhat.js?v=00aaee6';
import { listTutors } from '../services/users.js?v=00aaee6';
import { sudahLewat, tampilHariCurhat, tampilJamCurhat } from '../lib/curhat.js?v=00aaee6';
import { hariIni, tampilTanggal } from '../lib/tanggal.js?v=00aaee6';
import { konfirmasi } from '../ui/dialog.js?v=00aaee6';
import { barisTabel, buat, tombolAksi } from '../ui/dom.js?v=00aaee6';
import { pesanForm, selamaMengirim, tampilkanSalah } from '../ui/formulir.js?v=00aaee6';
import { pasangPitaOffline, toast } from '../ui/kerangka.js?v=00aaee6';

const $ = (id) => document.getElementById(id);
const form = $('form-curhat'), el = form.elements;
const hari = [...form.querySelectorAll('[name=hari]')];
pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
let tutor = new Map(), diubah = null;

async function muat() {
  $('gagal').hidden = true;
  const [c, t] = await Promise.all([listCurhat(), listTutors()]);
  const salah = [c, t].find((h) => !h.ok);
  $('tambah').disabled = Boolean(salah);
  if (salah) {
    $('gagal-teks').textContent = salah.error.message;
    $('gagal').hidden = false;
    $('tabel').hidden = $('kosong').hidden = true;
    return periksaAksesUlang(salah.error, profil);
  }
  tutor = new Map(t.data.map((x) => [x.id, x]));
  const kini = hariIni(), nama = (x) => tutor.get(x.tutor_id)?.full_name ?? 'Tutor';
  const daftar = c.data.sort((a, b) => sudahLewat(a, kini) - sudahLewat(b, kini) || nama(a).localeCompare(nama(b), 'id'));
  $('baris').replaceChildren(...daftar.map((x) => {
    const waktu = buat('div', 'tumpuk'), berlaku = buat('div', 'tumpuk'), aksi = buat('div', 'aksi');
    waktu.append(buat('span', '', tampilHariCurhat(x.days)), buat('span', 'kecil redup', x.start_time ? tampilJamCurhat(x) : 'Seharian'));
    berlaku.append(buat('span', '', x.until ? `Sampai ${tampilTanggal(x.until)}` : 'Seterusnya'));
    if (sudahLewat(x, kini)) berlaku.append(buat('span', 'label', 'Sudah lewat'));
    aksi.append(tombolAksi('Ubah', `curhat ${nama(x)}`, () => bukaForm(x)), tombolAksi('Hapus', `curhat ${nama(x)}`, () => hapus(x, nama(x))));
    return barisTabel([['Tutor', buat('strong', '', nama(x))], ['Tidak bisa', waktu], ['Berlaku', berlaku], ['Alasan', x.private_reason], ['Tindakan', aksi]]);
  }));
  $('tabel').hidden = daftar.length === 0;
  $('kosong').hidden = daftar.length > 0;
}

const aturJam = () => { $('kolom-jam').hidden = el.waktu.value !== 'jam'; };
for (const r of el.waktu) r.addEventListener('change', aturJam);

function bukaForm(x = null) {
  diubah = x;
  form.reset();
  tampilkanSalah(form, {});
  $('salah-hari').textContent = '';
  pesanForm($('pesan-curhat'));
  $('judul-curhat').textContent = x ? 'Ubah curhat' : 'Catat curhat';
  el.tutor.replaceChildren(new Option('Pilih...', ''), ...[...tutor.values()].filter((t) => t.is_active || t.id === x?.tutor_id)
    .map((t) => new Option(t.is_active ? t.full_name : `${t.full_name} (nonaktif)`, t.id)));
  if (x) {
    el.tutor.value = x.tutor_id;
    for (const h of hari) h.checked = x.days.includes(Number(h.value));
    el.waktu.value = x.start_time ? 'jam' : 'seharian';
    el.mulai.value = x.start_time?.slice(0, 5) ?? '';
    el.selesai.value = x.end_time?.slice(0, 5) ?? '';
    el.alasan.value = x.private_reason;
    el.sampai.value = x.until ?? '';
  }
  aturJam();
  $('dialog-curhat').showModal();
}
$('tambah').addEventListener('click', () => bukaForm());
$('batal-curhat').addEventListener('click', () => $('dialog-curhat').close());

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const tombol = form.querySelector('[type=submit]');
  if (tombol.disabled) return;
  pesanForm($('pesan-curhat'));
  const perJam = el.waktu.value === 'jam', salah = {};
  const isi = {
    tutor_id: el.tutor.value, days: hari.filter((h) => h.checked).map((h) => Number(h.value)),
    start_time: perJam ? el.mulai.value : null, end_time: perJam ? el.selesai.value : null,
    until: el.sampai.value || null, private_reason: el.alasan.value.trim(),
  };
  if (!isi.tutor_id) salah.tutor = 'Pilih tutor.';
  if (perJam && !isi.start_time) salah.mulai = 'Isi jam mulai.';
  if (perJam && !isi.end_time) salah.selesai = 'Isi jam selesai.';
  else if (perJam && isi.start_time && isi.end_time <= isi.start_time) salah.selesai = 'Jam selesai harus setelah jam mulai.';
  if (isi.private_reason.length < 3) salah.alasan = 'Isi alasan minimal 3 karakter.';
  if (el.sampai.validity.badInput) salah.sampai = 'Tanggal belum lengkap.';
  else if (isi.until && isi.until < hariIni() && isi.until !== diubah?.until) salah.sampai = 'Tanggal ini sudah lewat.';
  $('salah-hari').textContent = isi.days.length ? '' : 'Pilih minimal satu hari.';
  if (tampilkanSalah(form, salah)) return;
  if (!isi.days.length) return hari[0].focus();
  const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => saveCurhat(diubah?.id, isi));
  if (!hasil.ok) {
    pesanForm($('pesan-curhat'), hasil.error.message);
    return periksaAksesUlang(hasil.error, profil);
  }
  $('dialog-curhat').close();
  toast('Curhat tersimpan');
  await muat();
});

async function hapus(x, nama) {
  if (!(await konfirmasi({ judul: `Hapus curhat ${nama}?`, teks: 'Catatan ini tidak lagi muncul sebagai peringatan di jadwal. Jadwal yang sudah ada tidak berubah.', lanjut: 'Hapus' }))) return;
  const hasil = await deleteCurhat(x.id);
  toast(hasil.ok ? 'Curhat dihapus' : hasil.error.message, hasil.ok);
  if (!hasil.ok) await periksaAksesUlang(hasil.error, profil);
  await muat();
}

$('ulang').addEventListener('click', muat);
await muat();
