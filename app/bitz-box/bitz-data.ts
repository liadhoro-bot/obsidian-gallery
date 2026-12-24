import type { createClient } from '../../utils/supabase/server'
import { getSupabaseImageUrl } from '../../utils/images/supabase-image'
import {
  entityLinkColumns,
  toEntityLink,
  applyBitzOrder,
  cleanDisplayFields,
  type BitzItem,
  type BitzPaint,
  type BitzPaintList,
  type EntityLink,
  type EntityLinkRow,
  type MoveTargets,
} from './bitz-types'

type Supabase = Awaited<ReturnType<typeof createClient>>

// Before the Bitz Box migration runs these tables/columns are missing; the
// app then behaves as if the box were empty instead of failing the page.
function isMissingSchema(error: { code?: string; message?: string } | null | undefined) {
  return Boolean(
    error &&
      (error.code === '42P01' ||
        error.code === '42703' ||
        error.code === 'PGRST205' ||
        error.code === 'PGRST204' ||
        /entity_links|in_bitz_box|gallery_kind|project_id/.test(error.message ?? ''))
  )
}

type ThemePaintRow = {
  id: string
  sort_order: number | null
  paint_source: string | null
  paint_catalog_id: string | null
  custom_paint_id: string | null
  catalog_paint: { id: string; name: string | null; brand: string | null; line: string | null; hex_approx: string | null; swatch_image_url: string | null } | { id: string; name: string | null; brand: string | null; line: string | null; hex_approx: string | null; swatch_image_url: string | null }[] | null
  custom_paint: { id: string; name: string | null; manufacturer: string | null; series: string | null; color_hex: string | null } | { id: string; name: string | null; manufacturer: string | null; series: string | null; color_hex: string | null }[] | null
}

const one = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? value[0] ?? null : value ?? null)

export const bitzThemeSelect = `
  id,
  name,
  created_at,
  theme_paints (
    id,
    sort_order,
    paint_source,
    paint_catalog_id,
    custom_paint_id,
    catalog_paint:paint_catalog!theme_paints_paint_catalog_id_fkey ( id, name, brand, line, hex_approx, swatch_image_url ),
    custom_paint:paints!theme_paints_custom_paint_id_fkey ( id, name, manufacturer, series, color_hex )
  )
`

function toBitzPaint(row: ThemePaintRow): BitzPaint | null {
  const catalog = one(row.catalog_paint)
  if (catalog) {
    return {
      id: catalog.id,
      source: 'catalog',
      name: catalog.name,
      brand: catalog.brand,
      line: catalog.line,
      hex: catalog.hex_approx,
      swatch_image_url: catalog.swatch_image_url,
    }
  }
  const custom = one(row.custom_paint)
  if (custom) {
    return {
      id: custom.id,
      source: 'custom',
      name: custom.name,
      brand: custom.manufacturer,
      line: custom.series,
      hex: custom.color_hex,
      swatch_image_url: null,
    }
  }
  return null
}

