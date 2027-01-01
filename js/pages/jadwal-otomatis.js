// Dialog "Buat jadwal otomatis" di susunan jadwal. Hasilnya hanya mengisi baris di layar; yang menyimpan tetap tombol Simpan jadwal.
import { jam, namaJam, rapikanKode } from '../lib/jadwal.js?v=5c4c0e2';
import { kelasDariBaris, kodeBerikut, periksaKelas, susunOtomatis } from '../lib/otomatis.js?v=5c4c0e2';
import { hariIni } from '../lib/tanggal.js?v=5c4c0e2';
import { buat, tombolAksi } from '../ui/dom.js?v=5c4c0e2';
import { pesanForm } from '../ui/formulir.js?v=5c4c0e2';

const $ = (id) => document.getElementById(id);

/**
 * ambil(): { baris, periode, acuan, sibuk, curhat, camp }. terapkan(hasil): memasang hasil ke layar.
 * pilihRuang(nilai): elemen select ruangan.
 */
export function pasangOtomatis({ ambil, terapkan, pilihRuang, maksBaris }) {
  const form = $('form-otomatis');
  let kelas = []; // { kode, jenis, room_id, asal, el }
  let data;

  function tambahKelas(isi, asal = null) {
    const k = { ...isi, asal, el: {} };
    const wadah = buat('div', 'kelas-otomatis');
    const kode = buat('input', 'masukan'), jenis = buat('select', 'masukan'), ruang = pilihRuang(k.room_id);
    kode.maxLength = 20;
    kode.value = k.kode;
    kode.placeholder = 'PIM-A1';
    kode.autocomplete = 'off';
    jenis.append(new Option('Main class', 'utama'), ...[...data.acuan.slots.values()].filter((s) => s.program === 'ism' && (s.is_active || s.id === k.jenis))
      .map((s) => new Option(`${namaJam(s)}, ${jam(s.start_time)}-${jam(s.end_time)}`, s.id)));
    jenis.value = k.jenis;
    kode.addEventListener('change', () => { k.kode = kode.value = rapikanKode(kode.value); });
    jenis.addEventListener('change', () => { k.jenis = jenis.value; });
    ruang.addEventListener('change', () => { k.room_id = ruang.value; });
    for (const [n, m, label] of [['kode', kode, 'Kode kelas'], ['jenis', jenis, 'Jenis'], ['room_id', ruang, 'Ruangan']]) {
      const kolom = buat('div', 'kolom'), l = buat('label', 'kecil', label), salah = buat('span', 'salah');
      m.id = `otomatis-${crypto.randomUUID()}`;
      salah.id = `salah-${m.id}`;
      l.htmlFor = m.id;
      m.setAttribute('aria-describedby', salah.id);
      kolom.append(l, m, salah);
      wadah.append(kolom);
      k.el[n] = { m, salah };
    }
    wadah.append(tombolAksi('Hapus', 'kelas', () => {
      kelas = kelas.filter((x) => x !== k);
      wadah.remove();
      $('otomatis-tambah').focus();
    }));
    k.el.wadah = wadah;
    kelas.push(k);
    $('otomatis-kelas').append(wadah);
    return k;
  }

  $('otomatis').addEventListener('click', () => {
    data = ambil();
    kelas = [];
    $('otomatis-kelas').replaceChildren();
    pesanForm($('pesan-otomatis'));
    const ada = kelasDariBaris(data.baris, data.acuan);
    for (const k of ada) tambahKelas(k, k);
    if (!ada.length) tambahKelas({ kode: '', jenis: 'utama', room_id: '' });
    $('otomatis-cara').hidden = !data.baris.some((b) => b.tutor_id);
    form.reset();
    for (const k of kelas) { k.el.kode.m.value = k.kode; k.el.jenis.m.value = k.jenis; k.el.room_id.m.value = k.room_id; }
    const tutor = [...data.acuan.tutors.values()].filter((t) => t.is_active);
    $('otomatis-tutor').replaceChildren(...tutor.map((t) => {
      const l = buat('label', 'pilihan'), c = buat('input');
      c.type = 'checkbox';
      c.name = 'ikut';
      c.value = t.id;
      c.checked = true;
      l.append(c, data.camp.has(t.id) ? `${t.full_name} (camp)` : t.full_name);
      return l;
    }));
    hitungTutor();
    $('dialog-otomatis').showModal();
  });
  const ikut = () => [...form.querySelectorAll('[name=ikut]:checked')].map((c) => c.value);
  const hitungTutor = () => { $('otomatis-jumlah').textContent = `Tutor yang ikut dibagi: ${ikut().length} orang`; };
  $('otomatis-tutor').addEventListener('change', hitungTutor);
  $('batal-otomatis').addEventListener('click', () => $('dialog-otomatis').close());
  $('otomatis-tambah').addEventListener('click', () => {
    const akhir = kelas.at(-1);
    tambahKelas({ kode: kodeBerikut(akhir?.kode ?? ''), jenis: akhir?.jenis ?? 'utama', room_id: '' }).el.kode.m.focus();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    for (const k of kelas) k.kode = rapikanKode(k.el.kode.m.value);
    const salah = periksaKelas(kelas, data.acuan);
    let pertama = null;
    kelas.forEach((k, i) => {
      for (const n of ['kode', 'room_id']) {
        const { m, salah: s } = k.el[n];
        s.textContent = salah[i][n] ?? '';
        m.setAttribute('aria-invalid', String(Boolean(salah[i][n])));
        if (salah[i][n]) pertama ??= m;
      }
    });
    pesanForm($('pesan-otomatis'));
    if (pertama) return pertama.focus();
    const peserta = ikut();
    const gagal = (teks) => pesanForm($('pesan-otomatis'), teks);
    if (!kelas.length) return gagal('Tambahkan minimal satu kelas.');
    if (!peserta.length) return gagal('Pilih minimal satu tutor yang ikut.');
    // Bila beban sama, urutan nama digeser per periode supaya tutor yang sama tidak selalu kebagian lebih banyak
    const geser = parseInt(data.periode.id.slice(0, 8), 16) % peserta.length;
    const hasil = susunOtomatis({
      ...data, hariIni: hariIni(), ulang: form.elements.cara.value === 'ulang', peserta: [...peserta.slice(geser), ...peserta.slice(0, geser)],
      kelas: kelas.map((k) => ({ kode: k.kode, jenis: k.jenis, room_id: k.room_id, gantiRuang: k.asal?.room_id !== k.room_id })),
    });
    if (hasil.baris.length > maksBaris) return gagal(`Jadwal maksimal ${maksBaris} baris. Kurangi kelasnya.`);
    const berkurang = hasil.baris.filter((b) => b.id).length < data.baris.filter((b) => b.id).length;
    if (!hasil.dibagi && !berkurang && !kelas.some((k) => k.asal?.room_id !== k.room_id)) {
      return gagal('Semua sesi sudah ada tutornya. Pilih "Susun ulang semua tutor" bila ingin membaginya lagi.');
    }
    $('dialog-otomatis').close();
    terapkan(hasil);
  });
}
