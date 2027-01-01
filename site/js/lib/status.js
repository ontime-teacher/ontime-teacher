/** Nama status kehadiran untuk ditampilkan. */
export const STATUS_HADIR = {
  belum_absen: 'Belum Absen', tepat_waktu: 'Tepat Waktu', terlambat: 'Terlambat',
  tidak_hadir: 'Tidak Hadir', sakit: 'Sakit', izin: 'Izin',
};
export const JENIS_PENGAJUAN = { koreksi: 'Koreksi absen', sakit: 'Sakit', izin: 'Izin' };
export const STATUS_PENGAJUAN = { menunggu: 'Menunggu', disetujui: 'Disetujui', ditolak: 'Ditolak', tercatat: 'Tercatat', ditarik: 'Ditarik' };
export const persen = (v) => (v === null || v === undefined ? '-' : `${String(v).replace('.', ',')}%`);
