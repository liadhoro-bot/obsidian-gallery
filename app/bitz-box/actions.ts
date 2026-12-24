'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getSessionUser } from '../../utils/supabase/server'
import { captureServerEvent } from '../../utils/analytics/server'
import { getSafeImageExtension, validateGalleryImageFile } from '../../utils/images/gallery-upload'
import { withoutImagesUsedByGuides } from '../../utils/images/guide-image-references'
import { detectLinkKind, detectProvider, getLinkPreview, isInstagramVideo, normalizeLinkUrl, resolveVideoUrl, type LinkPreview } from './link-preview'
import { getMoveTargets } from './bitz-data'
import { cleanDisplayFields, isProgressImage, type BitzKind, type BitzPaint, type BitzTarget, type MoveTargets } from './bitz-types'
import { ensureInlineGuideDeck } from '../guides/actions'
import { deckCardPaintRows, deckCardStepFields, type CreateDeckCardInput } from '../guides/deck-card-rows'
import { parseVideoLink } from '../../lib/video-links'

type Supabase = Awaited<ReturnType<typeof createClient>>
type ActionResult<T = { id: string }> = ({ ok: true } & T) | { ok: false; error: string }

const BUCKET = 'obsidian-images'
const MAX_NOTE_LENGTH = 4000
const unitThemeMarker = (unitId: string) => `[unit:${unitId}]`

async function requireUser() {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) throw new Error('Please sign in again.')
  return { supabase, user }
}

function failure(error: unknown): { ok: false; error: string } {
  return { ok: false, error: error instanceof Error ? error.message : 'Something went wrong.' }
}

function cleanText(value: unknown, max: number) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().slice(0, max)
  return trimmed || null
}

function pathFor(target: { type: 'unit' | 'project' | 'bitz_box'; id: string }) {
  if (target.type === 'unit') return `/units/${target.id}`
  if (target.type === 'project') return `/projects/${target.id}`
  return '/bitz-box'
}

function revalidateAll(...targets: ({ type: 'unit' | 'project' | 'bitz_box'; id: string } | null)[]) {
  revalidatePath('/bitz-box')
  revalidatePath('/projects')
  for (const target of targets) if (target) revalidatePath(pathFor(target))
}

async function requireTarget(supabase: Supabase, userId: string, target: BitzTarget) {
  if (target.type !== 'unit' && target.type !== 'project') throw new Error('Pick a unit or a project.')
  const { data, error } = await supabase
    .from(target.type === 'unit' ? 'units' : 'projects')
    .select('id, name')
    .eq('id', target.id)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error(target.type === 'unit' ? 'Unit not found.' : 'Project not found.')
  return data as { id: string; name: string | null }
}

// ---------- Quick Save ----------

export async function previewBitzLink(rawUrl: string): Promise<LinkPreview | null> {
  await requireUser()
  return getLinkPreview(rawUrl)
}

// Facebook/Instagram picture links are signed and stop working after a few
// days, so the picture is copied into our storage as the link's cover.
const EXPIRING_IMAGE_HOSTS = /(^|\.)(fbcdn\.net|cdninstagram\.com)$/i

async function persistExpiringThumbnail(supabase: Supabase, userId: string, thumbnailUrl: string | null) {
  if (!thumbnailUrl) return null
  let host: string
  try {
    host = new URL(thumbnailUrl).hostname
  } catch {
    return null
  }
  if (!EXPIRING_IMAGE_HOSTS.test(host)) return thumbnailUrl
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const response = await fetch(thumbnailUrl, { signal: controller.signal, cache: 'no-store' }).finally(() => clearTimeout(timer))
    const type = response.headers.get('content-type') ?? ''
    if (!response.ok || !type.startsWith('image/')) return null
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength > 6 * 1024 * 1024) return null
    const extension = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : type.includes('avif') ? 'avif' : 'jpg'
    const path = `bitz-box/${userId}/link-covers/${crypto.randomUUID()}.${extension}`
    const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: type, upsert: false })
    if (error) return null
    return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
  } catch {
    return null
  }
}

