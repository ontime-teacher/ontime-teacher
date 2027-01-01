// Membagi tutor ke sesi secara merata tanpa bentrok. Tidak mengenal Supabase maupun DOM.
import { curhatKena } from './curhat.js?v=b1cbb3e';
import { MAPEL, jam, jamBerjalan, periksaSibuk, rapikanKode } from './jadwal.js?v=b1cbb3e';

export const MAKS_BEBAN = 4; // sesi sehari
export const BEBAN_CAMP = 2; // camp mengajar pagi dan sore, di luar jam absen
const MAKS_SEKELAS = 2; // satu tutor di kelas yang sama, asal mata pelajarannya berbeda

const tumpuk = (a, b) => a.start_time < b.end_time && b.start_time < a.end_time;

/** Makin banyak sesi makin sedikit percobaan, supaya tetap cepat. Tidak memakai jam, agar hasilnya selalu sama. */
const banyakPercobaan = (n) => Math.max(2, Math.min(60, Math.floor(60 * (40 / n) ** 2)));
const PANJANG_GESER = [1, 3, 10];
const JATAH = 20000; // batas langkah pencarian tiap percobaan

/**
 * sesi: [{ start_time, end_time, kelas, mapel, tutor, tetap, boleh: Set(id tutor) }]. tutor kosong = belum terisi.
 * tetap: tutornya tidak boleh dipindah. tutor: urutan id, dipakai saat beban sama. awal: Map id ke beban di luar sesi ini.
 * Mengisi sesi[].tutor. Urutan kepentingan: semua terisi, beban merata, lalu tutor berbeda di tiap kelas.
 * Satu kali jalan bisa buntu, jadi dicoba dengan beberapa urutan dan diambil yang terbaik. Acaknya tetap, sehingga hasilnya berulang.
 */
export function bagiTutor(sesi, tutor, awal) {
  const mula = sesi.map((s) => s.tutor);
  let benih = 1, juara = null;
  const acak = (daftar) => daftar.map((x) => { benih = (benih * 48271) % 2147483647; return [benih, x]; }).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  // Selesai lebih awal bila sudah sempurna: semua terisi, selisih beban paling banyak 1, tidak ada tutor ganda di satu kelas
  for (let ke = 0; ke < banyakPercobaan(sesi.length); ke += 1) {
    const salinan = sesi.map((s, i) => ({ ...s, tutor: mula[i], asal: i }));
    const nilai = satuKali(ke ? acak(salinan) : salinan, ke ? acak(tutor) : tutor, awal);
    const beda = juara ? nilai.findIndex((n, i) => n !== juara.nilai[i]) : 0;
    if (!juara || (beda >= 0 && nilai[beda] < juara.nilai[beda])) juara = { nilai, hasil: salinan };
    if (!juara.nilai[0] && juara.nilai[2] <= 1 && !juara.nilai[3]) break;
  }
  for (const s of juara.hasil) sesi[s.asal].tutor = s.tutor;
  return sesi;
}

