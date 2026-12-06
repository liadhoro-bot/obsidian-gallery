-- Group projects: one project shared by a host and the members who join it
-- through an invite link. Every unit still belongs to the person who painted
-- it (units.user_id); unit_projects links it into the group project.
--
-- Members read each other's units through server code that checks
-- project_members and then uses the service role, so the existing owner-only
-- policies on units, images and progress stay untouched. Writes to the group
-- tables (joining, invites, removing entries) also go through the service role.

alter table public.projects
  add column if not exists kind text not null default 'personal',
  add column if not exists group_status text not null default 'open',
  add column if not exists event_id uuid references public.community_events(id) on delete set null;

alter table public.projects drop constraint if exists projects_kind_check;
alter table public.projects
  add constraint projects_kind_check check (kind in ('personal', 'group'));

alter table public.projects drop constraint if exists projects_group_status_check;
alter table public.projects
  add constraint projects_group_status_check check (group_status in ('open', 'closed', 'archived'));

create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('host', 'member')),
  status text not null default 'active' check (status in ('active', 'left', 'removed')),
  invite_id uuid,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index if not exists project_members_user_idx
  on public.project_members (user_id, status);

alter table public.project_members enable row level security;

drop policy if exists "Members can read their own memberships" on public.project_members;
create policy "Members can read their own memberships"
on public.project_members
for select
to authenticated
using (auth.uid() = user_id);

grant select on public.project_members to authenticated;

create table if not exists public.project_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  token text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz,
  max_uses integer check (max_uses is null or max_uses > 0),
  use_count integer not null default 0,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists project_invites_project_idx
  on public.project_invites (project_id, created_at desc);

-- No policies: only the service role reads or writes invite tokens.
alter table public.project_invites enable row level security;

alter table public.unit_projects
  add column if not exists hidden_by_host boolean not null default false;
