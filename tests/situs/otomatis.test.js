// Jadwal otomatis: kualitas pembagian dibandingkan dengan semua kemungkinan, lalu dialognya di Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAKS_BEBAN, bagiTutor, hitungBeban, kodeBerikut, periksaKelas, susunOtomatis } from '../../site/js/lib/otomatis.js';
import { periksaJadwal } from '../../site/js/lib/jadwal.js';
import { tambahHari } from '../../site/js/lib/tanggal.js';
import { siapkanPeramban } from './peramban.js';

const JAM = [['08:00', '09:30'], ['09:45', '11:15'], ['13:00', '14:30'], ['14:45', '16:15'], ['16:30', '18:00'], ['19:00', '20:30']];
const acak = (benih) => () => { benih = (benih * 1103515245 + 12345) % 2147483648; return benih / 2147483648; };
const tumpuk = (a, b) => a.start_time < b.end_time && b.start_time < a.end_time;

/** [belum terisi, jumlah kuadrat beban], atau gagal bila ada aturan yang dilanggar. */
function nilai(sesi, tutor, awal) {
  let kuadrat = 0;
  for (const t of tutor) {
    const milik = sesi.filter((s) => s.tutor === t);
    for (const a of milik) {
      assert.ok(a.boleh.has(t), 'tutor yang tidak boleh');
      for (const b of milik) if (a !== b) assert.ok(!tumpuk(a, b) && !(a.kelas === b.kelas && a.mapel === b.mapel), 'bentrok');
      assert.ok(milik.filter((b) => b.kelas === a.kelas).length <= 2);
    }
    const n = (awal.get(t) ?? 0) + milik.length;
    assert.ok(!milik.length || n <= MAKS_BEBAN, 'beban lebih dari batas');
    kuadrat += n * n;
  }
  return [sesi.filter((s) => !s.tutor).length, kuadrat];
}
/** Hasil terbaik dari semua kemungkinan. */
function terbaik(sesi, tutor, awal) {
  let juara = [Infinity, Infinity];
  const pegang = new Map(tutor.map((t) => [t, []]));
  (function isi(i, kosong) {
    if (kosong > juara[0]) return;
    if (i === sesi.length) {
      const k = tutor.reduce((n, t) => n + ((awal.get(t) ?? 0) + pegang.get(t).length) ** 2, 0);
      if (kosong < juara[0] || k < juara[1]) juara = [kosong, k];
      return;
    }
    const s = sesi[i];
    for (const t of tutor) {
      const m = pegang.get(t);
      if (!s.boleh.has(t) || (awal.get(t) ?? 0) + m.length >= MAKS_BEBAN || m.some((x) => tumpuk(x, s) || (x.kelas === s.kelas && x.mapel === s.mapel)) || m.filter((x) => x.kelas === s.kelas).length >= 2) continue;
      m.push(s); isi(i + 1, kosong); m.pop();
    }
    isi(i + 1, kosong + 1);
  }(0, 0));
  return juara;
}

test('pembagian sama baiknya dengan mencoba semua kemungkinan', () => {
  const r = acak(7);
  let berbeda = 0, kurang = 0;
  const N = 400;
  for (let n = 0; n < N; n += 1) {
    const tutor = ['a', 'b', 'c', 'd'].slice(0, 2 + Math.floor(r() * 3));
    const awal = new Map(tutor.map((t) => [t, r() < 0.25 ? 2 : r() < 0.2 ? 1 : 0]));
    const sesi = [];
    for (let k = 0; k < 2; k += 1) {
      for (let j = 0; j < 4; j += 1) {
        if (r() < 0.1) continue;
        sesi.push({ start_time: JAM[j][0], end_time: JAM[j][1], kelas: `K${k}`, mapel: `m${j}`, tutor: '', tetap: false, boleh: new Set(tutor.filter(() => r() < 0.75)) });
      }
    }
    const hasil = nilai(bagiTutor(sesi, tutor, awal), tutor, awal);
    const ideal = terbaik(sesi, tutor, awal);
    kurang += hasil[0] !== ideal[0];
    berbeda += hasil[1] !== ideal[1];
  }
  assert.equal(kurang, 0, `dari ${N} contoh`);
  assert.ok(berbeda <= N * 0.01, `${berbeda} dari ${N} contoh kurang merata`);
});

const slots = new Map([['I', 'intensive', 0], ['II', 'intensive', 1], ['IV', 'intensive', 2], ['V', 'intensive', 3], ['sore', 'ism', 4], ['malam', 'ism', 5]]
  .map(([id, program, j]) => [id, { id, name: id, program, start_time: `${JAM[j][0]}:00`, end_time: `${JAM[j][1]}:00`, is_active: true }]));
