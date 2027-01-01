// Mengubah error Supabase menjadi { code, message, fieldErrors, detail } sesuai tech spec 10.1.
import { jamWita as jam } from './lib/tanggal.js?v=8c1f2d8';

const PESAN = {
  LOGIN_FAILED: 'Username atau password salah.',
  ACCOUNT_INACTIVE: 'Akun tidak aktif. Hubungi Staff Akademik.',
  RATE_LIMITED: 'Terlalu banyak percobaan. Tunggu 5 menit.',
  SESSION_EXPIRED: 'Sesi habis. Silakan masuk lagi.',
  FORBIDDEN: 'Anda tidak punya akses untuk tindakan ini.',
  USERNAME_TAKEN: 'Username sudah dipakai.',
  REQUEST_PENDING: 'Koreksi untuk sesi ini masih menunggu keputusan.',
  DUPLICATE: 'Data dengan nama yang sama sudah ada.',
  RELATION_INVALID: 'Data terkait tidak ditemukan atau masih dipakai.',
  VALIDATION: 'Periksa kembali isian Anda.',
  PROGRAM_INACTIVE: 'Program ini nonaktif. Aktifkan dulu di menu Pengaturan.',
  BUSY: 'Data sedang diproses. Coba lagi.',
  NOT_FOUND: 'Data tidak ditemukan.',
  CONFLICT: 'Data sudah diproses orang lain.',
  REASON_REQUIRED: 'Isi alasannya.',
  QR_INVALID: 'QR tidak dikenal atau sudah diganti. Hubungi Staff Akademik.',
  WRONG_ROOM: (d) => `Ruangan salah. Kelas Anda di ${d.room_name}, ${d.building_name}.`,
  TOO_EARLY: (d) => `Absen dibuka pukul ${jam(d.opens_at)}.`,
  NO_SESSION: 'Tidak ada kelas yang bisa diabsen sekarang.',
  MARKED_ABSENT: 'Anda tercatat sakit, izin, atau tidak hadir. Ajukan koreksi.',
  SELFIE_EXPIRED: 'Batas selfie sudah lewat. Absen akan dicek Staff Akademik.',
  FILE_MISSING: 'Foto belum terunggah. Coba lagi.',
  SESSION_NOT_STARTED: 'Kelas belum dimulai.',
  CORRECTION_EXPIRED: 'Batas waktu koreksi sudah lewat.',
  ARRIVAL_INVALID: 'Jam datang harus sebelum kelas selesai dan tidak boleh di masa depan.',
  REQUEST_OVERLAP: 'Sudah ada pengajuan untuk tanggal itu.',
  LEAVE_TOO_LATE: 'Izin harus diajukan sebelum kelas pertama dimulai.',
  SCHEDULE_INVALID: 'Jadwal belum bisa disimpan. Periksa baris yang ditandai.',
  SESSION_CONFLICT: 'Bentrok dengan sesi lain, misalnya tutor pengganti.',
  PERIOD_NOT_DRAFT: 'Hanya periode Draf yang bisa diubah dengan cara ini.',
  PERIOD_CLOSED: 'Periode sudah selesai.',
  PERIOD_ENDED: 'Periode sudah selesai.',
  PERIOD_NOT_ACTIVE: 'Periode ini sudah tidak aktif.',
  PERIOD_STARTED: 'Sudah ada kelas yang mulai atau diabsen, jadi periode tidak bisa dikembalikan ke Draf.',
  PERIOD_NOT_STARTED: 'Belum ada kelas yang mulai. Pakai Kembalikan ke Draf.',
  PERIOD_HAS_STUDENTS: 'Periode ini sudah berisi siswa. Hapus siswanya dulu di menu Siswa.',
  PERIOD_EMPTY: 'Isi jadwal dulu sebelum mengaktifkan periode.',
  STUDENT_EXISTS: (d) => `${d.full_name} sudah ada di kelas itu.`,
  GRADE_LOCKED: 'Ada nilai yang sudah tidak bisa diisi, misalnya karena jadwal atau kelas siswanya berubah. Muat ulang nilainya.',
  STOP_DATE_INVALID: 'Tanggal berhenti harus di dalam periode.',
  SESSION_CLOSED: 'Sesi sudah selesai, dimulai, atau dibatalkan.',
  ALREADY_CHECKED_IN: 'Tutor sudah absen, jadi tidak bisa diganti.',
  TUTOR_INACTIVE: 'Tutor tidak aktif.',
  TUTOR_ABSENT: 'Tutor itu sakit atau izin pada tanggal ini.',
  TUTOR_CONFLICT: 'Tutor itu sudah mengajar pada jam yang sama.',
  IN_USE: (d) => `Masih dipakai ${d.future_sessions} sesi mendatang.`,
  HAS_HISTORY: 'Data ini sudah pernah dipakai, jadi tidak bisa dihapus. Pakai Nonaktifkan.',
  LAST_STAFF: 'Minimal harus ada satu Staff Akademik aktif.',
  HAS_FUTURE_SESSIONS: (d) => `Alihkan dulu ${d.count} sesi mendatang.`,
  USE_CHANGE_PASSWORD: 'Untuk akun sendiri, pakai Ganti Password.',
  WRONG_PASSWORD: 'Password lama salah.',
  PHOTO_INVALID: 'Foto harus JPEG dan maksimal 300 KB.',
  NETWORK: 'Tidak bisa terhubung. Periksa internet lalu coba lagi.',
  UNKNOWN: 'Terjadi kesalahan. Coba lagi atau hubungi Staff Akademik.',
};

