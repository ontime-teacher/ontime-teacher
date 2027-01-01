/** Menambah ?v=<rilis> pada tautan CSS dan JS relatif, termasuk impor modul, agar browser tidak mencampur versi lama dan baru. */
export const versikan = (teks, versi) => teks.replace(
  /(\bfrom\s*|\bimport\s*\(?\s*|\bsrc=|\bhref=)(["'])(\.{1,2}\/[^"'?\s]+\.(?:js|css))\2/g,
  (_, awal, kutip, alamat) => `${awal}${kutip}${alamat}?v=${versi}${kutip}`);
