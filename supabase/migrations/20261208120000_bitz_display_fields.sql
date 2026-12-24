-- The Bitz Box: people choose which details a saved link or picture shows on
-- its card. Values: 'creator', 'source', 'date'. Null keeps the default
-- (links: source + date; pictures: date).

alter table public.entity_links add column if not exists display_fields text[];
alter table public.image_assets add column if not exists display_fields text[];
