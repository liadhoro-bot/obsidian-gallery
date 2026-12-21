// Photos a popup can carry, picked per message in /admin/engage
// (engagement_messages.image_path; null means no photo).
//
// "unit:" + a library path (or "unit:" alone) means: the unit's featured
// photo when it has one, otherwise that library photo (or none).

export const POPUP_IMAGE_LIBRARY: readonly { src: string; label: string }[] = [
  { src: '/onboarding/welcome-hero.jpeg', label: 'Welcome hero' },
  { src: '/onboarding/problem-desk.jpeg', label: 'Busy desk' },
  { src: '/onboarding/first-project-bg.jpeg', label: 'First project' },
  { src: '/onboarding/pains/pile-of-shame.jpeg', label: 'Pile of shame' },
  { src: '/onboarding/pains/scheme-loss.jpeg', label: 'Scheme loss' },
  { src: '/onboarding/pains/fragmentation.jpeg', label: 'Fragmentation' },
  { src: '/onboarding/pains/paint-management.jpeg', label: 'Paint management' },
  { src: '/onboarding/pains/tough-choices.jpeg', label: 'Tough choices' },
]

// What each popup showed before the choice moved to the database. Used only
// while the image_path column does not exist yet.
const LEGACY_DEFAULTS: Record<string, string> = {
  push_opt_in_popup: '/onboarding/welcome-hero.jpeg',
  push_opt_in_return_popup: '/onboarding/pains/pile-of-shame.jpeg',
  session_next_step_popup: '/onboarding/problem-desk.jpeg',
  saved_guide_assign_popup: '/onboarding/pains/scheme-loss.jpeg',
}

const UNIT_PHOTO_PREFIX = 'unit:'

type ImageMessage = { key: string; surface: string; image_path?: string | null }

export function isLibraryImage(src: string) {
  return POPUP_IMAGE_LIBRARY.some((image) => image.src === src)
}

export type ImageChoice = { useUnitPhoto: boolean; fallback: string | null }

export function parseImageChoice(stored: string | null): ImageChoice {
  if (stored?.startsWith(UNIT_PHOTO_PREFIX)) {
    return { useUnitPhoto: true, fallback: stored.slice(UNIT_PHOTO_PREFIX.length) || null }
  }
  return { useUnitPhoto: false, fallback: stored }
}

export function encodeImageChoice({ useUnitPhoto, fallback }: ImageChoice): string | null {
  return useUnitPhoto ? `${UNIT_PHOTO_PREFIX}${fallback ?? ''}` : fallback
}

/** What image_path may be saved as: none, a library photo, or unit photo + one of those. */
export function isValidImageChoice(stored: string) {
  const { fallback } = parseImageChoice(stored)
  return fallback === null || isLibraryImage(fallback)
}

/** The stored choice, with the pre-column defaults filled in. */
export function storedImageChoice(message: ImageMessage): string | null {
  if (message.surface !== 'popup') return null
  if (message.image_path === undefined) return LEGACY_DEFAULTS[message.key] ?? null
  return message.image_path
}

/** The popup asks for the unit's featured photo (resolveContext then loads it). */
export function usesUnitPhoto(message: ImageMessage) {
  return parseImageChoice(storedImageChoice(message)).useUnitPhoto
}

/** The photo a popup shows, or null for none. unitPhoto: the unit's featured photo, if it has one. */
export function popupImageOf(message: ImageMessage, unitPhoto?: string | null) {
  const { useUnitPhoto, fallback } = parseImageChoice(storedImageChoice(message))
  return (useUnitPhoto && unitPhoto) || fallback
}
