-- Reminders can now be any number of minutes before a session, not only whole
-- hours. Null means an older session: its reminder_hours_before still applies.
alter table public.unit_scheduled_sessions
  add column if not exists reminder_minutes_before integer
  check (reminder_minutes_before between 1 and 1440);

notify pgrst, 'reload schema';

-- Every minute instead of every 5, so "13 minutes before" means 13.
select cron.alter_job(
  job_id := (select jobid from cron.job where jobname = 'session-reminders'),
  schedule := '* * * * *'
);
