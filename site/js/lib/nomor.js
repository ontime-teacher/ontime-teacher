// Aturan nomor WhatsApp (BR-003). Sama dengan constraint profiles_wa_format di database.
export const normalkanNomor = (teks) =>
  String(teks ?? '').replace(/[\s().-]/g, '').replace(/^\+62/, '62').replace(/^0/, '62');

export const nomorSah = (nomor) => /^62[0-9]{8,13}$/.test(nomor);