const ruang = (n) => new Map(Array.from({ length: n }, (_, i) => [`r${i}`, { id: `r${i}`, name: `R${i}`, is_active: true, adaTitik: true }]));
const orang = (n) => new Map(Array.from({ length: n }, (_, i) => [`t${i}`, { id: `t${i}`, full_name: `Tutor ${i}`, is_active: true }]));
const periode = { id: 'x', program: 'pim', start_date: '2027-01-11', end_date: '2027-02-05' };
const dasar = (n, isi) => {
  const acuan = { slots, rooms: ruang(12), tutors: orang(n) };
  return { baris: [], ulang: false, peserta: [...acuan.tutors.keys()], periode, acuan, sibuk: [], curhat: [], camp: new Set(), hariIni: '2027-01-02', ...isi };
};
const utama = (n) => Array.from({ length: n }, (_, i) => ({ kode: `PIM-A${i + 1}`, jenis: 'utama', room_id: `r${i}` }));

test('bulan ramai: 6 kelas, 4 ISM, 10 tutor, 2 tutor camp', () => {
  const ism = ['sore', 'malam', 'malam', 'sore'].map((jenis, i) => ({ kode: `ISM-${i + 1}`, jenis, room_id: `r${6 + i}` }));
  const d = dasar(10, { kelas: [...utama(6), ...ism], camp: new Set(['t3', 't7']) });
  const h = susunOtomatis(d);
  assert.deepEqual([h.baris.length, h.dibagi, h.kosong], [28, 28, []]);
  assert.ok(periksaJadwal(h.baris, d.acuan, true).every((x) => !Object.keys(x).length));
  const beban = hitungBeban(h.baris, d.peserta, d.camp, new Map());
  assert.ok(beban[0].total - beban.at(-1).total <= 1, JSON.stringify(beban)); // 28 sesi + 2 camp = 32, jadi 3 atau 4
  assert.ok(beban.filter((x) => x.camp).every((x) => x.sesi <= 2));
  assert.deepEqual(h.baris.slice(0, 4).map((b) => b.subject), ['Grammar', 'Pronunciation', 'Speaking 1', 'Speaking 2']);
  for (const k of utama(6)) assert.equal(new Set(h.baris.filter((b) => b.class_code === k.kode).map((b) => b.tutor_id)).size, 4, k.kode);
  assert.deepEqual(susunOtomatis(d).baris, h.baris); // ditekan lagi, hasilnya sama
});

test('batas 200 baris tetap cepat', () => {
  const d = dasar(60, { kelas: utama(50).map((k, i) => ({ ...k, room_id: `r${i}` })) });
  const awal = performance.now();
  assert.equal(susunOtomatis(d).kosong.length, 0);
  assert.ok(performance.now() - awal < 3000, `${performance.now() - awal} ms`);
});

test('curhat, periode lain, dan batas 4 sesi dihormati serta dijelaskan', () => {
  const curhat = [{ tutor_id: 't0', days: [2], start_time: '13:00:00', end_time: '15:00:00', until: null }];
  const sibuk = [{ tutor_id: 't1', room_id: 'z', start_time: '13:00:00', end_time: '14:30:00', period_name: 'Lama', class_code: 'DC-1', dates: ['2027-01-12', '2027-01-13'] }];
  const h = susunOtomatis(dasar(2, { kelas: utama(1), curhat, sibuk }));
  assert.deepEqual(h.baris.map((b) => b.tutor_id !== ''), [true, true, false, true]);
  assert.equal(h.baris[3].tutor_id, 't1'); // 14.45 masih kena curhat t0
  assert.deepEqual(h.kosong, ['PIM-A1, 13.00-14.30 Speaking 1: 1 tutor mengajar di periode lain (Tutor 1); 1 tutor kena curhat (Tutor 0).']);
  const camp = susunOtomatis(dasar(1, { kelas: [{ kode: 'ISM-1', jenis: 'sore', room_id: 'r0' }, { kode: 'ISM-2', jenis: 'malam', room_id: 'r0' }, { kode: 'PIM-A1', jenis: 'utama', room_id: 'r1' }], camp: new Set(['t0']) }));
  assert.equal(camp.baris.filter((b) => b.tutor_id).length, 2); // camp 2 + 2 sesi = 4
  assert.match(camp.kosong.join(), /sudah 4 sesi sehari, camp dihitung 2 \(Tutor 0\)/);
});

