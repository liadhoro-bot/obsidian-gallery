-- The Bitz Box: Quick Save keeps each kind of thing in the table the app
-- already uses for it, marked as "not filed yet". Filing it to a unit or a
-- project moves the same row; nothing is copied.
--
--   pictures    image_assets   entity_type = 'bitz_box', entity_id = user id
--   notes       unit_notes     unit_id and project_id both null
--   paint lists themes         in_bitz_box = true (+ theme_paints)
--   links/video entity_links   entity_type = 'bitz_box', entity_id = user id
--
-- Bitz Box items are not a project: they never count toward plan limits and
-- never show in project pickers or Featured Project.

-- ---------- Pictures ----------
alter table public.image_assets
  drop constraint if exists image_assets_entity_type_check;
alter table public.image_assets
  add constraint image_assets_entity_type_check
  check (entity_type = any (array['project', 'unit', 'recipe', 'paint', 'bitz_box']));

-- Galleries have two halves: Inspiration / Art and Progress / Snapshots.
-- Null keeps the old rule (a Paint Mode session or a 'stage:' photo is
-- progress, everything else inspiration), so existing photos don't move.
alter table public.image_assets
  add column if not exists gallery_kind text
  check (gallery_kind is null or gallery_kind in ('inspiration', 'progress'));

create index if not exists image_assets_bitz_box_idx
  on public.image_assets (entity_id, created_at desc)
  where entity_type = 'bitz_box';

-- ---------- Notes ----------
-- A note belongs to a unit, a project, or (both null) the Bitz Box.
alter table public.unit_notes
  alter column unit_id drop not null;
alter table public.unit_notes
  add column if not exists project_id uuid references public.projects (id) on delete cascade;
alter table public.unit_notes
  drop constraint if exists unit_notes_single_parent;
alter table public.unit_notes
  add constraint unit_notes_single_parent
  check (unit_id is null or project_id is null);

create index if not exists unit_notes_user_project_idx
  on public.unit_notes (user_id, project_id, created_at desc)
  where project_id is not null;
create index if not exists unit_notes_bitz_box_idx
  on public.unit_notes (user_id, created_at desc)
  where unit_id is null and project_id is null;

drop policy if exists "Users manage their own unit notes" on public.unit_notes;
create policy "Users manage their own unit notes"
on public.unit_notes
for all
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and (
    unit_id is null
    or exists (select 1 from public.units u where u.id = unit_id and u.user_id = auth.uid())
  )
  and (
    project_id is null
    or exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid())
  )
);

-- ---------- Paint lists ----------
alter table public.themes
  add column if not exists in_bitz_box boolean not null default false;

create index if not exists themes_bitz_box_idx
  on public.themes (user_id, created_at desc)
  where in_bitz_box;

-- ---------- Links and videos ----------
create table if not exists public.entity_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entity_type text not null check (entity_type in ('bitz_box', 'unit', 'project')),
  entity_id uuid not null,
  url text not null check (url ~* '^https?://'),
  provider text not null default 'web',
  kind text not null default 'link' check (kind in ('video', 'post', 'link')),
  title text,
  author_name text,
  thumbnail_url text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists entity_links_entity_idx
  on public.entity_links (user_id, entity_type, entity_id, created_at desc);

alter table public.entity_links enable row level security;

drop policy if exists "Users manage their own links" on public.entity_links;
create policy "Users manage their own links"
on public.entity_links
for all
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and (
    (entity_type = 'bitz_box' and entity_id = auth.uid())
    or (entity_type = 'unit' and exists (
      select 1 from public.units u where u.id = entity_id and u.user_id = auth.uid()
    ))
    or (entity_type = 'project' and exists (
      select 1 from public.projects p where p.id = entity_id and p.user_id = auth.uid()
    ))
  )
);

grant select, insert, update, delete on public.entity_links to authenticated;

-- Links follow their unit or project when it is deleted.
create or replace function public.delete_entity_links_for_parent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.entity_links
  where entity_type = tg_argv[0] and entity_id = old.id;
  return old;
end;
$$;

drop trigger if exists units_delete_entity_links on public.units;
create trigger units_delete_entity_links
  after delete on public.units
  for each row execute function public.delete_entity_links_for_parent('unit');

drop trigger if exists projects_delete_entity_links on public.projects;
create trigger projects_delete_entity_links
  after delete on public.projects
  for each row execute function public.delete_entity_links_for_parent('project');