export async function getBitzBoxItems(supabase: Supabase, userId: string): Promise<BitzItem[]> {
  const [imagesResult, notesResult, themesResult, linksResult] = await Promise.all([
    supabase
      .from('image_assets')
      .select('id, image_url, alt_text, display_fields, created_at')
      .eq('entity_type', 'bitz_box')
      .eq('entity_id', userId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('unit_notes')
      .select('id, body, created_at')
      .eq('user_id', userId)
      .is('unit_id', null)
      .is('project_id', null)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('themes')
      .select(bitzThemeSelect)
      .eq('user_id', userId)
      .eq('in_bitz_box', true)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('entity_links')
      .select(entityLinkColumns)
      .eq('user_id', userId)
      .eq('entity_type', 'bitz_box')
      .eq('entity_id', userId)
      .order('created_at', { ascending: false })
      .limit(300),
  ])

  for (const result of [imagesResult, notesResult, themesResult, linksResult]) {
    if (result.error && !isMissingSchema(result.error)) throw new Error(result.error.message)
  }

  const paintLists: BitzPaintList[] = ((themesResult.error ? [] : themesResult.data ?? []) as unknown as {
    id: string
    name: string | null
    created_at: string
    theme_paints: ThemePaintRow[] | null
  }[]).map((theme) => ({
    kind: 'paints',
    id: theme.id,
    createdAt: theme.created_at,
    // Older lists were auto-named 'Paint list · Dec 1'; the card already shows the date.
    name: !theme.name || /^Paint list · /.test(theme.name) ? 'Paint List' : theme.name,
    paints: (theme.theme_paints ?? [])
      .slice()
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map(toBitzPaint)
      .filter((paint): paint is BitzPaint => Boolean(paint))
      .map((paint) => ({ ...paint, owned: paint.source === 'custom' })),
  }))

  const catalogIds = [...new Set(paintLists.flatMap((list) => list.paints.filter((p) => p.source === 'catalog').map((p) => p.id)))]
  if (catalogIds.length) {
    const { data: owned } = await supabase
      .from('user_paint_ownership')
      .select('paint_catalog_id')
      .eq('user_id', userId)
      .eq('is_owned', true)
      .in('paint_catalog_id', catalogIds)
    const ownedIds = new Set((owned ?? []).map((row) => row.paint_catalog_id as string))
    for (const list of paintLists) {
      for (const paint of list.paints) if (paint.source === 'catalog') paint.owned = ownedIds.has(paint.id)
    }
  }

  const items: BitzItem[] = [
    ...((imagesResult.error ? [] : imagesResult.data ?? []) as { id: string; image_url: string | null; alt_text: string | null; display_fields: string[] | null; created_at: string }[])
      .filter((row) => row.image_url)
      .map((row) => ({
        kind: 'picture' as const,
        id: row.id,
        createdAt: row.created_at,
        imageUrl: getSupabaseImageUrl(row.image_url, { width: 480, height: 480, resize: 'cover', quality: 74 }) ?? row.image_url!,
        fullUrl: row.image_url!,
        caption: row.alt_text,
        displayFields: cleanDisplayFields(row.display_fields),
      })),
    ...((notesResult.error ? [] : notesResult.data ?? []) as { id: string; body: string; created_at: string }[]).map((row) => ({
      kind: 'note' as const,
      id: row.id,
      createdAt: row.created_at,
      body: row.body,
    })),
    ...paintLists,
    ...((linksResult.error ? [] : linksResult.data ?? []) as EntityLinkRow[]).map(toEntityLink),
  ]

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return applyBitzOrder(items, await getBitzOrder(supabase, userId))
}

// The order people dragged the cards into: a list of "kind:id" keys.
export async function getBitzOrder(supabase: Supabase, userId: string): Promise<string[]> {
  const { data, error } = await supabase.from('bitz_box_order').select('item_keys').eq('user_id', userId).maybeSingle()
  // Before the order migration runs the table is missing: newest first.
  if (error) return []
  return ((data?.item_keys as string[] | null) ?? []).filter((key) => typeof key === 'string')
}


// For the Projects page: the folder only shows up once something is in it.
export async function getBitzBoxSummary(supabase: Supabase, userId: string) {
  const head = { count: 'exact' as const, head: true }
  const [images, notes, themes, links, recentImages, recentLinks] = await Promise.all([
    supabase.from('image_assets').select('id', head).eq('entity_type', 'bitz_box').eq('entity_id', userId).eq('user_id', userId),
    supabase.from('unit_notes').select('id', head).eq('user_id', userId).is('unit_id', null).is('project_id', null),
    supabase.from('themes').select('id', head).eq('user_id', userId).eq('in_bitz_box', true),
    supabase.from('entity_links').select('id', head).eq('user_id', userId).eq('entity_type', 'bitz_box').eq('entity_id', userId),
    supabase
      .from('image_assets')
      .select('image_url, created_at')
      .eq('entity_type', 'bitz_box')
      .eq('entity_id', userId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(3),
    supabase
      .from('entity_links')
      .select('thumbnail_url, created_at')
      .eq('user_id', userId)
      .eq('entity_type', 'bitz_box')
      .eq('entity_id', userId)
      .not('thumbnail_url', 'is', null)
      .order('created_at', { ascending: false })
      .limit(3),
  ])

  const count = [images, notes, themes, links].reduce((sum, result) => sum + (result.error ? 0 : result.count ?? 0), 0)
  if (!count) return null

  const thumbnails = [
    ...((recentImages.data ?? []) as { image_url: string | null; created_at: string }[]).map((row) => ({
      url: getSupabaseImageUrl(row.image_url, { width: 120, height: 120, resize: 'cover', quality: 70 }) ?? row.image_url,
      at: row.created_at,
    })),
    ...((recentLinks.data ?? []) as { thumbnail_url: string | null; created_at: string }[]).map((row) => ({ url: row.thumbnail_url, at: row.created_at })),
  ]
    .filter((thumb): thumb is { url: string; at: string } => Boolean(thumb.url))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 3)
    .map((thumb) => thumb.url)

  return { count, thumbnails }
}

export async function getEntityLinks(
  supabase: Supabase,
  userId: string,
  entityType: 'unit' | 'project',
  entityId: string
): Promise<EntityLink[]> {
  const { data, error } = await supabase
    .from('entity_links')
    .select(entityLinkColumns)
    .eq('user_id', userId)
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) {
    if (isMissingSchema(error)) return []
    throw new Error(error.message)
  }
  return ((data ?? []) as EntityLinkRow[]).map(toEntityLink)
}