/** Hasil: [belum terisi, jumlah kuadrat beban, selisih beban, pengulangan di kelas yang sama]; makin kecil makin baik. */
function satuKali(sesi, tutor, awal) {
  const pegang = new Map(tutor.map((t) => [t, new Set()]));
  sesi.forEach((s, i) => { if (s.tutor) pegang.get(s.tutor)?.add(i); });
  let jatah = JATAH;
  const beban = (t) => (awal.get(t) ?? 0) + pegang.get(t).size;
  const pasang = (i, t) => { sesi[i].tutor = t; pegang.get(t).add(i); };
  const lepas = (i) => { const t = sesi[i].tutor; pegang.get(t).delete(i); sesi[i].tutor = ''; return t; };
  const sekelas = (i, t, kecuali) => [...pegang.get(t)].filter((j) => j !== i && j !== kecuali && sesi[j].kelas === sesi[i].kelas);
  const cocok = (i, t, kecuali = -1) => {
    if (!sesi[i].boleh.has(t)) return false;
    for (const j of pegang.get(t)) if (j !== i && j !== kecuali && tumpuk(sesi[i], sesi[j])) return false;
    const teman = sekelas(i, t, kecuali);
    return teman.length < MAKS_SEKELAS && !teman.some((j) => sesi[j].mapel === sesi[i].mapel);
  };

  const simpan = () => sesi.map((s) => s.tutor);
  const pulihkan = (isi) => {
    sesi.forEach((s, i) => { if (s.tutor && s.tutor !== isi[i]) lepas(i); });
    sesi.forEach((s, i) => { if (isi[i] && !s.tutor) pasang(i, isi[i]); });
  };

  /** Kumpulan sesi milik t yang harus digeser agar t bisa mengambil sesi i, paling banyak dua. */
  function yangDigeser(i, t) {
    if (!sesi[i].boleh.has(t)) return [];
    const milik = [...pegang.get(t)];
    const wajib = milik.filter((j) => tumpuk(sesi[i], sesi[j]) || (sesi[j].kelas === sesi[i].kelas && sesi[j].mapel === sesi[i].mapel));
    const teman = milik.filter((j) => !wajib.includes(j) && sesi[j].kelas === sesi[i].kelas);
    const pilihan = teman.length >= MAKS_SEKELAS ? teman.map((j) => [...wajib, j]) : wajib.length ? [wajib] : milik.map((j) => [j]);
    return pilihan.filter((p) => p.length <= 2 && !p.some((j) => sesi[j].tetap));
  }

  /** Mencari tutor untuk sesi i. Bila semua terhalang, sesi lain digeser ke tutor lain, dan seterusnya sampai sedalam langkah. */
  function geser(i, batas, langkah, dicoba) {
    const calon = tutor.map((t) => ({ t, b: beban(t), k: sekelas(i, t).length })).sort((x, y) => x.b - y.b || x.k - y.k);
    for (const { t, b } of calon) if (b < batas && cocok(i, t)) { pasang(i, t); return true; }
    if (!langkah || (jatah -= 1) < 0) return false;
    for (const { t } of calon) {
      if (dicoba.has(`${i} ${t}`)) continue;
      dicoba.add(`${i} ${t}`);
      for (const pindah of yangDigeser(i, t)) {
        const sebelum = simpan();
        pindah.forEach(lepas);
        pasang(i, t);
        if (pindah.every((j) => geser(j, batas, langkah - 1, dicoba))) return true;
        pulihkan(sebelum);
      }
    }
    return false;
  }
  const carikan = (i, batas) => tutor.some((t) => beban(t) < batas) && PANJANG_GESER.some((n) => geser(i, batas, n, new Set()));

  const kosong = () => sesi.map((s, i) => i).filter((i) => !sesi[i].tutor).sort((a, b) => sesi[a].boleh.size - sesi[b].boleh.size);
  for (let batas = 1; batas <= MAKS_BEBAN; batas += 1) for (const i of kosong()) carikan(i, batas);

  // Masih ada yang kosong: kosongkan satu sesi lain sebagai gantinya, karena kadang itu membuka jalan untuk dua sesi
  let terisi = simpan(), sedikit = kosong().length;
  for (let n = 0; sedikit && n < 60 && jatah > 0; n += 1) {
    const daftar = kosong(), i = daftar[n % daftar.length];
    const tukar = tutor.flatMap((t) => yangDigeser(i, t).filter((p) => p.length === 1).map(([j]) => [t, j]));
    if (!tukar.length) continue;
    const [t, j] = tukar[(n * 7) % tukar.length];
    lepas(j);
    pasang(i, t);
    for (const x of kosong()) if (x !== j) carikan(x, MAKS_BEBAN);
    if (!sesi[j].tutor) carikan(j, MAKS_BEBAN);
    if (kosong().length < sedikit) { terisi = simpan(); sedikit = kosong().length; }
  }
  pulihkan(terisi);

  // Meratakan: pindahkan satu sesi dari tutor terbanyak bila penerimanya tetap lebih ringan
  const ratakan = () => {
    const semua = tutor.map(beban);
    if (Math.max(...semua) - Math.min(...semua) <= 1) return false; // sudah serata mungkin
    for (const t of [...tutor].sort((a, b) => beban(b) - beban(a))) {
      for (const i of [...pegang.get(t)]) {
        if (sesi[i].tetap) continue;
        lepas(i);
        if (carikan(i, beban(t))) return true;
        pasang(i, t);
      }
    }
    return false;
  };
  while (ratakan());

  // Mengurangi tutor yang mengajar dua kali di kelas yang sama, tanpa mengubah kemerataan
  const ulangan = () => tutor.reduce((n, t) => n + [...pegang.get(t)].filter((i) => sekelas(i, t).length).length, 0);
  const sebar = () => {
    const mula = ulangan();
    if (!mula) return false;
    for (let i = 0; i < sesi.length; i += 1) {
      const a = sesi[i].tutor;
      if (!a || sesi[i].tetap || !sekelas(i, a).length) continue;
      lepas(i);
      for (const t of tutor) {
        if (t !== a && beban(t) === beban(a) && cocok(i, t)) {
          pasang(i, t);
          if (ulangan() < mula) return true;
          lepas(i);
        }
      }
      pasang(i, a);
      for (let j = 0; j < sesi.length; j += 1) {
        const b = sesi[j].tutor;
        if (!b || b === a || sesi[j].tetap) continue;
        lepas(i); lepas(j);
        if (cocok(i, b) && cocok(j, a)) {
          pasang(i, b); pasang(j, a);
          if (ulangan() < mula) return true;
          lepas(i); lepas(j);
        }
        pasang(i, a); pasang(j, b);
      }
    }
    return false;
  };
  while (sebar());
  const semua = tutor.map(beban);
  return [kosong().length, semua.reduce((n, b) => n + b * b, 0), Math.max(...semua) - Math.min(...semua), ulangan()];
}

