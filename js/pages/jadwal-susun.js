// PG-009, bagian susunan jadwal satu periode. Perubahan dikumpulkan lalu disimpan sekali.
import { periksaAksesUlang } from '../auth.js?v=ced62ec';
import { listBuildings } from '../services/buildings.js?v=ced62ec';
import { activatePeriod, getPeriod, listBusySessions, listSchedules, saveSchedules } from '../services/periods.js?v=ced62ec';
import { listCampTutors, listCurhat, setCampTutors } from '../services/curhat.js?v=ced62ec';
import { listLessonSlots } from '../services/settings.js?v=ced62ec';
import { listTutors } from '../services/users.js?v=ced62ec';
import { MAPEL, PROGRAM_PERIODE, jam, namaJam, periksaJadwal, periksaSibuk, rapikanKode, seninPertama } from '../lib/jadwal.js?v=ced62ec';
import { curhatKena, teksCurhat } from '../lib/curhat.js?v=ced62ec';
import { hariIni, tampilHari } from '../lib/tanggal.js?v=ced62ec';
import { konfirmasi } from '../ui/dialog.js?v=ced62ec';
import { barisTabel, buat, tombolAksi } from '../ui/dom.js?v=ced62ec';
import { pesanForm, selamaMengirim } from '../ui/formulir.js?v=ced62ec';
import { toast } from '../ui/kerangka.js?v=ced62ec';
import { gambarJalur } from '../ui/periode.js?v=ced62ec';
import { bebanLuar, hitungBeban } from '../lib/otomatis.js?v=ced62ec';
import { pasangOtomatis } from './jadwal-otomatis.js?v=ced62ec';
import { STATUS, rentang } from './jadwal-daftar.js?v=ced62ec';

const $ = (id) => document.getElementById(id);
const KOLOM = { class_code: 'Kode kelas', slot_id: 'Jam', room_id: 'Ruangan', tutor_id: 'Tutor', subject: 'Mata pelajaran' };
const MAKS_BARIS = 200;
const urut = new Intl.Collator('id', { numeric: true });
const peta = (daftar) => new Map(daftar.map((x) => [x.id, x]));

