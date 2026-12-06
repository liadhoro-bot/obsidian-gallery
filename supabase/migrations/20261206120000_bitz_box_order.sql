-- The Bitz Box order: people drag cards around like sticky notes. Bits live in
-- four tables, so the order is kept as one list of "kind:id" keys per person.
-- Bits missing from the list (saved since the last drag) show first, newest
-- first; keys of bits that were filed or deleted are simply skipped.

create table if not exists public.bitz_box_order (
  user_id uuid primary key references auth.users (id) on delete cascade,
  item_keys text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.bitz_box_order enable row level security;

drop policy if exists "Users manage their own Bitz Box order" on public.bitz_box_order;
create policy "Users manage their own Bitz Box order"
on public.bitz_box_order
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

grant select, insert, update, delete on public.bitz_box_order to authenticated;
