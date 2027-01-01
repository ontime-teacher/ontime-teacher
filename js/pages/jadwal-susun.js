// PG-009, bagian susunan jadwal satu periode. Perubahan dikumpulkan lalu disimpan sekali.
import { periksaAksesUlang } from '../auth.js?v=6eb943f';
import { listBuildings } from '../services/buildings.js?v=6eb943f';
import { activatePeriod, getPeriod, listSchedules, saveSchedules } from '../services/periods.js?v=6eb943f';
import { listLessonSlots } from '../services/settings.js?v=6eb943f';
import { listTutors } from '../services/users.js?v=6eb943f';
import { jam, namaJam, periksaJadwal } from '../lib/jadwal.js?v=6eb943f';
import { konfirmasi } from '../ui/dialog.js?v=6eb943f';
import { barisTabel, buat, tombolAksi } from '../ui/dom.js?v=6eb943f';
import { pesanForm, selamaMengirim } from '../ui/formulir.js?v=6eb943f';
import { toast } from '../ui/kerangka.js?v=6eb943f';
import { STATUS, rentang } from './jadwal-daftar.js?v=6eb943f';

const $ = (id) => document.getElementById(id);
const KOLOM = { slot_id: 'Jam', room_id: 'Ruangan', tutor_id: 'Tutor', subject: 'Mata pelajaran' };
const MAKS_BARIS = 200;
const urut = new Intl.Collator('id', { numeric: true });
const peta = (daftar) => new Map(daftar.map((x) => [x.id, x]));