// Fills in a picture/title for links saved before the Facebook embed reader
// existed (or when the site was down). Only touches links with no picture.
export async function refreshLinkPreview(id: string): Promise<ActionResult<{ updated: boolean }>> {
  try {
    const { supabase, user } = await requireUser()
    const { data: link } = await supabase
      .from('entity_links')
      .select('id, url, title, author_name, thumbnail_url, entity_type, entity_id')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!link || link.thumbnail_url) return { ok: true, updated: false }
    const preview = await getLinkPreview(link.url as string)
    const thumbnail = await persistExpiringThumbnail(supabase, user.id, preview?.thumbnailUrl ?? null)
    if (!preview || (!thumbnail && !preview.title)) return { ok: true, updated: false }
    const provider = detectProvider(link.url as string)
    const genericTitle = !link.title || String(link.title).toLowerCase() === provider
    const { error } = await supabase
      .from('entity_links')
      .update({
        thumbnail_url: thumbnail,
        kind: detectLinkKind(link.url as string),
        title: genericTitle ? cleanText(preview.title, 300) ?? link.title : link.title,
        author_name: link.author_name && !['Facebook', 'Instagram'].includes(String(link.author_name)) ? link.author_name : cleanText(preview.authorName, 200),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', user.id)
      .is('thumbnail_url', null)
    if (error) return { ok: false, error: error.message }
    revalidateAll({ type: link.entity_type as 'unit' | 'project' | 'bitz_box', id: link.entity_id as string })
    return { ok: true, updated: true }
  } catch (error) {
    return failure(error)
  }
}

async function insertLink(
  supabase: Supabase,
  userId: string,
  owner: { type: 'bitz_box' | 'unit' | 'project'; id: string },
  input: { url: string; title?: string | null; authorName?: string | null; thumbnailUrl?: string | null; note?: string | null }
) {
  const url = normalizeLinkUrl(input.url)
  if (!url) throw new Error('That doesn’t look like a link.')
  const thumbnail = await persistExpiringThumbnail(supabase, userId, cleanText(input.thumbnailUrl, 2000))
  const { data, error } = await supabase
    .from('entity_links')
    .insert({
      user_id: userId,
      entity_type: owner.type,
      entity_id: owner.id,
      url,
      provider: detectProvider(url),
      kind: detectLinkKind(url),
      title: cleanText(input.title, 300),
      author_name: cleanText(input.authorName, 200),
      thumbnail_url: thumbnail?.startsWith('https://') ? thumbnail : null,
      note: cleanText(input.note, MAX_NOTE_LENGTH),
    })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  return { id: data.id as string, url }
}

export async function saveBitzLink(input: {
  url: string
  title?: string | null
  authorName?: string | null
  thumbnailUrl?: string | null
  note?: string | null
}): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser()
    const { id, url } = await insertLink(supabase, user.id, { type: 'bitz_box', id: user.id }, input)
    await captureServerEvent({
      distinctId: user.id,
      event: 'quick_save_created',
      properties: { kind: 'link', provider: detectProvider(url), link_kind: detectLinkKind(url) },
    })
    revalidateAll()
    return { ok: true, id }
  } catch (error) {
    return failure(error)
  }
}

