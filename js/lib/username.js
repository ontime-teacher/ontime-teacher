// Aturan tech spec 5.1. Harus sama dengan constraint profiles_username_format di database.
export const normalkanUsername = (teks) => String(teks ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export const usernameSah = (teks) => {
  const u = normalkanUsername(teks);
  return u.length >= 3 && u.length <= 30 && /^[a-z0-9]+((\. |\.| )[a-z0-9]+)*$/.test(u);
};

export const alamatInternal = (teks, domain) => `${normalkanUsername(teks).replaceAll(' ', '_')}@${domain}`;