export async function halamanSusun(profil, id) {
  $('bagian-susun').hidden = false;
  let periode, acuan;
  let baris = []; // { id, slot_id, room_id, tutor_id, subject, asal, masukan, salah, tr }
  let dihapus = [];
  let wajib = false; // kolom kosong baru ditandai setelah Simpan ditekan

  const bacaSaja = () => periode.status === 'selesai';
  const berubah = (b) => !b.id || Object.keys(KOLOM).some((k) => b[k].trim() !== b.asal[k]);
  const adaPerubahan = () => dihapus.length > 0 || baris.some(berubah);

  async function gagalMuat(error) {
    $('susun-gagal-teks').textContent = error.code === 'VALIDATION' || error.code === 'NOT_FOUND'
      ? 'Periode ini tidak ditemukan. Mungkin sudah dihapus.' : error.message;
    $('susun-gagal').hidden = false;
    $('susun-isi').hidden = true;
    await periksaAksesUlang(error, profil);
  }

  async function ambilAcuan() {
    const [jamAda, gedung, tutor] = await Promise.all([
      listLessonSlots({ includeInactive: true }), listBuildings({ includeInactive: true }), listTutors()]);
    const salah = [jamAda, gedung, tutor].find((h) => !h.ok);
    if (salah) return salah;
    acuan = {
      slots: peta(jamAda.data),
      rooms: peta(gedung.data.flatMap((g) => g.rooms.map((r) => (
        { ...r, gedung: g.name, is_active: r.is_active && g.is_active, adaTitik: g.latitude !== null })))),
      tutors: peta(tutor.data),
    };
    return { ok: true };
  }

  async function muat() {
    $('susun-gagal').hidden = true;
    const [p, j, a] = await Promise.all([getPeriod(id), listSchedules(id), ambilAcuan()]);
    const salah = [p, j, a].find((h) => !h.ok);
    if (salah) return gagalMuat(salah.error);
    periode = p.data;
    dihapus = [];
    wajib = false;
    const kunci = (b) => `${acuan.slots.get(b.slot_id)?.start_time} ${acuan.rooms.get(b.room_id)?.gedung} ${acuan.rooms.get(b.room_id)?.name}`;
    baris = j.data.map((b) => ({ ...b, asal: { ...b } })).sort((x, y) => urut.compare(kunci(x), kunci(y)));
    gambar();
    $('susun-isi').hidden = false;
  }

  // ----- Pilihan -----
  function pilihan(kunci, nilai) {
    const s = buat('select', 'masukan');
    s.append(new Option('Pilih...', ''));
    // Yang tidak bisa dipakai hanya muncul bila baris ini memang sudah memakainya
    const tambah = (induk, x, teks, bisa) => {
      if (bisa || x.id === nilai) induk.append(new Option(bisa ? teks : `${teks} (tidak bisa dipakai)`, x.id));
    };
    if (kunci === 'slot_id') {
      for (const x of acuan.slots.values()) tambah(s, x, `${jam(x.start_time)}-${jam(x.end_time)} ${namaJam(x)}`, x.is_active);
    } else if (kunci === 'tutor_id') {
      for (const x of acuan.tutors.values()) tambah(s, x, x.full_name, x.is_active);
    } else {
      for (const [gedung, ruang] of Map.groupBy(acuan.rooms.values(), (r) => r.gedung)) {
        const g = buat('optgroup');
        g.label = gedung;
        for (const x of ruang) tambah(g, x, x.name, x.is_active && x.adaTitik);
        if (g.children.length) s.append(g);
      }
    }
    if (nilai && ![...s.options].some((o) => o.value === nilai)) s.append(new Option('Tidak tersedia lagi', nilai));
    s.value = nilai;
    return s;
  }

  function buatBaris(b) {
    b.masukan = {};
    b.salah = {};
    const sel = Object.entries(KOLOM).map(([k, nama]) => {
      let m;
      if (k === 'subject') {
        m = buat('input', 'masukan');
        m.maxLength = 60;
        m.value = b.subject;
        m.setAttribute('list', 'daftar-mapel');
        m.autocomplete = 'off';
      } else m = pilihan(k, b[k]);
      m.disabled = bacaSaja();
      m.addEventListener('input', () => { b[k] = m.value; perbarui(); });
      const s = buat('span', 'salah');
      s.id = `salah-${crypto.randomUUID()}`;
      m.setAttribute('aria-describedby', s.id);
      b.masukan[k] = m;
      b.salah[k] = s;
      const wadah = buat('div', 'kolom');
      wadah.append(m, s);
      return [nama, wadah];
    });
    const aksi = buat('div', 'aksi');
    if (periode.status === 'draf' || !b.id) aksi.append(tombolAksi('Hapus', 'baris jadwal', () => hapusBaris(b)));
    b.tr = barisTabel([...sel, ['Tindakan', aksi]]);
    return b.tr;
  }

  function gambar() {
    $('nama-periode-susun').textContent = periode.name;
    $('rentang').textContent = `${rentang(periode)}, Senin sampai Kamis`;
    $('status').textContent = STATUS[periode.status];
    $('status').className = `label status-${periode.status}`;
    $('catatan').textContent = {
      draf: 'Jadwal ini berlaku sama setiap hari mengajar. Tutor belum melihatnya sampai periode diaktifkan.',
      aktif: 'Periode sudah aktif. Perubahan hanya berlaku untuk sesi yang belum dimulai, dan baris lama tidak bisa dihapus. Tombol Kembalikan ke Draf atau Akhiri lebih awal ada di daftar periode.',
      selesai: 'Periode sudah selesai, jadi jadwalnya hanya bisa dilihat.',
    }[periode.status];
    const kurang = [
      [[...acuan.tutors.values()].some((x) => x.is_active), 'tutor aktif di menu Pengguna'],
      [[...acuan.rooms.values()].some((x) => x.is_active && x.adaTitik), 'ruangan yang gedungnya sudah punya titik lokasi di menu Ruangan'],
      [[...acuan.slots.values()].some((x) => x.is_active), 'jam pelajaran aktif di menu Pengaturan'],
    ].filter(([ada]) => !ada).map(([, teks]) => teks);
    pesanForm($('kurang'), kurang.length && !bacaSaja() ? `Sebelum mengisi jadwal, tambahkan dulu ${kurang.join('; ')}.` : '');
    $('baris-jadwal').replaceChildren(...baris.map(buatBaris));
    for (const n of ['tambah-baris', 'simpan', 'batalkan']) $(n).hidden = bacaSaja();
    $('aktifkan').hidden = periode.status !== 'draf';
    pesanForm($('pesan-jadwal'));
    perbarui();
  }

  /** Menandai masalah tiap baris dan keadaan tombol. Mengembalikan kolom bermasalah pertama. */
  function perbarui() {
    let pertama = null, jumlah = 0;
    const masalah = bacaSaja() ? baris.map(() => ({})) : periksaJadwal(baris, acuan, wajib);
    baris.forEach((b, i) => {
      for (const [k, nama] of Object.entries(KOLOM)) {
        const teks = masalah[i][k] ?? '';
        b.salah[k].textContent = teks;
        b.masukan[k].setAttribute('aria-invalid', String(Boolean(teks)));
        b.masukan[k].setAttribute('aria-label', `${nama}, baris ${i + 1}`);
        if (teks) pertama ??= b.masukan[k];
      }
      const bermasalah = Object.keys(masalah[i]).length > 0;
      b.tr.classList.toggle('bermasalah', bermasalah);
      jumlah += bermasalah;
    });
    const mapel = new Set(baris.map((b) => b.subject.trim()).filter((s) => s.length > 1));
    $('daftar-mapel').replaceChildren(...[...mapel].sort(urut.compare).map((s) => new Option(s, s)));
    $('jadwal').hidden = baris.length === 0;
    $('jadwal-kosong').hidden = baris.length > 0;
    $('simpan').disabled = $('batalkan').disabled = !adaPerubahan();
    $('tambah-baris').disabled = baris.length >= MAKS_BARIS;
    $('ringkas').textContent = [
      `${baris.length} baris`, jumlah && `${jumlah} perlu diperbaiki`, adaPerubahan() && 'ada perubahan belum disimpan',
    ].filter(Boolean).join(', ');
    return pertama;
  }

  function hapusBaris(b) {
    if (b.id) dihapus.push(b.id);
    baris = baris.filter((x) => x !== b);
    b.tr.remove();
    perbarui();
    $('tambah-baris').focus();
  }

  $('tambah-baris').addEventListener('click', () => {
    // Jam disamakan dengan baris terakhir, karena jadwal biasanya diisi per jam
    const jamAkhir = baris.at(-1)?.slot_id ?? '';
    const b = { id: null, slot_id: acuan.slots.get(jamAkhir)?.is_active ? jamAkhir : '', room_id: '', tutor_id: '', subject: '' };
    baris.push(b);
    $('baris-jadwal').append(buatBaris(b));
    perbarui();
    b.masukan[b.slot_id ? 'room_id' : 'slot_id'].focus();
  });

  $('simpan').addEventListener('click', async () => {
    pesanForm($('pesan-jadwal'));
    wajib = true;
    const salah = perbarui();
    if (salah) {
      pesanForm($('pesan-jadwal'), 'Jadwal belum bisa disimpan. Periksa baris yang ditandai.');
      return salah.focus();
    }
    const kirim = baris.filter(berubah).map((b) => (
      { id: b.id, slot_id: b.slot_id, room_id: b.room_id, tutor_id: b.tutor_id, subject: b.subject.trim() }));
    $('susun-kunci').disabled = true; // isian tidak boleh berubah selama dikirim
    const hasil = await selamaMengirim($('simpan'), 'Menyimpan...', () => saveSchedules(id, kirim, dihapus));
    $('susun-kunci').disabled = false;
    if (hasil.ok) {
      toast('Jadwal tersimpan');
      return muat();
    }
    let pesan = hasil.error.message;
    if (hasil.error.code === 'SCHEDULE_INVALID') {
      // Di layar tidak ada masalah, berarti data tutor, ruangan, atau jam berubah sejak dimuat.
      // Baris baru belum punya id di server, jadi periksa ulang di sini dengan data terbaru.
      if ((await ambilAcuan()).ok) gambar();
      if (!perbarui()) pesan = 'Jadwal ini baru saja diubah orang lain dan sekarang bentrok. Muat ulang halaman, lalu isi lagi perubahan Anda.';
    }
    pesanForm($('pesan-jadwal'), pesan);
    perbarui();
    await periksaAksesUlang(hasil.error, profil);
  });

  $('batalkan').addEventListener('click', async () => {
    if (await konfirmasi({
      judul: 'Batalkan perubahan?', teks: 'Semua perubahan yang belum disimpan akan hilang.', lanjut: 'Batalkan perubahan',
    })) muat();
  });

  $('aktifkan').addEventListener('click', async () => {
    pesanForm($('pesan-jadwal'));
    const halangan = adaPerubahan() ? 'Simpan jadwal dulu sebelum mengaktifkan periode.'
      : baris.length === 0 ? 'Isi jadwal dulu sebelum mengaktifkan periode.'
        : perbarui() ? 'Perbaiki dulu baris yang ditandai sebelum mengaktifkan periode.' : '';
    if (halangan) return pesanForm($('pesan-jadwal'), halangan);
    if (!(await konfirmasi({
      judul: `Aktifkan ${periode.name}?`,
      teks: `Sesi dibuat untuk setiap Senin sampai Kamis, ${rentang(periode)}, kecuali yang jamnya sudah lewat. Setelah aktif, tanggal periode tidak bisa diubah dan baris jadwal tidak bisa dihapus. Selama belum ada kelas yang mulai, periode masih bisa dikembalikan ke Draf.`,
      lanjut: 'Aktifkan periode',
    }))) return;
    const hasil = await selamaMengirim($('aktifkan'), 'Mengaktifkan...', () => activatePeriod(id));
    if (hasil.ok) {
      toast(`Periode aktif, ${hasil.data} sesi dibuat`);
      return muat();
    }
    if (hasil.error.code === 'SCHEDULE_INVALID' && (await ambilAcuan()).ok) gambar();
    pesanForm($('pesan-jadwal'), hasil.error.code === 'SCHEDULE_INVALID'
      ? 'Periode belum bisa diaktifkan. Perbaiki baris yang ditandai, atau muat ulang halaman bila tidak ada tanda.' : hasil.error.message);
    await periksaAksesUlang(hasil.error, profil);
  });

  addEventListener('beforeunload', (e) => { if (periode && adaPerubahan()) e.preventDefault(); });
  $('susun-ulang').addEventListener('click', muat);
  await muat();
}