// Some sites (Facebook, Instagram) hide their preview picture behind a login,
// so the painter can give a link their own cover (a screenshot, a photo).
async function uploadLinkCover(supabase: Supabase, userId: string, file: unknown) {
  if (!(file instanceof File) || file.size === 0) return null
  const invalid = validateGalleryImageFile(file)
  if (invalid) throw new Error(invalid)
  const path = `bitz-box/${userId}/link-covers/${crypto.randomUUID()}.${getSafeImageExtension(file.name)}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw new Error(error.message)
  return { path, url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl }
}

function linkCoverPath(userId: string, thumbnailUrl: string | null | undefined) {
  if (!thumbnailUrl) return null
  const marker = `/${BUCKET}/bitz-box/${userId}/link-covers/`
  const index = thumbnailUrl.indexOf(marker)
  return index === -1 ? null : thumbnailUrl.slice(index + BUCKET.length + 2)
}

export async function saveBitzLinkWithCover(formData: FormData): Promise<ActionResult> {
  let uploaded: { path: string; url: string } | null = null
  try {
    const { supabase, user } = await requireUser()
    uploaded = await uploadLinkCover(supabase, user.id, formData.get('cover'))
    try {
      const { id, url } = await insertLink(supabase, user.id, { type: 'bitz_box', id: user.id }, {
        url: String(formData.get('url') ?? ''),
        title: formData.get('title') as string | null,
        authorName: formData.get('authorName') as string | null,
        thumbnailUrl: uploaded?.url ?? (formData.get('thumbnailUrl') as string | null),
      })
      await captureServerEvent({
        distinctId: user.id,
        event: 'quick_save_created',
        properties: { kind: 'link', provider: detectProvider(url), link_kind: detectLinkKind(url), own_cover: Boolean(uploaded) },
      })
      revalidateAll()
      return { ok: true, id }
    } catch (error) {
      if (uploaded) await supabase.storage.from(BUCKET).remove([uploaded.path])
      throw error
    }
  } catch (error) {
    return failure(error)
  }
}

// Give an existing link (Bitz Box, unit or project References) a cover picture.
export async function setLinkCover(formData: FormData): Promise<ActionResult<{ thumbnailUrl: string }>> {
  try {
    const { supabase, user } = await requireUser()
    const id = String(formData.get('id') ?? '')
    const { data: link, error: readError } = await supabase
      .from('entity_links')
      .select('id, entity_type, entity_id, thumbnail_url')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (readError) return { ok: false, error: readError.message }
    if (!link) return { ok: false, error: 'Link not found.' }
    const uploaded = await uploadLinkCover(supabase, user.id, formData.get('cover'))
    if (!uploaded) return { ok: false, error: 'No picture to use.' }
    const { error } = await supabase.from('entity_links').update({ thumbnail_url: uploaded.url, updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', user.id)
    if (error) {
      await supabase.storage.from(BUCKET).remove([uploaded.path])
      return { ok: false, error: error.message }
    }
    const oldCover = linkCoverPath(user.id, link.thumbnail_url as string | null)
    if (oldCover) await supabase.storage.from(BUCKET).remove([oldCover])
    revalidateAll({ type: link.entity_type as 'unit' | 'project' | 'bitz_box', id: link.entity_id as string })
    return { ok: true, thumbnailUrl: uploaded.url }
  } catch (error) {
    return failure(error)
  }
}

export async function saveBitzImage(formData: FormData): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser()
    const file = formData.get('image')
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'No picture to save.' }
    const invalid = validateGalleryImageFile(file)
    if (invalid) return { ok: false, error: invalid }

    const path = `bitz-box/${user.id}/${crypto.randomUUID()}.${getSafeImageExtension(file.name)}`
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false })
    if (uploadError) return { ok: false, error: uploadError.message }

    const { data: publicUrl } = supabase.storage.from(BUCKET).getPublicUrl(path)
    const { data, error } = await supabase
      .from('image_assets')
      .insert({
        entity_type: 'bitz_box',
        entity_id: user.id,
        user_id: user.id,
        image_url: publicUrl.publicUrl,
        storage_bucket: BUCKET,
        storage_path: path,
        is_primary: false,
        is_featured: false,
        sort_order: 0,
        gallery_kind: 'inspiration',
        alt_text: cleanText(formData.get('note'), 300),
      })
      .select('id')
      .single()

    if (error) {
      await supabase.storage.from(BUCKET).remove([path])
      return { ok: false, error: error.message }
    }
    await captureServerEvent({
      distinctId: user.id,
      event: 'quick_save_created',
      properties: { kind: 'image', source: String(formData.get('source') || 'unknown') },
    })
    revalidateAll()
    return { ok: true, id: data.id as string }
  } catch (error) {
    return failure(error)
  }
}

export async function saveBitzNote(text: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser()
    const body = cleanText(text, MAX_NOTE_LENGTH)
    if (!body) return { ok: false, error: 'Write something first.' }
    const { data, error } = await supabase
      .from('unit_notes')
      .insert({ user_id: user.id, unit_id: null, project_id: null, body })
      .select('id')
      .single()
    if (error) return { ok: false, error: error.message }
    await captureServerEvent({ distinctId: user.id, event: 'quick_save_created', properties: { kind: 'note' } })
    revalidateAll()
    return { ok: true, id: data.id as string }
  } catch (error) {
    return failure(error)
  }
}

// Something shared to the app from another app's share sheet (Android).
// Apps put the link in url, text or even title ("Watch this: https://…"),
// so the first link found wins; shared text with no link becomes a note.
export async function saveSharedToBitz(shared: {
  url?: string | null
  text?: string | null
  title?: string | null
}): Promise<ActionResult<{ id: string; kind: 'link' | 'note'; duplicate: boolean }>> {
  try {
    const { supabase, user } = await requireUser()
    const fields = [shared.url, shared.text, shared.title].map((value) => (typeof value === 'string' ? value.slice(0, 4000) : ''))
    const url = fields.map((value) => normalizeLinkUrl(value)).find(Boolean) ?? null

    if (!url) {
      const [, text, title] = fields.map((value) => value.trim())
      const body = cleanText(title && text && title !== text ? `${title}\n${text}` : text || title, MAX_NOTE_LENGTH)
      if (!body) return { ok: false, error: 'Nothing came through to save.' }
      const saved = await saveBitzNote(body)
      return saved.ok ? { ok: true, id: saved.id, kind: 'note', duplicate: false } : saved
    }

    // A second tap (or a reload of the share page) must not save it twice.
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const { data: recent } = await supabase
      .from('entity_links')
      .select('id')
      .eq('user_id', user.id)
      .eq('entity_type', 'bitz_box')
      .eq('url', url)
      .gte('created_at', since)
      .limit(1)
      .maybeSingle()
    if (recent) return { ok: true, id: recent.id as string, kind: 'link', duplicate: true }

    const preview = await getLinkPreview(url)
    const sharedTitle = cleanText(fields[2], 300)
    const { id } = await insertLink(supabase, user.id, { type: 'bitz_box', id: user.id }, {
      url,
      title: preview?.title ?? (sharedTitle && !normalizeLinkUrl(sharedTitle) ? sharedTitle : null),
      authorName: preview?.authorName,
      thumbnailUrl: preview?.thumbnailUrl,
    })
    await captureServerEvent({
      distinctId: user.id,
      event: 'quick_save_created',
      properties: { kind: 'link', provider: detectProvider(url), link_kind: detectLinkKind(url), source: 'share_target' },
    })
    revalidateAll()
    return { ok: true, id, kind: 'link', duplicate: false }
  } catch (error) {
    return failure(error)
  }
}

export async function saveBitzPaints(paints: BitzPaint[], name?: string | null): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser()
    const seen = new Set<string>()
    const clean = paints
      .filter((paint) => paint && typeof paint.id === 'string' && (paint.source === 'catalog' || paint.source === 'custom'))
      .filter((paint) => {
        const key = `${paint.source}:${paint.id}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 60)
    if (!clean.length) return { ok: false, error: 'Pick at least one paint.' }

    const { data: theme, error: themeError } = await supabase
      .from('themes')
      .insert({
        user_id: user.id,
        name: cleanText(name, 120) ?? 'Paint List',
        description: 'Saved with Quick Save.',
        is_public: false,
        in_bitz_box: true,
      })
      .select('id')
      .single()
    if (themeError || !theme) return { ok: false, error: themeError?.message ?? 'Could not save.' }

    const { error } = await supabase.from('theme_paints').insert(
      clean.map((paint, index) => ({
        theme_id: theme.id,
        paint_source: paint.source,
        paint_catalog_id: paint.source === 'catalog' ? paint.id : null,
        custom_paint_id: paint.source === 'custom' ? paint.id : null,
        sort_order: index,
      }))
    )
    if (error) {
      await supabase.from('themes').delete().eq('id', theme.id).eq('user_id', user.id)
      return { ok: false, error: error.message }
    }
    await captureServerEvent({
      distinctId: user.id,
      event: 'quick_save_created',
      properties: { kind: 'paints', paint_count: clean.length },
    })
    revalidateAll()
    return { ok: true, id: theme.id as string }
  } catch (error) {
    return failure(error)
  }
}

