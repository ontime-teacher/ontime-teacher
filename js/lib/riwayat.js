// Mengubah baris audit_logs menjadi kalimat yang bisa dibaca. Tidak mengenal Supabase maupun DOM.
import { HARI } from './curhat.js?v=8c1f2d8';
import { namaKelas } from './jadwal.js?v=8c1f2d8';
import { JENIS_KELAMIN } from './siswa.js?v=8c1f2d8';
import { STATUS_HADIR } from './status.js?v=8c1f2d8';
import { jamWita, tampilTanggal } from './tanggal.js?v=8c1f2d8';

export const OBJEK = {
  attendance: 'Absensi', requests: 'Pengajuan', class_sessions: 'Sesi', profiles: 'Akun', app_settings: 'Pengaturan',
  periods: 'Periode', schedules: 'Jadwal', buildings: 'Gedung', rooms: 'Ruangan', lesson_slots: 'Jam pelajaran', programs: 'Program', branding: 'Logo',
  tutor_unavailability: 'Curhat', camp_tutors: 'Tutor camp', students: 'Siswa', enrollments: 'Kelas siswa', grades: 'Nilai siswa',
};
export const AKSI = { insert: 'Ditambah', update: 'Diubah', delete: 'Dihapus', reset_password: 'Password direset' };

const KOLOM = {
  full_name: 'Nama', username: 'Username', wa_number: 'WhatsApp', role: 'Peran', is_active: 'Aktif', must_change_password: 'Wajib ganti password',
  logo: 'Logo', name: 'Nama', latitude: 'Latitude', longitude: 'Longitude', radius_m: 'Radius (meter)', building_id: 'Gedung', program: 'Program',
  start_time: 'Jam mulai', end_time: 'Jam selesai', start_date: 'Tanggal mulai', end_date: 'Tanggal selesai', status: 'Status',
  slot_id: 'Jam pelajaran', room_id: 'Ruangan', tutor_id: 'Tutor', subject: 'Mata pelajaran', class_code: 'Kode kelas', period_id: 'Periode',
  original_tutor_id: 'Tutor asal', assigned_tutor_id: 'Tutor bertugas', starts_at: 'Mulai', ends_at: 'Selesai', session_date: 'Tanggal',
  tolerance_minutes: 'Toleransi (menit)', open_before_minutes: 'Absen dibuka (menit)', reminder_minutes: 'Pengingat (menit)',
  reminder_move_minutes: 'Pengingat pindah gedung (menit)', staff_alert_minutes: 'Peringatan staf (menit)', correction_days: 'Batas koreksi (hari)',
  is_cancelled: 'Dibatalkan', cancel_reason: 'Alasan batal', checked_in_at: 'Waktu absen', late_minutes: 'Terlambat (menit)',
  gps: 'Lokasi', distance_m: 'Jarak (meter)', review_status: 'Pemeriksaan', review_reasons: 'Alasan dicek', review_note: 'Catatan pemeriksaan',
  score: 'Nilai', filled_by: 'Diisi oleh', gender: 'Jenis kelamin', pt_grammar: 'PT Grammar', pt_speaking: 'PT Speaking', stopped_on: 'Berhenti mulai', student_id: 'Siswa',
  days: 'Hari', until: 'Berlaku sampai', reviewed_by: 'Diperiksa oleh', reviewed_at: 'Diperiksa pada', decided_by: 'Diputuskan oleh', decided_at: 'Diputuskan pada', decision_note: 'Catatan keputusan',
};
const NILAI = {
  ...STATUS_HADIR, staff_akademik: 'Staff Akademik', tutor: 'Tutor', intensive: 'Intensive', ism: 'ISM', pim: 'PIM', dc: 'DC', hc: 'HC', draf: 'Draf', aktif: 'Aktif', selesai: 'Selesai',
  tidak_perlu: 'Tidak Perlu', perlu_dicek: 'Perlu Dicek', disetujui: 'Disetujui', ditolak: 'Ditolak', menunggu: 'Menunggu', tercatat: 'Tercatat', ditarik: 'Ditarik',
  di_dalam: 'Di dalam area', di_luar: 'Di luar area', tidak_terbaca: 'Tidak terbaca', koreksi: 'Koreksi',
  gps_tidak_terbaca: 'Lokasi tidak terbaca', di_luar_area: 'Di luar area', selfie_tidak_ada: 'Selfie tidak ada',
};
const TABEL_KOLOM = {
  building_id: 'buildings', slot_id: 'lesson_slots', room_id: 'rooms', period_id: 'periods', tutor_id: 'profiles', original_tutor_id: 'profiles',
  assigned_tutor_id: 'profiles', reviewed_by: 'profiles', filled_by: 'profiles', decided_by: 'profiles',
};

