-- Scheduled-session reminders go out as push (POST /api/sessions/reminders).
-- reminder_sent_at marks a session as reminded so it is sent once.
alter table public.unit_scheduled_sessions
  add column if not exists reminder_sent_at timestamptz;

create index if not exists unit_scheduled_sessions_reminder_due_idx
  on public.unit_scheduled_sessions (scheduled_start_at)
  where notify and status = 'scheduled' and reminder_sent_at is null;

-- Sessions that already started never get a late reminder.
update public.unit_scheduled_sessions
  set reminder_sent_at = now()
  where reminder_sent_at is null and scheduled_start_at < now();

-- Every 5 minutes, with the same Vault secret as the news scheduler.
select cron.schedule(
  'session-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://obsidian-gallery-v3.vercel.app/api/sessions/reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets where name = 'news_ingest_secret'
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
