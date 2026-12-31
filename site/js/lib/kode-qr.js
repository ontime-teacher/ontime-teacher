/** Penanda QR ruangan OnTime Teacher; sisanya adalah kode ruangan. */
export const AWALAN = 'OTT1:';
export const kodeRuangan = (isi) => (isi.startsWith(AWALAN) ? isi.slice(AWALAN.length).trim() : null);
