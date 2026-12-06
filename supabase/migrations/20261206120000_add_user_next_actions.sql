-- My Next Action: a painter can set their own next step from the dashboard's
-- + button. While one is active it takes the Recommended Action card's place;
-- marking it done (or clearing it) brings the recommendation back.
create table if not exists public.user_next_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  note text check (note is null or char_length(note) <= 500),
  -- optional: the unit this step belongs to (Go opens it)
  unit_id uuid references public.units(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'done', 'cleared')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One active next action per painter; finished ones stay as history.
create unique index if not exists user_next_actions_one_active_idx
  on public.user_next_actions (user_id)
  where status = 'active';

create index if not exists user_next_actions_user_created_idx
  on public.user_next_actions (user_id, created_at desc);

alter table public.user_next_actions enable row level security;

drop policy if exists "Users can select their next actions" on public.user_next_actions;
create policy "Users can select their next actions"
  on public.user_next_actions for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their next actions" on public.user_next_actions;
create policy "Users can insert their next actions"
  on public.user_next_actions for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their next actions" on public.user_next_actions;
create policy "Users can update their next actions"
  on public.user_next_actions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their next actions" on public.user_next_actions;
create policy "Users can delete their next actions"
  on public.user_next_actions for delete
  using (auth.uid() = user_id);
