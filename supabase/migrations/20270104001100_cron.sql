create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Nama job tetap, sehingga menjalankan ulang memperbarui job yang sama. Waktu cron memakai UTC.
select cron.schedule('ott-queue', '* * * * *', 'select private.run_queue_tasks()');
select cron.schedule('ott-status', '* * * * *', 'select private.run_status_tasks()');
select cron.schedule('ott-daily', '0 18 * * *', 'select private.run_daily_tasks()');
select cron.schedule('ott-cron-log', '30 18 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