test('isi yang kosong saja, susun ulang, kelas dihapus, dan ruangan diganti', () => {
  const baris = [
    { id: '1', class_code: 'PIM-A1', slot_id: 'I', room_id: 'r0', tutor_id: 't2', subject: 'Writing' },
    { id: '2', class_code: 'PIM-A1', slot_id: 'II', room_id: 'r0', tutor_id: 't9', subject: 'Grammar' }, // tutor nonaktif
    { id: '3', class_code: 'PIM-A9', slot_id: 'I', room_id: 'r1', tutor_id: 't1', subject: 'Grammar' },
    { id: '4', class_code: '', slot_id: 'V', room_id: 'r2', tutor_id: 't0', subject: 'Lama' },
  ];
  const d = dasar(5, { baris, kelas: [{ kode: 'PIM-A1', jenis: 'utama', room_id: 'r0' }] });
  d.acuan.tutors.set('t9', { id: 't9', full_name: 'Lama', is_active: false });
  const h = susunOtomatis(d);
  assert.deepEqual(h.baris.map((b) => b.id), ['4', '1', '2', null, null]); // PIM-A9 hilang, yang tanpa kode tetap
  assert.deepEqual([h.baris[1].tutor_id, h.baris[1].subject], ['t2', 'Writing']);
  assert.notEqual(h.baris[2].tutor_id, 't9');
  assert.deepEqual(h.baris.slice(3).map((b) => b.subject), ['Pronunciation', 'Speaking 1']);
  assert.notEqual(h.baris[4].tutor_id, 't0'); // t0 memegang baris tanpa kode pada jam V
  assert.equal(h.dibagi, 3);
  const u = susunOtomatis({ ...d, ulang: true, peserta: ['t3', 't4'], kelas: [{ ...d.kelas[0], room_id: 'r5', gantiRuang: true }] });
  assert.ok(u.baris.slice(1).every((b) => ['t3', 't4'].includes(b.tutor_id) && b.room_id === 'r5'));
  assert.equal(baris[0].tutor_id, 't2'); // data asal tidak ikut berubah
  assert.deepEqual(periksaKelas([{ kode: 'A', jenis: 'utama', room_id: 'r0' }, { kode: 'B', jenis: 'utama', room_id: 'r0' }, { kode: 'A', jenis: 'utama', room_id: '' }, { kode: 'A', jenis: 'sore', room_id: 'r0' }], d.acuan),
    [{}, { room_id: 'Ruangan ini sudah dipakai A pada jam yang sama.' }, { room_id: 'Pilih ruangan.', kode: 'Kelas ini sudah ada di daftar.' }, {}]);
  assert.deepEqual([kodeBerikut('PIM-A9'), kodeBerikut('PIM')], ['PIM-A10', '']);
});

// ----- Chrome -----
const kini = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10);
const id = {};
const k = siapkanPeramban(5571, async (x) => {
  for (const n of ['Satu', 'Dua', 'Tiga', 'Empat']) id[n] = await x.s.buatAkun(`tutor${n.toLowerCase()}`, `Tutor ${n}`);
  [{ id: id.p }] = await x.s.u.admin(`insert into periods (name, program, start_date, end_date) values ('PIM Uji','pim',$1,$2) returning id`, [tambahHari(kini, 1), tambahHari(kini, 26)]);
  await x.s.u.admin(`insert into tutor_unavailability (tutor_id, days, start_time, end_time, private_reason) values ($1,'{1,2,3,4}','07:00','12:00','Kuliah')`, [id.Empat]);
});
const db = (sql, p) => k.s.u.admin(sql, p);