const KODE_ASAL = {
  invalid_credentials: 'LOGIN_FAILED', user_banned: 'ACCOUNT_INACTIVE',
  over_request_rate_limit: 'RATE_LIMITED', PGRST116: 'NOT_FOUND',
  PGRST301: 'SESSION_EXPIRED', PGRST303: 'SESSION_EXPIRED',
  42501: 'FORBIDDEN', 23503: 'RELATION_INVALID', 40001: 'BUSY', '40P01': 'BUSY',
  23514: 'VALIDATION', 23502: 'VALIDATION', '22P02': 'VALIDATION', 22007: 'VALIDATION', 22008: 'VALIDATION',
};

function cariKode(e, status) {
  const teks = `${e.message ?? ''} ${e.details ?? ''}`;
  if (e.code === 'P0001') return PESAN[e.message] ? e.message : 'UNKNOWN';
  if (e.code === '23505') {
    if (teks.includes('profiles_username_key_uq')) return 'USERNAME_TAKEN';
    if (teks.includes('requests_pending_correction_uq')) return 'REQUEST_PENDING';
    return 'DUPLICATE';
  }
  if (e.code === '23P01') return 'SESSION_CONFLICT';
  if (KODE_ASAL[e.code]) return KODE_ASAL[e.code];
  if (PESAN[e.code]) return e.code; // sudah kode aplikasi, dari Edge Function
  if (e.name === 'AuthRetryableFetchError' || /fetch|network|abort|timeout|timed out|load failed/i.test(`${e.name} ${teks}`)) return 'NETWORK';
  if (status === 401) return 'SESSION_EXPIRED';
  if (status === 429) return 'RATE_LIMITED';
  return 'UNKNOWN';
}

function bacaDetail(e) {
  if (e.detail && typeof e.detail === 'object') return e.detail;
  try { return JSON.parse(e.details) ?? {}; } catch { return {}; }
}

export function keError(e, status = e?.status) {
  const code = cariKode(e ?? {}, status);
  const detail = bacaDetail(e ?? {});
  const p = PESAN[code];
  let message = PESAN.UNKNOWN;
  try { message = typeof p === 'function' ? p(detail) : p; } catch { /* detail tidak lengkap */ }
  console.warn('[ontime]', code, e?.code ?? '', status ?? '');
  return { code, message, fieldErrors: e?.fieldErrors ?? {}, detail };
}

export const berhasil = (data = null) => ({ ok: true, data, error: null });
export const gagal = (e, status) => ({ ok: false, data: null, error: keError(e, status) });