/** Namanya adalah nama orangnya: [tabel orang, kolom id, nama sisipannya di SUMBER]. */
const MILIK = {
  tutor_unavailability: ['profiles', 'tutor_id', 'tutor'], camp_tutors: ['profiles', 'tutor_id', 'tutor'], enrollments: ['students', 'student_id', 'student'],
};

/** Semua id yang perlu dicari namanya: { tabel: Set(id) }. */
export function acuanRiwayat(daftar) {
  const acuan = {};
  const tambah = (tabel, id) => { if (id) (acuan[tabel] ??= new Set()).add(id); };
  for (const r of daftar) {
    if (!['app_settings', 'branding'].includes(r.entity)) tambah(r.entity, r.entity_id);
    if (MILIK[r.entity]) tambah(MILIK[r.entity][0], (r.new_value ?? r.old_value)?.[MILIK[r.entity][1]]);
    if (r.action === 'update') {
      for (const v of [r.old_value, r.new_value]) {
        for (const [k, tabel] of Object.entries(TABEL_KOLOM)) tambah(tabel, v?.[k]);
      }
    }
  }
  return acuan;
}

const waktu = (iso) => `${tampilTanggal(new Date(Date.parse(iso) + 8 * 36e5).toISOString().slice(0, 10))} ${jamWita(iso)}`;

function namaObjek(tabel, id, peta, isi = {}) {
  const b = peta.get(`${tabel}:${id}`) ?? isi ?? {};
  if (tabel === 'class_sessions' && b.starts_at) return [b.subject, waktu(b.starts_at), b.room_name].filter(Boolean).join(', ');
  if (tabel === 'attendance' && b.starts_at) return `${b.assigned_tutor_name}, ${b.subject}, ${waktu(b.starts_at)}`;
  if (tabel === 'requests' && b.type) return [NILAI[b.type], b.date_from && tampilTanggal(b.date_from)].filter(Boolean).join(', ');
  if (tabel === 'grades' && b.full_name) return [b.full_name, b.class_code, b.subject, b.kind === 'ujian' ? 'ujian' : '', tampilTanggal(b.graded_on)].filter(Boolean).join(', ');
  if (MILIK[tabel]) {
    const [orang, kolom, sisipan] = MILIK[tabel];
    return [b[sisipan]?.full_name ?? peta.get(`${orang}:${isi?.[kolom]}`)?.full_name, b.class_code].filter(Boolean).join(', ');
  }
  return b.full_name ?? b.name ?? (b.subject ? namaKelas(b) : '');
}

function nilai(k, v, peta) {
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return 'kosong';
  if (v === true) return 'Ya';
  if (v === false) return 'Tidak';
  if (Array.isArray(v)) return v.map((x) => nilai(k, x, peta)).join(', ');
  if (TABEL_KOLOM[k]) return namaObjek(TABEL_KOLOM[k], v, peta) || 'data yang sudah tidak ada';
  if (k === 'days') return HARI[v];
  if (k === 'gender') return JENIS_KELAMIN[v] ?? v;
  const s = String(v);
  if (/^\d{4}-\d\d-\d\dT/.test(s)) return waktu(s);
  if (/^\d{4}-\d\d-\d\d$/.test(s)) return tampilTanggal(s);
  if (/^\d\d:\d\d(:\d\d)?$/.test(s)) return s.slice(0, 5).replace(':', '.');
  return NILAI[s] ?? s;
}

/** Hasil: { objek, nama, aksi, perubahan: [{ kolom, lama, baru }] } */
export function bacaRiwayat(r, peta) {
  return {
    objek: OBJEK[r.entity] ?? r.entity,
    nama: namaObjek(r.entity, r.entity_id, peta, r.new_value ?? r.old_value),
    aksi: AKSI[r.action] ?? r.action,
    perubahan: r.action !== 'update' ? [] : Object.keys(r.new_value ?? {}).map((k) => ({
      kolom: KOLOM[k] ?? k, lama: nilai(k, r.old_value?.[k], peta), baru: nilai(k, r.new_value[k], peta),
    })),
  };
}