test('buat otomatis, simpan, susun ulang, lalu aktifkan', async () => {
  const { ctx, page, konsol, foto } = await k.bukaStaf('jadwal');
  await page.goto(`${k.SITUS}jadwal.html?periode=${id.p}`);
  const kelas = page.locator('.kelas-otomatis');
  const buat = () => page.click('#form-otomatis [type=submit]');
  await page.click('#otomatis');
  await buat();
  await page.getByText('Isi kode kelas.').waitFor();
  await kelas.nth(0).getByLabel('Kode kelas').fill('pim - a1');
  await kelas.nth(0).getByLabel('Ruangan').selectOption({ label: 'Ruang 1' });
  await page.click('#otomatis-tambah');
  assert.equal(await kelas.nth(1).getByLabel('Kode kelas').inputValue(), 'PIM-A2');
  await kelas.nth(1).getByLabel('Ruangan').selectOption({ label: 'Ruang 1' });
  await buat();
  await page.getByText('Ruangan ini sudah dipakai PIM-A1 pada jam yang sama.').waitFor();
  await kelas.nth(1).getByLabel('Ruangan').selectOption({ label: 'Ruang 2' });
  await page.click('#otomatis-tambah');
  await kelas.nth(2).getByLabel('Kode kelas').fill('ISM-1');
  await kelas.nth(2).getByLabel('Jenis').selectOption({ label: 'ISM Sesi malam, 19.00-20.30' });
  await kelas.nth(2).getByLabel('Ruangan').selectOption({ label: 'Ruang 1' });
  await page.waitForTimeout(400);
  await foto('otomatis-form');
  await buat();
  await page.getByText('9 sesi mendapat tutor. Periksa dulu').waitFor();
  assert.equal(await page.locator('#baris-jadwal tr').count(), 9);
  assert.equal(await page.locator('.bermasalah').count(), 0);
  assert.equal((await db('select count(*)::int n from schedules'))[0].n, 0); // belum tersimpan
  assert.deepEqual((await page.locator('#beban-daftar li span:last-child').allTextContents()).map((t) => parseInt(t, 10)), [3, 2, 2, 2]);
  await page.waitForTimeout(400);
  await foto('otomatis-hasil');
  await page.click('#simpan');
  await page.locator('#toast', { hasText: 'Jadwal tersimpan' }).waitFor();
  assert.equal((await db(`select count(*)::int n from schedules s join lesson_slots l on l.id = s.slot_id where tutor_id = $1 and l.name in ('I','II')`, [id.Empat]))[0].n, 0);

  // Dibuka lagi: kelasnya sudah terisi
  await page.click('#otomatis');
  assert.deepEqual(await kelas.getByLabel('Kode kelas').evaluateAll((x) => x.map((m) => m.value)), ['ISM-1', 'PIM-A1', 'PIM-A2']);
  await buat();
  await page.getByText('Semua sesi sudah ada tutornya.').waitFor();
  await page.getByLabel('Susun ulang semua tutor').check();
  await page.locator('#otomatis-jumlah').click();
  for (const n of ['Tutor Tiga', 'Tutor Empat']) await page.locator('#otomatis-tutor').getByLabel(n).uncheck();
  assert.equal(await page.textContent('#otomatis-jumlah'), 'Tutor yang ikut dibagi: 2 orang');
  await buat();
  await page.getByText('8 dari 9 sesi mendapat tutor.').waitFor();
  assert.match(await page.textContent('#hasil-kosong'), /sudah 4 sesi sehari/);
  assert.equal(await page.locator('.bermasalah').count(), 1);
  await page.waitForTimeout(400);
  await foto('otomatis-kurang');
  await page.click('#simpan');
  await page.getByText('Jadwal belum bisa disimpan').waitFor();

  // Kelas dihapus dari daftar: barisnya ikut hilang, sisanya cukup untuk dua tutor
  await page.click('#otomatis');
  await kelas.nth(0).getByRole('button', { name: 'Hapus: kelas' }).click();
  await buat();
  await page.waitForFunction(() => document.querySelectorAll('#baris-jadwal tr').length === 8);
  await page.click('#simpan');
  await page.waitForFunction(() => document.getElementById('simpan').disabled && document.getElementById('hasil-otomatis').hidden);
  assert.equal((await db('select count(*)::int n from schedules'))[0].n, 8);
  await page.click('#aktifkan');
  await page.locator('#dialog-konfirmasi [value=lanjut]').click();
  await page.getByText('Periode sudah aktif.').waitFor();
  assert.equal(await page.isVisible('#otomatis'), false);
  assert.deepEqual(konsol, []);
  await ctx.close();
});

test('jadwal otomatis di HP 360 px', async () => {
  const [{ id: p }] = await db(`insert into periods (name, program, start_date, end_date) values ('PIM HP','pim','2027-06-07','2027-07-02') returning id`);
  const { ctx, page, konsol, foto } = await k.bukaStaf('jadwal', 360);
  const muat = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('dialog-otomatis').scrollWidth <= innerWidth);
  await page.goto(`${k.SITUS}jadwal.html?periode=${p}`);
  await page.click('#otomatis');
  await page.waitForTimeout(400);
  assert.ok(await muat());
  await foto('otomatis-form-hp');
  await page.locator('.kelas-otomatis').getByLabel('Kode kelas').fill('PIM-A1');
  await page.locator('.kelas-otomatis').getByLabel('Ruangan').selectOption({ label: 'Ruang 1' });
  await page.click('#form-otomatis [type=submit]');
  await page.getByText('4 sesi mendapat tutor').waitFor();
  assert.ok(await muat());
  await page.waitForTimeout(400);
  await foto('otomatis-hasil-hp');
  assert.deepEqual(konsol, []);
  await ctx.close();
});
