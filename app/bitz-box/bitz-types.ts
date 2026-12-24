import type { LinkProvider } from './link-preview'

// What Quick Save hands the server for a paint list.
export type BitzPaint = {
  id: string
  source: 'catalog' | 'custom'
  name: string | null
  brand: string | null
  line: string | null
  hex: string | null
  swatch_image_url: string | null
}

export type BitzKind = 'picture' | 'note' | 'paints' | 'link'
export type LinkKind = 'video' | 'post' | 'link'

// A place an item can be filed to (or already lives in).
export type BitzTargetType = 'unit' | 'project'
export type BitzTarget = { type: BitzTargetType; id: string }

// Details a card can show under its name; null means the default set.
export type DisplayField = 'creator' | 'source' | 'date'
export const displayFieldValues: DisplayField[] = ['creator', 'source', 'date']
export const defaultLinkFields: DisplayField[] = ['source', 'date']
export const defaultPictureFields: DisplayField[] = ['date']

export function cleanDisplayFields(value: unknown): DisplayField[] | null {
  if (!Array.isArray(value)) return null
  return displayFieldValues.filter((field) => value.includes(field))
}

export type BitzPicture = {
  kind: 'picture'
  id: string
  createdAt: string
  imageUrl: string
  // The full-size picture, for the in-app viewer.
  fullUrl: string
  caption: string | null
  displayFields: DisplayField[] | null
}

export type BitzNote = {
  kind: 'note'
  id: string
  createdAt: string
  body: string
}

export type BitzPaintList = {
  kind: 'paints'
  id: string
  createdAt: string
  name: string
  paints: (BitzPaint & { owned: boolean })[]
}

export type EntityLink = {
  kind: 'link'
  id: string
  createdAt: string
  url: string
  provider: LinkProvider
  linkKind: LinkKind
  title: string | null
  authorName: string | null
  thumbnailUrl: string | null
  note: string | null
  displayFields: DisplayField[] | null
}

export type BitzItem = BitzPicture | BitzNote | BitzPaintList | EntityLink

export type MoveTargets = {
  units: { id: string; name: string; imageUrl: string | null; projectName: string | null }[]
  projects: { id: string; name: string; imageUrl: string | null }[]
}

export const entityLinkColumns =
  'id, url, provider, kind, title, author_name, thumbnail_url, note, display_fields, created_at'

export type EntityLinkRow = {
  id: string
  url: string
  provider: string
  kind: string
  title: string | null
  author_name: string | null
  thumbnail_url: string | null
  note: string | null
  display_fields?: string[] | null
  created_at: string
}

export function toEntityLink(row: EntityLinkRow): EntityLink {
  return {
    kind: 'link',
    id: row.id,
    createdAt: row.created_at,
    url: row.url,
    provider: (row.provider || 'web') as LinkProvider,
    linkKind: (row.kind === 'video' || row.kind === 'post' ? row.kind : 'link') as LinkKind,
    title: row.title,
    authorName: row.author_name,
    thumbnailUrl: row.thumbnail_url,
    note: row.note,
    displayFields: cleanDisplayFields(row.display_fields),
  }
}

// Progress / Snapshots vs Inspiration / Art. gallery_kind wins; without it a
// Paint Mode snapshot or an old per-stage photo counts as progress.
export function isProgressImage(image: {
  gallery_kind?: string | null
  unit_session_id?: string | null
  alt_text?: string | null
}) {
  if (image.gallery_kind === 'progress') return true
  if (image.gallery_kind === 'inspiration') return false
  return Boolean(image.unit_session_id) || Boolean(image.alt_text?.startsWith('stage:'))
}

export const bitzKey = (item: { kind: string; id: string }) => item.kind + ':' + item.id

// Bits saved since the last drag come first (newest first), then the dragged order.
export function applyBitzOrder(items: BitzItem[], order: string[]) {
  if (!order.length) return items
  const position = new Map(order.map((key, index) => [key, index]))
  const fresh = items.filter((item) => !position.has(bitzKey(item)))
  const placed = items
    .filter((item) => position.has(bitzKey(item)))
    .sort((a, b) => position.get(bitzKey(a))! - position.get(bitzKey(b))!)
  return [...fresh, ...placed]
}