// ---------- Edit a saved bit ----------

export async function updateBitzNote(id: string, text: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser()
    const body = cleanText(text, MAX_NOTE_LENGTH)
    if (!body) return { ok: false, error: 'Write something first.' }
    const { data, error } = await supabase
      .from('unit_notes')
      .update({ body, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle()
    if (error) return { ok: false, error: error.message }
    if (!data) return { ok: false, error: 'Note not found.' }
    revalidateAll()
    return { ok: true, id }
  } catch (error) {
    return failure(error)
  }
}

// Renames a saved link/video and picks which details its card shows.
export async function updateBitzLink(
  id: string,
  input: { title: string; authorName: string; displayFields: string[] }
): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser()
    const { data, error } = await supabase
      .from('entity_links')
      .update({
        title: cleanText(input.title, 300),
        author_name: cleanText(input.authorName, 200),
        display_fields: cleanDisplayFields(input.displayFields) ?? [],
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id, entity_type, entity_id')
      .maybeSingle()
    if (error) return { ok: false, error: error.message }
    if (!data) return { ok: false, error: 'Link not found.' }
    revalidateAll({ type: data.entity_type as 'unit' | 'project' | 'bitz_box', id: data.entity_id as string })
    return { ok: true, id }
  } catch (error) {
    return failure(error)
  }
}

export async function updateBitzPicture(id: string, input: { caption: string; displayFields: string[] }): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser()
    const { data, error } = await supabase
      .from('image_assets')
      .update({ alt_text: cleanText(input.caption, 300), display_fields: cleanDisplayFields(input.displayFields) ?? [] })
      .eq('id', id)
      .eq('user_id', user.id)
      .eq('entity_type', 'bitz_box')
      .select('id')
      .maybeSingle()
    if (error) return { ok: false, error: error.message }
    if (!data) return { ok: false, error: 'Picture not found.' }
    revalidateAll()
    return { ok: true, id }
  } catch (error) {
    return failure(error)
  }
}

