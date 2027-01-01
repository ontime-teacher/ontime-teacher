// PG-015 Log WhatsApp dan riwayat perubahan. Hanya untuk dibaca.
import { jagaHalaman, periksaAksesUlang } from '../auth.js?v=8c1f2d8';
import { PER_HALAMAN, listAuditLogs, listWhatsappLogs, lookupEntities } from '../services/logs.js?v=8c1f2d8';
import { OBJEK, acuanRiwayat, bacaRiwayat } from '../lib/riwayat.js?v=8c1f2d8';
import { hariIni, jamWita, tambahHari, tampilTanggal } from '../lib/tanggal.js?v=8c1f2d8';
import { barisTabel, buat } from '../ui/dom.js?v=8c1f2d8';
import { pasangPitaOffline } from '../ui/kerangka.js?v=8c1f2d8';

const $ = (id) => document.getElementById(id);
const JENIS = { pengingat: 'Pengingat kelas', pengingat_pindah: 'Pengingat pindah gedung', belum_absen: 'Tutor belum absen', sakit: 'Tutor sakit', pengingat_nilai: 'Pengingat isi nilai' };
const STATUS = { antre: 'Menunggu dikirim', diproses: 'Sedang dikirim', terkirim: 'Terkirim', gagal: 'Gagal', dibatalkan: 'Dibatalkan' };
const SEBAB = {
  HASIL_TIDAK_DIKETAHUI: 'Hasil kirim tidak diketahui, jadi tidak dikirim ulang', TIDAK_RELEVAN: 'Tidak diperlukan lagi',
  BATAS_WAKTU: 'Fonnte tidak menjawab', TIDAK_TERHUBUNG: 'Fonnte tidak bisa dihubungi', JAWABAN_TIDAK_DIKENAL: 'Jawaban Fonnte tidak dikenal',
  NOMOR_DI_LUAR_DAFTAR_UJI: 'Nomor tidak ada di daftar nomor uji',
};

pasangPitaOffline();
const profil = await jagaHalaman({ peran: 'staff_akademik' });
const perubahan = new URLSearchParams(location.search).get('tab') === 'perubahan';
let halaman = 1;
let permintaan = 0;

const waktu = (iso) => {
  const wadah = buat('div', 'tumpuk');
  const tanggal = new Date(Date.parse(iso) + 8 * 36e5).toISOString().slice(0, 10);
  wadah.append(buat('strong', '', jamWita(iso)), buat('span', 'kecil redup', tampilTanggal(tanggal)));
  return wadah;
};

function barisPesan(p) {
  const status = buat('div', 'tumpuk');
  status.append(buat('span', `label pesan-${p.status}`, STATUS[p.status]));
  if (p.sent_at) status.append(buat('span', 'kecil redup', `Pukul ${jamWita(p.sent_at)}`));
  if (p.last_error) status.append(buat('span', 'kecil', SEBAB[p.last_error] ?? p.last_error));
  return barisTabel([['Dibuat', waktu(p.created_at)], ['Penerima', p.recipient?.full_name ?? '-'], ['Jenis', JENIS[p.type]],
    ['Percobaan', `${p.attempts} kali`], ['Status', status]]);
}

function barisRiwayat(r, peta) {
  const h = bacaRiwayat(r, peta);
  const objek = buat('div', 'tumpuk');
  objek.append(buat('strong', '', h.objek), buat('span', 'kecil redup', h.nama));
  const isi = buat('div', 'tumpuk');
  isi.append(buat('span', '', h.aksi));
  for (const p of h.perubahan) isi.append(buat('span', 'kecil', `${p.kolom}: ${p.lama} menjadi ${p.baru}`));
  if (r.reason) isi.append(buat('span', 'kecil redup', `Alasan: ${r.reason}`));
  return barisTabel([['Waktu', waktu(r.created_at)], ['Pelaku', r.actor?.full_name ?? 'Sistem'], ['Data', objek], ['Perubahan', isi]]);
}

async function ambil() {
  const dasar = { from: $('dari').value, to: $('sampai').value, page: halaman };
  if (!perubahan) return listWhatsappLogs({ ...dasar, status: $('saring').value });
  const hasil = await listAuditLogs({ ...dasar, entity: $('saring').value });
  if (!hasil.ok) return hasil;
  const nama = await lookupEntities(acuanRiwayat(hasil.data.rows));
  return nama.ok ? { ...hasil, data: { ...hasil.data, peta: nama.data } } : nama;
}

async function muat() {
  const terbalik = $('dari').value && $('sampai').value && $('dari').value > $('sampai').value;
  $('salah-tanggal').textContent = terbalik ? 'Tanggal awal tidak boleh setelah tanggal akhir.' : '';
  if (terbalik) return;
  const ke = permintaan += 1;
  $('gagal').hidden = true;
  $('tabel').setAttribute('aria-busy', 'true');
  const hasil = await ambil();
  if (ke !== permintaan) return;
  $('tabel').setAttribute('aria-busy', 'false');
  if (!hasil.ok) {
    $('gagal-teks').textContent = hasil.error.message;
    $('gagal').hidden = false;
    return periksaAksesUlang(hasil.error, profil);
  }
  const { rows, total, peta } = hasil.data;
  const akhir = Math.max(1, Math.ceil(total / PER_HALAMAN));
  if (halaman > akhir) { halaman = akhir; return muat(); }
  $('baris').replaceChildren(...rows.map((r) => (perubahan ? barisRiwayat(r, peta) : barisPesan(r))));
  $('tabel').hidden = total === 0;
  $('kosong').hidden = total > 0;
  $('halaman').hidden = akhir === 1;
  $('halaman-teks').textContent = `Halaman ${halaman} dari ${akhir}`;
  $('sebelum').disabled = halaman === 1;
  $('sesudah').disabled = halaman === akhir;
}

for (const a of document.querySelectorAll('.tab a')) {
  if (a.href.includes('perubahan') === perubahan) a.setAttribute('aria-current', 'page');
}
$('judul').textContent = perubahan ? 'Perubahan Data' : 'Pesan WhatsApp';
$('penjelasan').textContent = perubahan
  ? 'Riwayat ini tidak bisa diubah atau dihapus siapa pun dari aplikasi.'
  : 'Terkirim berarti diterima Fonnte, belum tentu dibaca. Pesan yang gagal dicoba paling banyak 3 kali.';
$('kosong').textContent = perubahan ? 'Tidak ada perubahan pada tanggal ini' : 'Tidak ada pesan pada tanggal ini';
$('label-saring').textContent = perubahan ? 'Data' : 'Status';
$('saring').append(...Object.entries(perubahan ? OBJEK : STATUS).map(([k, v]) => new Option(v, k)));
$('kepala').replaceChildren(...(perubahan ? ['Waktu (WITA)', 'Pelaku', 'Data', 'Perubahan'] : ['Dibuat (WITA)', 'Penerima', 'Jenis', 'Percobaan', 'Status'])
  .map((t) => buat('th', '', t)));
$('sampai').value = hariIni();
$('dari').value = tambahHari(hariIni(), -6);

for (const id of ['dari', 'sampai', 'saring']) $(id).addEventListener('change', () => {
  halaman = 1;
  // Daftar lama tidak boleh terbaca sebagai hasil saringan baru
  $('baris').replaceChildren();
  for (const x of ['tabel', 'kosong', 'halaman']) $(x).hidden = true;
  muat();
});
$('ulang').addEventListener('click', muat);
$('sebelum').addEventListener('click', () => { halaman -= 1; muat(); });
$('sesudah').addEventListener('click', () => { halaman += 1; muat(); });
await muat();