/** Jumlah sesi sehari terbanyak tiap tutor di periode lain yang aktif, pada hari belajar periode ini. */
export function bebanLuar(periode, sibuk) {
  const perHari = new Map(), hasil = new Map();
  for (const x of sibuk) {
    for (const t of x.dates) {
      if (!jamBerjalan(periode, { program: 'ism' }, t)) continue; // bukan hari belajar periode ini
      const k = `${x.tutor_id} ${t}`, n = (perHari.get(k) ?? 0) + 1;
      perHari.set(k, n);
      if (n > (hasil.get(x.tutor_id) ?? 0)) hasil.set(x.tutor_id, n);
    }
  }
  return hasil;
}

/** Beban tiap tutor: [{ id, sesi, camp, luar, total }], terberat dulu. */
export function hitungBeban(baris, tutor, camp, luar) {
  return tutor.map((id) => {
    const n = baris.filter((b) => b.tutor_id === id).length, c = camp.has(id), l = luar.get(id) ?? 0;
    return { id, sesi: n, camp: c, luar: l, total: n + l + (c ? BEBAN_CAMP : 0) };
  }).sort((a, b) => b.total - a.total);
}

/** Kelas yang sudah ada di jadwal: [{ kode, jenis, room_id }]. jenis: 'utama' atau id jam ISM. */
export function kelasDariBaris(baris, { slots }) {
  const hasil = new Map();
  for (const b of baris) {
    const kode = rapikanKode(b.class_code), slot = slots.get(b.slot_id);
    if (!kode || !slot) continue;
    const jenis = slot.program === 'ism' ? slot.id : 'utama', kunci = `${kode} ${jenis}`;
    if (!hasil.has(kunci)) hasil.set(kunci, { kode, jenis, room_id: b.room_id });
    hasil.get(kunci).room_id ||= b.room_id;
  }
  return [...hasil.values()];
}

/** Jam yang dipakai satu jenis kelas. Main class memakai semua jam Intensive yang aktif. */
export const jamKelas = (jenis, slots) => [...slots.values()].filter((s) => s.is_active && (jenis === 'utama' ? s.program === 'intensive' : s.id === jenis))
  .sort((a, b) => a.start_time.localeCompare(b.start_time));

/** Hasil: larik sepanjang kelas, tiap isinya { kode?, room_id? } berisi pesan. */
export function periksaKelas(kelas, { slots }) {
  return kelas.map((k, i) => {
    const h = {}, jamnya = jamKelas(k.jenis, slots);
    if (!k.kode) h.kode = 'Isi kode kelas.';
    if (!k.room_id) h.room_id = 'Pilih ruangan.';
    for (const l of kelas.slice(0, i)) {
      if (!jamKelas(l.jenis, slots).some((a) => jamnya.some((b) => tumpuk(a, b)))) continue;
      if (k.kode && k.kode === l.kode) h.kode ??= 'Kelas ini sudah ada di daftar.';
      else if (k.room_id && k.room_id === l.room_id) h.room_id ??= `Ruangan ini sudah dipakai ${l.kode || 'kelas lain'} pada jam yang sama.`;
    }
    return h;
  });
}

/**
 * kelas: [{ kode, jenis, room_id, gantiRuang }] adalah seluruh kelas periode ini. Baris kelas yang tidak ada di sini dihapus,
 * kecuali baris yang belum punya kode. ulang: semua tutor dipilih ulang. Bila tidak, tutor aktif yang sudah dipasang dipertahankan.
 * peserta: id tutor yang ikut dibagi. Hasil: { baris, kosong: [teks], dibagi }.
 */