export async function getProjectNotes(supabase: Supabase, userId: string, projectId: string) {
  const { data, error } = await supabase
    .from('unit_notes')
    .select('id, body, created_at, updated_at')
    .eq('user_id', userId)
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) {
    if (isMissingSchema(error)) return []
    throw new Error(error.message)
  }
  return (data ?? []) as { id: string; body: string; created_at: string; updated_at: string }[]
}

export async function getMoveTargets(supabase: Supabase, userId: string): Promise<MoveTargets> {
  const [unitsResult, projectsResult, imagesResult] = await Promise.all([
    supabase
      .from('units')
      .select('id, name, project_id, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(500),
    supabase
      .from('projects')
      .select('id, name, hero_image_url, updated_at')
      .eq('user_id', userId)
      .neq('group_status', 'archived')
      .order('updated_at', { ascending: false })
      .limit(300),
    supabase
      .from('image_assets')
      .select('entity_type, entity_id, image_url')
      .eq('user_id', userId)
      .in('entity_type', ['unit', 'project'])
      .eq('is_featured', true)
      .limit(800),
  ])
  if (unitsResult.error) throw new Error(unitsResult.error.message)
  if (projectsResult.error) throw new Error(projectsResult.error.message)

  const projectNames = new Map((projectsResult.data ?? []).map((project) => [project.id as string, (project.name as string) || 'Project']))
  const featured = (imagesResult.data ?? []) as { entity_type: string; entity_id: string; image_url: string | null }[]
  const unitImages = new Map(featured.filter((row) => row.entity_type === 'unit').map((row) => [row.entity_id, row.image_url]))
  const projectImages = new Map(featured.filter((row) => row.entity_type === 'project').map((row) => [row.entity_id, row.image_url]))
  const thumb = (url: string | null | undefined) =>
    url ? getSupabaseImageUrl(url, { width: 96, height: 96, resize: 'cover', quality: 66 }) ?? url : null

  return {
    units: (unitsResult.data ?? []).map((unit) => ({
      id: unit.id as string,
      name: (unit.name as string) || 'Unit',
      imageUrl: thumb(unitImages.get(unit.id as string)),
      projectName: unit.project_id ? projectNames.get(unit.project_id as string) ?? null : null,
    })),
    projects: (projectsResult.data ?? []).map((project) => ({
      id: project.id as string,
      name: (project.name as string) || 'Project',
      imageUrl: thumb(projectImages.get(project.id as string) ?? (project.hero_image_url as string | null)),
    })),
  }
}