export async function updateBitzPaints(id: string, paints: BitzPaint[], name: string): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser()
    const seen = new Set<string>()
    const clean = paints
      .filter((paint) => paint && typeof paint.id === 'string' && (paint.source === 'catalog' || paint.source === 'custom'))
      .filter((paint) => {
        const key = `${paint.source}:${paint.id}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 60)
    if (!clean.length) return { ok: false, error: 'Keep at least one paint.' }
    const listName = cleanText(name, 120)
    if (!listName) return { ok: false, error: 'Give the list a name.' }

    const { data: theme, error: themeError } = await supabase
      .from('themes')
      .update({ name: listName })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle()
    if (themeError) return { ok: false, error: themeError.message }
    if (!theme) return { ok: false, error: 'Paint list not found.' }

    const { error: clearError } = await supabase.from('theme_paints').delete().eq('theme_id', id)
    if (clearError) return { ok: false, error: clearError.message }
    const { error } = await supabase.from('theme_paints').insert(
      clean.map((paint, index) => ({
        theme_id: id,
        paint_source: paint.source,
        paint_catalog_id: paint.source === 'catalog' ? paint.id : null,
        custom_paint_id: paint.source === 'custom' ? paint.id : null,
        sort_order: index,
      }))
    )
    if (error) return { ok: false, error: error.message }
    revalidateAll()
    return { ok: true, id }
  } catch (error) {
    return failure(error)
  }
}

// ---------- File it / Move to ----------

export async function loadMoveTargets(): Promise<ActionResult<{ targets: MoveTargets }>> {
  try {
    const { supabase, user } = await requireUser()
    return { ok: true, targets: await getMoveTargets(supabase, user.id) }
  } catch (error) {
    return failure(error)
  }
}

async function movePicture(supabase: Supabase, userId: string, id: string, target: BitzTarget) {
  const { data: image, error } = await supabase
    .from('image_assets')
    .select('id, entity_type, entity_id, gallery_kind, unit_session_id, alt_text, is_featured')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!image || !['bitz_box', 'unit', 'project'].includes(image.entity_type as string)) throw new Error('Picture not found.')

  const { data: last } = await supabase
    .from('image_assets')
    .select('sort_order')
    .eq('entity_type', target.type)
    .eq('entity_id', target.id)
    .order('sort_order', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle()

  const { error: updateError } = await supabase
    .from('image_assets')
    .update({
      entity_type: target.type,
      entity_id: target.id,
      // Keep its half of the gallery, but drop links to the old unit's sessions.
      gallery_kind: isProgressImage(image) ? 'progress' : 'inspiration',
      unit_session_id: null,
      alt_text: image.alt_text?.startsWith('stage:') ? null : image.alt_text,
      is_featured: false,
      is_primary: false,
      sort_order: ((last?.sort_order as number | null) ?? -1) + 1,
    })
    .eq('id', id)
    .eq('user_id', userId)
  if (updateError) throw new Error(updateError.message)
  return { type: image.entity_type as 'bitz_box' | 'unit' | 'project', id: image.entity_id as string }
}

async function moveNote(supabase: Supabase, userId: string, id: string, target: BitzTarget) {
  const { data: note, error } = await supabase
    .from('unit_notes')
    .select('id, unit_id, project_id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!note) throw new Error('Note not found.')
  const { error: updateError } = await supabase
    .from('unit_notes')
    .update({
      unit_id: target.type === 'unit' ? target.id : null,
      project_id: target.type === 'project' ? target.id : null,
      unit_session_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('user_id', userId)
  if (updateError) throw new Error(updateError.message)
  if (note.unit_id) return { type: 'unit' as const, id: note.unit_id as string }
  if (note.project_id) return { type: 'project' as const, id: note.project_id as string }
  return { type: 'bitz_box' as const, id: userId }
}

async function moveLink(supabase: Supabase, userId: string, id: string, target: BitzTarget) {
  const { data: link, error } = await supabase
    .from('entity_links')
    .select('id, entity_type, entity_id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!link) throw new Error('Link not found.')
  const { error: updateError } = await supabase
    .from('entity_links')
    .update({ entity_type: target.type, entity_id: target.id, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
  if (updateError) throw new Error(updateError.message)
  return { type: link.entity_type as 'bitz_box' | 'unit' | 'project', id: link.entity_id as string }
}

// A paint list joins the unit's or project's palette. With no palette there
// yet, the list itself becomes that palette.
async function movePaintList(supabase: Supabase, userId: string, id: string, target: BitzTarget, targetName: string | null) {
  const { data: theme, error } = await supabase
    .from('themes')
    .select('id, name, theme_paints ( paint_source, paint_catalog_id, custom_paint_id, sort_order )')
    .eq('id', id)
    .eq('user_id', userId)
    .eq('in_bitz_box', true)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!theme) throw new Error('Paint list not found.')

  let paletteId: string | null = null
  if (target.type === 'project') {
    const { data: project } = await supabase.from('projects').select('theme_id').eq('id', target.id).eq('user_id', userId).maybeSingle()
    paletteId = (project?.theme_id as string | null) ?? null
  } else {
    const { data: marked } = await supabase
      .from('themes')
      .select('id')
      .eq('user_id', userId)
      .ilike('description', `%${unitThemeMarker(target.id)}%`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    paletteId = (marked?.id as string | null) ?? null
  }

  if (!paletteId) {
    const { error: convertError } = await supabase
      .from('themes')
      .update({
        in_bitz_box: false,
        name: target.type === 'unit' ? targetName || theme.name : theme.name,
        description:
          target.type === 'unit'
            ? `Unit palette filed from the Bitz Box.\n\n${unitThemeMarker(target.id)}`
            : 'Project palette filed from the Bitz Box.',
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', userId)
    if (convertError) throw new Error(convertError.message)
    if (target.type === 'project') {
      const { error: projectError } = await supabase
        .from('projects')
        .update({ theme_id: id })
        .eq('id', target.id)
        .eq('user_id', userId)
      if (projectError) throw new Error(projectError.message)
    }
    return id
  }

  const { data: existing, error: existingError } = await supabase
    .from('theme_paints')
    .select('paint_catalog_id, custom_paint_id, sort_order')
    .eq('theme_id', paletteId)
  if (existingError) throw new Error(existingError.message)
  const have = new Set((existing ?? []).map((row) => `${row.paint_catalog_id ?? ''}:${row.custom_paint_id ?? ''}`))
  let nextOrder = Math.max(-1, ...(existing ?? []).map((row) => (row.sort_order as number | null) ?? 0)) + 1
  const additions = ((theme.theme_paints ?? []) as { paint_source: string; paint_catalog_id: string | null; custom_paint_id: string | null; sort_order: number | null }[])
    .slice()
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .filter((row) => !have.has(`${row.paint_catalog_id ?? ''}:${row.custom_paint_id ?? ''}`))
    .map((row) => ({
      theme_id: paletteId,
      paint_source: row.paint_source,
      paint_catalog_id: row.paint_catalog_id,
      custom_paint_id: row.custom_paint_id,
      sort_order: nextOrder++,
    }))
  if (additions.length) {
    const { error: insertError } = await supabase.from('theme_paints').insert(additions)
    if (insertError) throw new Error(insertError.message)
  }
  const { error: deleteError } = await supabase.from('themes').delete().eq('id', id).eq('user_id', userId).eq('in_bitz_box', true)
  if (deleteError) throw new Error(deleteError.message)
  return paletteId
}

export async function moveItem(kind: BitzKind, id: string, target: BitzTarget): Promise<ActionResult<{ targetName: string }>> {
  try {
    const { supabase, user } = await requireUser()
    const owner = await requireTarget(supabase, user.id, target)
    let from: { type: 'bitz_box' | 'unit' | 'project'; id: string } | null = { type: 'bitz_box', id: user.id }

    if (kind === 'picture') from = await movePicture(supabase, user.id, id, target)
    else if (kind === 'note') from = await moveNote(supabase, user.id, id, target)
    else if (kind === 'link') from = await moveLink(supabase, user.id, id, target)
    else if (kind === 'paints') {
      const paletteId = await movePaintList(supabase, user.id, id, target, owner.name)
      revalidatePath(`/themes/${paletteId}`)
    } else throw new Error('Unknown item.')

    await captureServerEvent({
      distinctId: user.id,
      event: from?.type === 'bitz_box' ? 'bitz_item_filed' : 'bitz_item_moved',
      properties: { kind, target_type: target.type, from_type: from?.type ?? null },
    })
    revalidateAll(from, target)
    return { ok: true, targetName: owner.name || (target.type === 'unit' ? 'the unit' : 'the project') }
  } catch (error) {
    return failure(error)
  }
}

const ORDER_KEY = /^(picture|note|paints|link):[0-9a-f-]{36}$/

// Saves the order the cards were dragged into (every card on screen, top first).
export async function saveBitzOrder(keys: string[]): Promise<ActionResult<object>> {
  try {
    const { supabase, user } = await requireUser()
    const itemKeys = [...new Set(keys.filter((key) => ORDER_KEY.test(key)))].slice(0, 1000)
    const { error } = await supabase
      .from('bitz_box_order')
      .upsert({ user_id: user.id, item_keys: itemKeys, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) return { ok: false, error: error.message }
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}

export async function deleteItem(kind: BitzKind, id: string): Promise<ActionResult<object>> {
  try {
    const { supabase, user } = await requireUser()
    if (kind === 'picture') {
      const { data: image } = await supabase
        .from('image_assets')
        .select('id, image_url, storage_bucket, storage_path, entity_type, entity_id')
        .eq('id', id)
        .eq('user_id', user.id)
        .maybeSingle()
      if (!image) return { ok: false, error: 'Picture not found.' }
      const { error } = await supabase.from('image_assets').delete().eq('id', id).eq('user_id', user.id)
      if (error) return { ok: false, error: error.message }
      const removable = await withoutImagesUsedByGuides(supabase, user.id, [image])
      for (const row of removable) {
        if (row.storage_bucket && row.storage_path) await supabase.storage.from(row.storage_bucket).remove([row.storage_path])
      }
      revalidateAll({ type: image.entity_type as 'unit' | 'project' | 'bitz_box', id: image.entity_id as string })
      return { ok: true }
    }
    if (kind === 'note') {
      const { data: note } = await supabase.from('unit_notes').select('unit_id, project_id').eq('id', id).eq('user_id', user.id).maybeSingle()
      const { error } = await supabase.from('unit_notes').delete().eq('id', id).eq('user_id', user.id)
      if (error) return { ok: false, error: error.message }
      revalidateAll(
        note?.unit_id ? { type: 'unit', id: note.unit_id as string } : note?.project_id ? { type: 'project', id: note.project_id as string } : null
      )
      return { ok: true }
    }
    if (kind === 'paints') {
      const { error } = await supabase.from('themes').delete().eq('id', id).eq('user_id', user.id).eq('in_bitz_box', true)
      if (error) return { ok: false, error: error.message }
      revalidateAll()
      return { ok: true }
    }
    const { data: link } = await supabase.from('entity_links').select('entity_type, entity_id, thumbnail_url').eq('id', id).eq('user_id', user.id).maybeSingle()
    const { error } = await supabase.from('entity_links').delete().eq('id', id).eq('user_id', user.id)
    if (error) return { ok: false, error: error.message }
    const cover = linkCoverPath(user.id, link?.thumbnail_url as string | null)
    if (cover) await supabase.storage.from(BUCKET).remove([cover])
    revalidateAll(link ? { type: link.entity_type as 'unit' | 'project' | 'bitz_box', id: link.entity_id as string } : null)
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}

// ---------- References and project notes ----------

export async function addEntityLink(
  target: BitzTarget,
  input: { url: string; title?: string | null; authorName?: string | null; thumbnailUrl?: string | null }
): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser()
    await requireTarget(supabase, user.id, target)
    const { id, url } = await insertLink(supabase, user.id, target, input)
    await captureServerEvent({
      distinctId: user.id,
      event: 'reference_link_added',
      properties: { target_type: target.type, provider: detectProvider(url) },
    })
    revalidatePath(pathFor(target))
    return { ok: true, id }
  } catch (error) {
    return failure(error)
  }
}

export async function addProjectNote(projectId: string, body: string) {
  const { supabase, user } = await requireUser()
  const text = cleanText(body, MAX_NOTE_LENGTH)
  if (!text) throw new Error('Write something first.')
  await requireTarget(supabase, user.id, { type: 'project', id: projectId })
  const { data, error } = await supabase
    .from('unit_notes')
    .insert({ user_id: user.id, project_id: projectId, unit_id: null, body: text })
    .select('id, body, created_at, updated_at')
    .single()
  if (error) throw new Error(error.message)
  await captureServerEvent({ distinctId: user.id, event: 'project_note_added', properties: { project_id: projectId } })
  revalidatePath(`/projects/${projectId}`)
  return data as { id: string; body: string; created_at: string; updated_at: string }
}

export async function updateProjectNote(projectId: string, noteId: string, body: string) {
  const { supabase, user } = await requireUser()
  const text = cleanText(body, MAX_NOTE_LENGTH)
  if (!text) throw new Error('A note cannot be empty. Delete it instead.')
  const { data, error } = await supabase
    .from('unit_notes')
    .update({ body: text, updated_at: new Date().toISOString() })
    .eq('id', noteId)
    .eq('project_id', projectId)
    .eq('user_id', user.id)
    .select('id, body, created_at, updated_at')
    .single()
  if (error) throw new Error(error.message)
  revalidatePath(`/projects/${projectId}`)
  return data as { id: string; body: string; created_at: string; updated_at: string }
}

// ---------- Add to a guide ----------

export type GuideOption = { id: string; title: string; imageUrl: string | null; folderId: string | null }
export type GuideFolderOption = { id: string; name: string }

export async function loadMyGuides(): Promise<ActionResult<{ guides: GuideOption[]; folders: GuideFolderOption[] }>> {
  try {
    const { supabase, user } = await requireUser()
    const [guidesResult, foldersResult, itemsResult] = await Promise.all([
      supabase
        .from('guides')
        .select('id, title, image_url')
        .eq('user_id', user.id)
        .eq('is_auto', false)
        .order('created_at', { ascending: false })
        .limit(200),
      supabase.from('guide_folders').select('id, name').eq('user_id', user.id).eq('scope', 'mine').order('position').order('created_at'),
      supabase.from('guide_folder_items').select('item_key, folder_id').eq('user_id', user.id).eq('scope', 'mine'),
    ])
    if (guidesResult.error) return { ok: false, error: guidesResult.error.message }
    // Folders are optional: without them every guide is listed loose.
    const folders = foldersResult.error ? [] : (foldersResult.data ?? []).map((row) => ({ id: row.id as string, name: row.name as string }))
    const folderOf = new Map<string, string>()
    if (!itemsResult.error) {
      for (const row of itemsResult.data ?? []) {
        const key = row.item_key as string
        if (key.startsWith('guide:')) folderOf.set(key.slice(6), row.folder_id as string)
      }
    }
    return {
      ok: true,
      folders,
      guides: (guidesResult.data ?? []).map((row) => ({
        id: row.id as string,
        title: (row.title as string | null) || 'Untitled guide',
        imageUrl: (row.image_url as string | null) ?? null,
        folderId: folderOf.get(row.id as string) ?? null,
      })),
    }
  } catch (error) {
    return failure(error)
  }
}

// A note becomes a Step card, a paint list a Paints card, a picture a Big
// Image card, and a video (YouTube, Instagram, TikTok, Facebook, Vimeo) a
// Video card that plays it. Other links and photo posts become a Big Image
// card of their picture with the link in its notes.
async function cardFromBit(
  supabase: Supabase,
  userId: string,
  kind: BitzKind,
  id: string
): Promise<{ card: CreateDeckCardInput; image: string | null }> {
  if (kind === 'note') {
    const { data } = await supabase.from('unit_notes').select('body').eq('id', id).eq('user_id', userId).maybeSingle()
    if (!data) throw new Error('Note not found.')
    const text = String(data.body).trim()
    const lines = text.split('\n')
    const first = lines[0]?.trim() ?? ''
    const rest = lines.slice(1).join('\n').trim()
    return {
      card:
        rest && first.length <= 80
          ? { template: 'step', title: first, body: rest, image: null }
          : { template: 'step', title: 'Note', body: text, image: null },
      image: null,
    }
  }

  if (kind === 'paints') {
    const { data } = await supabase
      .from('themes')
      .select('name, theme_paints(paint_source, paint_catalog_id, custom_paint_id, sort_order)')
      .eq('id', id)
      .eq('user_id', userId)
      .eq('in_bitz_box', true)
      .maybeSingle()
    if (!data) throw new Error('Paint list not found.')
    const rows = ((data.theme_paints ?? []) as {
      paint_source: string
      paint_catalog_id: string | null
      custom_paint_id: string | null
      sort_order: number | null
    }[])
      .slice()
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    const name = (data.name as string | null) ?? ''
    return {
      card: {
        template: 'paints',
        title: !name || /^Paint list · /.test(name) ? 'Paint List' : name,
        body: 'The paints for this guide, at a glance.',
        image: null,
        paints: rows.flatMap((row) =>
          row.paint_source === 'custom' && row.custom_paint_id
            ? [{ id: 'custom:' + row.custom_paint_id }]
            : row.paint_catalog_id
              ? [{ id: 'catalog:' + row.paint_catalog_id }]
              : []
        ),
      },
      image: null,
    }
  }

  if (kind === 'picture') {
    const { data } = await supabase.from('image_assets').select('image_url, alt_text').eq('id', id).eq('user_id', userId).maybeSingle()
    if (!data?.image_url) throw new Error('Picture not found.')
    const caption = (data.alt_text as string | null)?.trim() || null
    return {
      card: {
        template: 'image',
        title: caption && caption.length <= 80 ? caption : 'Image',
        body: caption ?? 'Add the visual checkpoint notes for this card.',
        image: data.image_url as string,
      },
      image: data.image_url as string,
    }
  }

  const { data } = await supabase
    .from('entity_links')
    .select('url, kind, title, author_name, thumbnail_url, note')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()
  if (!data) throw new Error('Link not found.')
  const title = ((data.title as string | null) || 'Saved link').slice(0, 120)
  const credit = data.author_name ? 'By ' + data.author_name + '. ' : ''
  const note = (data.note as string | null)?.trim() ?? ''
  const thumbnail = (data.thumbnail_url as string | null) ?? null
  const videoUrl = await playableVideoUrl(data.url as string, data.kind as string)
  if (videoUrl) {
    return {
      card: { template: 'video', title, body: (credit + note).trim() || 'Add a short caption for the video.', image: null, videoUrl },
      image: thumbnail,
    }
  }
  const body = [credit + (data.kind === 'video' ? 'Watch: ' : 'Open: ') + data.url, note].filter(Boolean).join('\n\n')
  return {
    card: thumbnail ? { template: 'image', title, body, image: thumbnail } : { template: 'step', title, body, image: null },
    image: thumbnail,
  }
}

// The address a Video card can play, or null when the link isn't a video or
// its platform won't say where the video is.
async function playableVideoUrl(savedUrl: string, kind: string) {
  if (!parseVideoLink(savedUrl)) return null
  const url = await resolveVideoUrl(savedUrl)
  const link = parseVideoLink(url)
  if (!link?.embedUrl) return null
  if (link.provider === 'instagram' && kind !== 'video' && !(await isInstagramVideo(url))) return null
  return link.url
}

const cardNames: Record<string, string> = { step: 'Step card', paints: 'Paints card', image: 'Big Image card', video: 'Video card' }

// Appends one card to the end of a guide's own card deck.
async function appendCardToGuide(supabase: Supabase, userId: string, guideId: string, card: CreateDeckCardInput) {
  const { deckId } = await ensureInlineGuideDeck(guideId)
  const { data: lastStep } = await supabase
    .from('recipe_steps')
    .select('step_number')
    .eq('recipe_id', deckId)
    .order('step_number', { ascending: false })
    .limit(1)
    .maybeSingle()
  const stepNumber = ((lastStep?.step_number as number | null) ?? 0) + 1
  const fields: Record<string, unknown> = { recipe_id: deckId, user_id: userId, step_number: stepNumber, ...deckCardStepFields(card, stepNumber - 1) }
  let result = await supabase.from('recipe_steps').insert(fields).select('id').single()
  // Like the guide editor's insert: card_template and youtube_url are optional
  // columns. Without them the card type lives in the instructions' meta line,
  // and a video's address goes in image_url.
  if (result.error && /card_template|youtube_url/.test(result.error.message)) {
    const { card_template: _template, youtube_url: youtubeUrl, ...rest } = fields
    void _template
    result = await supabase
      .from('recipe_steps')
      .insert({ ...rest, image_url: card.template === 'video' ? youtubeUrl ?? rest.image_url : rest.image_url })
      .select('id')
      .single()
  }
  if (result.error || !result.data) return { deckId, error: result.error?.message ?? 'Could not add the card.' }

  const paintRows = deckCardPaintRows(result.data.id as string, userId, card.paints)
  if (paintRows.length) {
    const { error } = await supabase.from('recipe_step_paints').insert(paintRows)
    if (error) return { deckId, error: error.message }
  }
  return { deckId, error: null }
}

// Adds a Bitz Box item to the end of one or more of the user's guides (or a
// new one) and takes it out of The Bitz Box. Files a guide card points at
// (pictures, stored link covers) stay in storage.
export async function addBitToGuide(
  kind: BitzKind,
  id: string,
  target: { guideIds: string[] } | { newTitle: string }
): Promise<ActionResult<{ guideId: string; guideTitle: string; guideCount: number; cardName: string }>> {
  try {
    const { supabase, user } = await requireUser()
    const { card, image } = await cardFromBit(supabase, user.id, kind, id)

    const added: { id: string; title: string }[] = []
    if ('guideIds' in target) {
      const ids = [...new Set(target.guideIds)].slice(0, 50)
      if (!ids.length) return { ok: false, error: 'Pick a guide.' }
      const { data: guides } = await supabase.from('guides').select('id, title').in('id', ids).eq('user_id', user.id)
      const byId = new Map((guides ?? []).map((guide) => [guide.id as string, (guide.title as string | null) || 'your guide']))
      if (!byId.size) return { ok: false, error: 'Guide not found.' }
      let lastError: string | null = null
      for (const guideId of ids) {
        const title = byId.get(guideId)
        if (!title) continue
        const { error } = await appendCardToGuide(supabase, user.id, guideId, card)
        if (error) lastError = error
        else added.push({ id: guideId, title })
      }
      if (!added.length) return { ok: false, error: lastError ?? 'Could not add the card.' }
    } else {
      const guideTitle = cleanText(target.newTitle, 120) ?? card.title
      const { data: guide, error } = await supabase
        .from('guides')
        .insert({ user_id: user.id, title: guideTitle, description: null, image_url: image, is_auto: false, visibility: 'draft' })
        .select('id')
        .single()
      if (error || !guide) return { ok: false, error: error?.message ?? 'Could not create the guide.' }
      const guideId = guide.id as string
      const { deckId, error: cardError } = await appendCardToGuide(supabase, user.id, guideId, card)
      if (cardError) {
        // Undo the guide we just started (its card deck too).
        await supabase.from('recipe_steps').delete().eq('recipe_id', deckId).eq('user_id', user.id)
        await supabase.from('guide_decks').delete().eq('guide_id', guideId).eq('user_id', user.id)
        await supabase.from('recipes').delete().eq('id', deckId).eq('user_id', user.id)
        await supabase.from('guides').delete().eq('id', guideId).eq('user_id', user.id)
        return { ok: false, error: cardError }
      }
      added.push({ id: guideId, title: guideTitle })
      await captureServerEvent({ distinctId: user.id, event: 'guide_created', properties: { guide_id: guideId, source: 'bitz_box' } })
    }

    // Out of The Bitz Box: rows only, so the guides keep its picture.
    const table = kind === 'note' ? 'unit_notes' : kind === 'paints' ? 'themes' : kind === 'picture' ? 'image_assets' : 'entity_links'
    await supabase.from(table).delete().eq('id', id).eq('user_id', user.id)

    await captureServerEvent({
      distinctId: user.id,
      event: 'bitz_added_to_guide',
      properties: { kind, template: card.template, guides: added.length, new_guide: !('guideIds' in target) },
    })
    revalidateAll()
    for (const guide of added) revalidatePath('/guides/' + guide.id)
    revalidatePath('/guides')
    return { ok: true, guideId: added[0].id, guideTitle: added[0].title, guideCount: added.length, cardName: cardNames[card.template] ?? 'card' }
  } catch (error) {
    return failure(error)
  }
}