export function susunOtomatis({ kelas, baris, ulang, peserta, periode, acuan, sibuk, curhat, camp, hariIni }) {
  const { slots, tutors } = acuan;
  const jadi = baris.filter((b) => !rapikanKode(b.class_code) || !slots.has(b.slot_id)).map((b) => ({ ...b }));
  const tanpaKode = new Set(jadi);
  for (const k of kelas) {
    const milik = baris.filter((b) => !(!rapikanKode(b.class_code) || !slots.has(b.slot_id)) && rapikanKode(b.class_code) === k.kode
      && (slots.get(b.slot_id).program === 'ism' ? b.slot_id : 'utama') === k.jenis).map((b) => ({ ...b, room_id: k.gantiRuang || !b.room_id ? k.room_id : b.room_id }));
    const sisa = MAPEL.filter((m) => !milik.some((b) => b.subject.trim().toLowerCase() === m.toLowerCase()));
    const baru = jamKelas(k.jenis, slots).filter((s) => !milik.some((b) => b.slot_id === s.id))
      .map((s) => ({ id: null, class_code: k.kode, slot_id: s.id, room_id: k.room_id, tutor_id: '', subject: k.jenis === 'utama' ? sisa.shift() ?? '' : 'Speaking' }));
    jadi.push(...[...milik, ...baru].sort((a, b) => slots.get(a.slot_id).start_time.localeCompare(slots.get(b.slot_id).start_time)));
  }

  const ikut = new Set(peserta), luar = bebanLuar(periode, sibuk), sebab = new Map();
  const sesi = jadi.map((b) => {
    const slot = slots.get(b.slot_id);
    const tetap = tanpaKode.has(b) || (!ulang && Boolean(tutors.get(b.tutor_id)?.is_active));
    const s = { start_time: slot?.start_time ?? '', end_time: slot?.end_time ?? '', kelas: rapikanKode(b.class_code) || b, mapel: b.subject.trim().toLowerCase(), tutor: tetap ? b.tutor_id : '', tetap, boleh: new Set() };
    if (tetap) return s;
    const halang = { sibuk: [], curhat: [] };
    for (const t of peserta) {
      const coba = { slot_id: b.slot_id, tutor_id: t, room_id: '' };
      if (periksaSibuk(coba, periode, acuan, sibuk).tutor_id) halang.sibuk.push(t);
      else if (curhatKena(coba, periode, acuan, curhat, hariIni).length) halang.curhat.push(t);
      else s.boleh.add(t);
    }
    sebab.set(s, halang);
    return s;
  });
  // Tutor yang tidak ikut tetap dihitung bila sudah memegang baris yang dipertahankan
  const semua = [...new Set([...peserta, ...sesi.map((s) => s.tutor).filter(Boolean)])];
  const awal = new Map(semua.map((t) => [t, (luar.get(t) ?? 0) + (camp.has(t) ? BEBAN_CAMP : 0)]));
  const perlu = sesi.map((s, i) => i).filter((i) => !sesi[i].tetap);
  // Baris tanpa kode yang belum bertutor bukan bagian dari pembagian
  bagiTutor(sesi.filter((s) => !s.tetap || s.tutor), semua, awal);
  perlu.forEach((i) => { jadi[i].tutor_id = sesi[i].tutor; });

  const nama = (daftar) => daftar.map((t) => tutors.get(t).full_name).join(', ');
  const kosong = perlu.filter((i) => !sesi[i].tutor).map((i) => {
    const s = sesi[i], h = sebab.get(s), lain = [...s.boleh];
    const mengajar = lain.filter((t) => sesi.some((x) => x.tutor === t && tumpuk(x, s)));
    const penuh = lain.filter((t) => !mengajar.includes(t) && awal.get(t) + sesi.filter((x) => x.tutor === t).length >= MAKS_BEBAN);
    const kelasSama = lain.filter((t) => !mengajar.includes(t) && !penuh.includes(t));
    const alasan = [
      mengajar.length && `${mengajar.length} tutor mengajar kelas lain pada jam itu`,
      penuh.length && `${penuh.length} tutor sudah ${MAKS_BEBAN} sesi sehari, camp dihitung ${BEBAN_CAMP} (${nama(penuh)})`,
      h.sibuk.length && `${h.sibuk.length} tutor mengajar di periode lain (${nama(h.sibuk)})`,
      h.curhat.length && `${h.curhat.length} tutor kena curhat (${nama(h.curhat)})`,
      kelasSama.length && `${kelasSama.length} tutor sudah cukup di kelas ini (${nama(kelasSama)})`,
    ].filter(Boolean);
    return `${jadi[i].class_code}, ${jam(s.start_time)}-${jam(s.end_time)}${jadi[i].subject ? ` ${jadi[i].subject}` : ''}: ${ikut.size ? alasan.join('; ') : 'tidak ada tutor yang ikut'}.`;
  });
  return { baris: jadi, kosong, dibagi: perlu.length };
}

/** Kode kelas berikutnya: PIM-A1 menjadi PIM-A2. */
export const kodeBerikut = (kode) => (/\d+$/.test(kode) ? kode.replace(/\d+$/, (n) => String(Number(n) + 1)) : '');
