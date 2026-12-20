import { youTubeWatchUrl, type NewsArticle } from '../news/news-data'

// Keeps what an editor typed on their device until it is saved, so a stray
// tap, a back swipe or a closed tab can't lose it.

export type EditorFields = {
  category: string
  headline: string
  slug: string
  summary: string
  whyPaintersCare: string
  manufacturer: string
  sourceName: string
  sourceUrl: string
  sourcePublishedAt: string
  videoUrl: string
  imageRights: string
  imageAlt: string
  imageCredit: string
  publishAtLocal: string
  removeImage: string
}

export type EditorBackup = {
  fields: EditorFields
  // The saved version these edits started from.
  baseUpdatedAt: string | null
  // Files can't be kept, so the editor is told to pick theirs again.
  hadNewImage: boolean
}

export function articleFields(article: NewsArticle | null, publishAtLocal: string): EditorFields {
  return {
    category: article?.category ?? 'paints',
    headline: article?.headline ?? '',
    slug: article?.slug ?? '',
    summary: article?.summary ?? '',
    whyPaintersCare: article?.whyPaintersCare ?? '',
    manufacturer: article?.manufacturer ?? '',
    sourceName: article?.sourceName ?? '',
    sourceUrl: article?.sourceUrl ?? '',
    sourcePublishedAt: article?.sourcePublishedAt ?? '',
    videoUrl: article?.videoId ? youTubeWatchUrl(article.videoId) : '',
    imageRights: article?.imageRights ?? '',
    imageAlt: article?.imageAlt ?? '',
    imageCredit: article?.imageCredit ?? '',
    publishAtLocal,
    removeImage: '0',
  }
}

// Fields that aren't on screen (the image details) keep their earlier value.
export function mergeFields(base: EditorFields, entries: Iterable<[string, unknown]>): EditorFields {
  const merged = { ...base }
  for (const [name, value] of entries) {
    if (name in merged && typeof value === 'string') merged[name as keyof EditorFields] = value
  }
  return merged
}

export function sameFields(a: EditorFields, b: EditorFields) {
  // Browsers report line breaks in form data as CRLF.
  const clean = (value: string) => value.replace(/\r\n/g, '\n')
  return (Object.keys(a) as Array<keyof EditorFields>).every((name) => clean(a[name]) === clean(b[name]))
}

function storageKey(articleId: string | null) {
  return `og-newsroom-unsaved:${articleId ?? 'new'}`
}

export function hasBackup(articleId: string | null) {
  try {
    return window.localStorage.getItem(storageKey(articleId)) !== null
  } catch {
    return false
  }
}

export function readBackup(articleId: string | null, saved: EditorFields): EditorBackup | null {
  try {
    const raw = window.localStorage.getItem(storageKey(articleId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<EditorBackup> | null
    if (!parsed?.fields || typeof parsed.fields !== 'object') return null
    const backup = {
      fields: mergeFields(saved, Object.entries(parsed.fields)),
      baseUpdatedAt: parsed.baseUpdatedAt ?? null,
      hadNewImage: parsed.hadNewImage === true,
    }
    return backup.hadNewImage || !sameFields(backup.fields, saved) ? backup : null
  } catch {
    return null
  }
}

// Returns false when the browser refused to store it.
export function writeBackup(articleId: string | null, backup: EditorBackup) {
  try {
    window.localStorage.setItem(storageKey(articleId), JSON.stringify(backup))
    return true
  } catch {
    return false
  }
}

export function clearBackup(articleId: string | null) {
  try {
    window.localStorage.removeItem(storageKey(articleId))
  } catch {
    // Storage is unavailable, so there is nothing to clear.
  }
}
