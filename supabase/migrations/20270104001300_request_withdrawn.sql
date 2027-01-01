-- Terpisah karena nilai enum baru belum boleh dipakai di transaksi yang menambahkannya.
alter type public.request_status add value if not exists 'ditarik';
