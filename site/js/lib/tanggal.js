// Tanggal kalender "YYYY-MM-DD", dihitung tanpa zona waktu agar tidak bergeser sehari.
const ms = (iso) => Date.parse(`${iso}T00:00:00Z`);
const bentuk = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

export const tambahHari = (iso, n) => new Date(ms(iso) + n * 864e5).toISOString().slice(0, 10);
/** Jumlah hari termasuk hari pertama dan terakhir. */
export const lamaHari = (mulai, selesai) => Math.round((ms(selesai) - ms(mulai)) / 864e5) + 1;
export const tampilTanggal = (iso) => bentuk.format(new Date(ms(iso)));

const bentukHari = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const tampilHari = (iso) => bentukHari.format(new Date(ms(iso)));
export const tanggalSah = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso ?? '') && !Number.isNaN(ms(iso)) && tambahHari(iso, 0) === iso;

/** Hari mengajar adalah Senin sampai Kamis. */
export const hariMengajar = (iso) => { const h = new Date(ms(iso)).getUTCDay(); return h >= 1 && h <= 4; };
/** Hari mengajar terdekat sesudah (arah 1) atau sebelum (arah -1) tanggal ini. */
export function hariMengajarLain(iso, arah) {
  let t = tambahHari(iso, arah);
  while (!hariMengajar(t)) t = tambahHari(t, arah);
  return t;
}

// ----- Waktu WITA, tidak bergantung pada zona waktu perangkat -----
export const hariIni = () => new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10);
const opsiJam = { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
const bentukJam = new Intl.DateTimeFormat('id-ID', opsiJam);
const bentukDetik = new Intl.DateTimeFormat('id-ID', { ...opsiJam, second: '2-digit' });
export const jamWita = (waktu, detik = false) => (detik ? bentukDetik : bentukJam).format(new Date(waktu)).replaceAll(':', '.');

// ----- Bulan kalender "YYYY-MM" -----
const bentukBulan = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', month: 'long', year: 'numeric' });
export const bulanSah = (b) => /^20\d\d-(0[1-9]|1[0-2])$/.test(b ?? '');
export const bulanIni = () => hariIni().slice(0, 7);
export const tambahBulan = (b, n) => new Date(Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);
export const akhirBulan = (b) => tambahHari(`${tambahBulan(b, 1)}-01`, -1);
export const tampilBulan = (b) => bentukBulan.format(new Date(ms(`${b}-01`)));