export async function halamanSusun(profil, id) {
  $('bagian-susun').hidden = false;
  let periode, acuan;
  let sibuk = []; // sesi periode lain yang aktif
  let curhat = [], camp = new Set(); // camp: id tutor camp di periode ini
  let baris = []; // { id, class_code, slot_id, room_id, tutor_id, subject, asal, masukan, salah, tr }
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
    const [jamAda, gedung, tutor, lain, keluhan, tutorCamp] = await Promise.all([
      listLessonSlots({ includeInactive: true }), listBuildings({ includeInactive: true }), listTutors(), listBusySessions(id),
      listCurhat(), listCampTutors(id)]);
    const salah = [jamAda, gedung, tutor, lain, keluhan, tutorCamp].find((h) => !h.ok);
    if (salah) return salah;
    sibuk = lain.data;
    curhat = keluhan.data;
    camp = new Set(tutorCamp.data);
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
    $('hasil-otomatis').hidden = true;
    const kunci = (b) => `${b.class_code} ${acuan.slots.get(b.slot_id)?.start_time} ${acuan.rooms.get(b.room_id)?.gedung} ${acuan.rooms.get(b.room_id)?.name}`;
    baris = j.data.map((x) => ({ ...x, class_code: x.class_code ?? '' })).map((b) => ({ ...b, asal: { ...b } })).sort((x, y) => urut.compare(kunci(x), kunci(y)));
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
      for (const x of acuan.tutors.values()) tambah(s, x, camp.has(x.id) ? `${x.full_name} (camp)` : x.full_name, x.is_active);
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
      if (k === 'subject' || k === 'class_code') {
        m = buat('input', 'masukan');
        m.maxLength = k === 'subject' ? 60 : 20;
        m.value = b[k];
        m.autocomplete = 'off';
        if (k === 'subject') m.setAttribute('list', 'daftar-mapel');
        else m.addEventListener('change', () => { b[k] = m.value = rapikanKode(m.value); perbarui(); });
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
      if (k === 'tutor_id') {
        b.ingat = buat('span', 'ingat');
        b.ingat.id = `ingat-${crypto.randomUUID()}`;
        m.setAttribute('aria-describedby', `${s.id} ${b.ingat.id}`);
        wadah.append(b.ingat);
      }
      return [nama, wadah];
    });
    const aksi = buat('div', 'aksi');
    if (periode.status === 'draf' || !b.id) aksi.append(tombolAksi('Hapus', 'baris jadwal', () => hapusBaris(b)));
    b.tr = barisTabel([...sel, ['Tindakan', aksi]]);
    return b.tr;
  }

  function gambar() {
    $('nama-periode-susun').textContent = periode.name;
    $('rentang').textContent = [PROGRAM_PERIODE[periode.program]?.nama, rentang(periode), 'Senin sampai Kamis'].filter(Boolean).join(', ');
    $('status').textContent = STATUS[periode.status];
    $('status').className = `label status-${periode.status}`;
    $('catatan').textContent = {
      draf: 'Jadwal ini berlaku sama setiap hari mengajar. Tutor belum melihatnya sampai periode diaktifkan.',
      aktif: 'Periode sudah aktif. Perubahan hanya berlaku untuk sesi yang belum dimulai, dan baris lama tidak bisa dihapus. Tombol Kembalikan ke Draf atau Akhiri lebih awal ada di daftar periode.',
      selesai: 'Periode sudah selesai, jadi jadwalnya hanya bisa dilihat.',
    }[periode.status];
    const senin = seninPertama(periode);
    pesanForm($('senin'), senin && periode.program ? `${tampilHari(senin)} dipakai assessment dan welcoming. ${periode.program === 'pim'
      ? 'Main class tidak ada pada hari itu, tetapi ISM tetap berjalan.' : 'Kelas pagi sebelum 09.30 tidak ada, lalu belajar seperti biasa.'}` : '');
    const kurang = [
      [[...acuan.tutors.values()].some((x) => x.is_active), 'tutor aktif di menu Pengguna'],
      [[...acuan.rooms.values()].some((x) => x.is_active && x.adaTitik), 'ruangan yang gedungnya sudah punya titik lokasi di menu Gedung dan Ruangan'],
      [[...acuan.slots.values()].some((x) => x.is_active), 'jam pelajaran aktif di menu Pengaturan'],
    ].filter(([ada]) => !ada).map(([, teks]) => teks);
    pesanForm($('kurang'), kurang.length && !bacaSaja() ? `Sebelum mengisi jadwal, tambahkan dulu ${kurang.join('; ')}.` : '');
    $('camp-teks').textContent = [...camp].map((t) => acuan.tutors.get(t)?.full_name ?? 'Tutor').sort(urut.compare).join(', ') || 'Belum ada tutor camp di periode ini.';
    $('atur-camp').hidden = bacaSaja();
    $('baris-jadwal').replaceChildren(...baris.map(buatBaris));
    for (const n of ['tambah-baris', 'simpan', 'batalkan']) $(n).hidden = bacaSaja();
    $('aktifkan').hidden = $('otomatis').hidden = periode.status !== 'draf';
    gambarJalur($('jalur'), id, 'jadwal');
    pesanForm($('pesan-jadwal'));
    perbarui();
  }

  /**
   * Menandai masalah tiap baris dan keadaan tombol. Mengembalikan kolom pertama yang bermasalah: { baris, sibuk }.
   * sibuk: bentrok dengan periode lain. Draf masih boleh disimpan dengan bentrok itu, tetapi belum bisa diaktifkan.
   */
  function perbarui() {
    const pertama = { baris: null, sibuk: null };
    let jumlah = 0, kena = 0;
    const masalah = bacaSaja() ? baris.map(() => ({})) : periksaJadwal(baris, acuan, wajib);
    baris.forEach((b, i) => {
      // Di periode aktif, baris yang tidak diubah sudah pernah lolos pemeriksaan database
      const lain = periode.status === 'draf' || (!bacaSaja() && berubah(b)) ? periksaSibuk(b, periode, acuan, sibuk) : {};
      for (const [k, nama] of Object.entries(KOLOM)) {
        const teks = masalah[i][k] ?? lain[k] ?? '';
        b.salah[k].textContent = teks;
        b.masukan[k].setAttribute('aria-invalid', String(Boolean(teks)));
        b.masukan[k].setAttribute('aria-label', `${nama}, baris ${i + 1}`);
        if (teks) pertama[masalah[i][k] ? 'baris' : 'sibuk'] ??= b.masukan[k];
      }
      // Curhat hanya mengingatkan, jadi tidak menghalangi simpan atau aktifkan
      b.ingat.textContent = bacaSaja() ? '' : teksCurhat(curhatKena(b, periode, acuan, curhat, hariIni()));
      kena += Boolean(b.ingat.textContent);
      const bermasalah = Object.keys(masalah[i]).length + Object.keys(lain).length > 0;
      b.tr.classList.toggle('bermasalah', bermasalah);
      jumlah += bermasalah;
    });
    const mapel = new Set([...MAPEL, ...baris.map((b) => b.subject.trim()).filter((s) => s.length > 1)]);
    $('daftar-mapel').replaceChildren(...[...mapel].sort(urut.compare).map((s) => new Option(s, s)));
    const aktif = [...acuan.tutors.values()].filter((t) => t.is_active || baris.some((b) => b.tutor_id === t.id)).map((t) => t.id);
    $('beban-daftar').replaceChildren(...hitungBeban(baris, aktif, camp, bebanLuar(periode, sibuk)).map((x) => {
      const li = buat('li');
      li.append(buat('span', '', acuan.tutors.get(x.id).full_name), buat('span', 'redup', [`${x.sesi} sesi`, x.camp && 'camp', x.luar && `${x.luar} di periode lain`].filter(Boolean).join(' + ')));
      return li;
    }));
    $('beban').hidden = baris.length === 0 || aktif.length === 0;
    $('jadwal').hidden = baris.length === 0;
    $('jadwal-kosong').hidden = baris.length > 0;
    $('simpan').disabled = $('batalkan').disabled = !adaPerubahan();
    $('tambah-baris').disabled = baris.length >= MAKS_BARIS;
    $('ringkas').textContent = [
      `${baris.length} baris`, jumlah && `${jumlah} perlu diperbaiki`, kena && `${kena} kena curhat`, adaPerubahan() && 'ada perubahan belum disimpan',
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
    // Jadwal diisi per kelas: kelas dan ruangan sama dengan baris terakhir, pada jam berikutnya
    const akhir = baris.at(-1), jamAkhir = acuan.slots.get(akhir?.slot_id);
    const lanjut = jamAkhir && [...acuan.slots.values()].find((x) => x.is_active && x.program === jamAkhir.program && x.start_time >= jamAkhir.end_time);
    const b = { id: null, class_code: '', slot_id: '', room_id: '', tutor_id: '', subject: '' };
    if (lanjut) Object.assign(b, { class_code: akhir.class_code, slot_id: lanjut.id, room_id: akhir.room_id });
    baris.push(b);
    $('baris-jadwal').append(buatBaris(b));
    perbarui();
    b.masukan[lanjut ? 'tutor_id' : 'class_code'].focus();
  });

  $('simpan').addEventListener('click', async () => {
    pesanForm($('pesan-jadwal'));
    wajib = true;
    const p = perbarui(), salah = p.baris ?? (periode.status === 'aktif' ? p.sibuk : null);
    if (salah) {
      pesanForm($('pesan-jadwal'), 'Jadwal belum bisa disimpan. Periksa baris yang ditandai.');
      return salah.focus();
    }
    const kirim = baris.filter(berubah).map((b) => (
      { id: b.id, class_code: rapikanKode(b.class_code), slot_id: b.slot_id, room_id: b.room_id, tutor_id: b.tutor_id, subject: b.subject.trim() }));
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
      const sisa = perbarui();
      if (!sisa.baris && !sisa.sibuk) pesan = 'Jadwal ini baru saja diubah orang lain dan sekarang bentrok. Muat ulang halaman, lalu isi lagi perubahan Anda.';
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
    wajib = true;
    const sisa = perbarui();
    const halangan = adaPerubahan() ? 'Simpan jadwal dulu sebelum mengaktifkan periode.'
      : baris.length === 0 ? 'Isi jadwal dulu sebelum mengaktifkan periode.'
        : sisa.baris || sisa.sibuk ? 'Perbaiki dulu baris yang ditandai sebelum mengaktifkan periode.' : '';
    if (halangan) return pesanForm($('pesan-jadwal'), halangan);
    const kena = baris.filter((b) => b.ingat.textContent).length;
    if (!(await konfirmasi({
      judul: `Aktifkan ${periode.name}?`,
      teks: `Sesi dibuat untuk setiap Senin sampai Kamis, ${rentang(periode)}, kecuali yang jamnya sudah lewat${periode.program ? ' dan kelas yang ditiadakan di Senin pertama' : ''}. Setelah aktif, tanggal periode tidak bisa diubah dan baris jadwal tidak bisa dihapus. Selama belum ada kelas yang mulai, periode masih bisa dikembalikan ke Draf.${kena ? ` Perhatian: ${kena} baris memakai tutor pada waktu yang dicatat tidak bisa di menu Curhat.` : ''}`,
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

  pasangOtomatis({
    maksBaris: MAKS_BARIS,
    ambil: () => ({ baris, periode, acuan, sibuk, curhat, camp }),
    pilihRuang: (nilai) => pilihan('room_id', nilai),
    terapkan({ baris: jadi, kosong, dibagi }) {
      const sisa = new Set(jadi.map((b) => b.id));
      for (const b of baris) if (b.id && !sisa.has(b.id)) dihapus.push(b.id);
      baris = jadi;
      wajib = kosong.length > 0; // baris tanpa tutor langsung ditandai
      gambar();
      $('hasil-teks').textContent = kosong.length
        ? `${dibagi - kosong.length} dari ${dibagi} sesi mendapat tutor. Pilih sendiri tutor untuk sesi di bawah ini, atau hapus barisnya:`
        : `${dibagi} sesi mendapat tutor. Periksa dulu, ubah bila perlu, lalu tekan Simpan jadwal.`;
      $('hasil-kosong').replaceChildren(...kosong.map((t) => buat('li', '', t)));
      $('hasil-otomatis').hidden = false;
      $('beban').open = true;
      $('hasil-otomatis').focus();
    },
  });

  // ----- Tutor camp: disimpan sendiri, terpisah dari baris jadwal -----
  const formCamp = $('form-camp');
  $('atur-camp').addEventListener('click', () => {
    pesanForm($('pesan-camp'));
    const daftar = [...acuan.tutors.values()].filter((t) => t.is_active || camp.has(t.id));
    $('camp-daftar').replaceChildren(...daftar.map((t) => {
      const label = buat('label', 'pilihan'), c = buat('input');
      c.type = 'checkbox';
      c.value = t.id;
      c.checked = camp.has(t.id);
      label.append(c, t.is_active ? t.full_name : `${t.full_name} (nonaktif)`);
      return label;
    }));
    if (!daftar.length) $('camp-daftar').textContent = 'Belum ada tutor aktif di menu Pengguna.';
    $('dialog-camp').showModal();
  });
  $('batal-camp').addEventListener('click', () => $('dialog-camp').close());
  formCamp.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tombol = formCamp.querySelector('[type=submit]');
    if (tombol.disabled) return;
    const pilih = [...formCamp.querySelectorAll('input:checked')].map((c) => c.value);
    const hasil = await selamaMengirim(tombol, 'Menyimpan...', () => setCampTutors(id, pilih));
    if (!hasil.ok) {
      pesanForm($('pesan-camp'), hasil.error.message);
      return periksaAksesUlang(hasil.error, profil);
    }
    camp = new Set(pilih);
    $('dialog-camp').close();
    gambar(); // isian jadwal yang belum disimpan tetap ada
    toast('Tutor camp tersimpan');
  });

  addEventListener('beforeunload', (e) => { if (periode && adaPerubahan()) e.preventDefault(); });
  $('susun-ulang').addEventListener('click', muat);
  await muat();
}
