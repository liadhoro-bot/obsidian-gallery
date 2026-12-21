// Turns a URL path into a readable screen name and app area, so analytics
// events say "Unit detail" / "Units" instead of a raw URL.
// Rules are checked in order: put specific paths before their parents.

export type ScreenInfo = {
  screen: string
  area: string
}

const SCREEN_RULES: Array<[RegExp, string, string]> = [
  [/^\/$/, 'Landing', 'Marketing'],

  [/^\/login/, 'Login', 'Auth'],
  [/^\/auth\//, 'Auth callback', 'Auth'],
  [/^\/onboarding/, 'Onboarding', 'Onboarding'],
  [/^\/settings\/terms/, 'Terms', 'Onboarding'],

  [/^\/dashboard/, 'Dashboard', 'Home'],
  [/^\/paint-mode/, 'Paint Mode', 'Painting'],

  [/^\/units\/new/, 'New unit', 'Units'],
  [/^\/units\/[^/]+/, 'Unit detail', 'Units'],
  [/^\/projects\/[^/]+\/entries\/[^/]+/, 'Project unit entry', 'Projects'],
  [/^\/projects\/[^/]+/, 'Project detail', 'Projects'],
  [/^\/projects/, 'Projects', 'Projects'],
  [/^\/bitz-box\/share/, 'Bitz Box share', 'Bitz Box'],
  [/^\/bitz-box/, 'Bitz Box', 'Bitz Box'],

  [/^\/guides\/decks\/[^/]+/, 'Deck viewer', 'Guides'],
  [/^\/guides\/decks/, 'Decks', 'Guides'],
  [/^\/guides\/creators\/[^/]+/, 'Guide creator', 'Guides'],
  [/^\/guides\/[^/]+/, 'Guide detail', 'Guides'],
  [/^\/guides/, 'Guides', 'Guides'],
  [/^\/recipes\/[^/]+/, 'Recipe detail', 'Guides'],
  [/^\/recipes/, 'Recipes', 'Guides'],
  [/^\/themes\/[^/]+/, 'Theme detail', 'Guides'],
  [/^\/themes/, 'Themes', 'Guides'],
  [/^\/s\/guides\/[^/]+/, 'Shared guide', 'Sharing'],
  [/^\/s\/join\/[^/]+/, 'Group project invite', 'Sharing'],

  [/^\/paints\/wet-palette/, 'Wet palette', 'Paints'],
  [/^\/paints/, 'Paints', 'Paints'],
  [/^\/vault\/[^/]+\/[^/]+/, 'Vault paint detail', 'Paints'],
  [/^\/vault/, 'Vault', 'Paints'],

  [/^\/community\/events\/[^/]+/, 'Event detail', 'Community'],
  [/^\/community\/events/, 'Events', 'Community'],
  [/^\/community\/stores\/[^/]+/, 'Store', 'Community'],
  [/^\/community\/newsroom/, 'Newsroom', 'Admin'],
  [/^\/community\/news\/[^/]+/, 'News story', 'Community'],
  [/^\/community\/news/, 'News', 'Community'],
  [/^\/community/, 'Community', 'Community'],

  [/^\/contests\/manage/, 'Contest admin', 'Admin'],
  [/^\/contests\/dice-roll/, 'Dice roll', 'Contests'],
  [/^\/contests\/[^/]+\/vote/, 'Contest vote', 'Contests'],
  [/^\/contests\/[^/]+\/submit/, 'Contest submit', 'Contests'],
  [/^\/contests\/[^/]+\/results/, 'Contest results', 'Contests'],
  [/^\/contests\/[^/]+\/entries\/[^/]+/, 'Contest entry', 'Contests'],
  [/^\/contests\/[^/]+\/creators\/[^/]+/, 'Contest creator', 'Contests'],
  [/^\/contests\/[^/]+\/details/, 'Contest details', 'Contests'],
  [/^\/contests\/[^/]+\/report/, 'Contest report', 'Contests'],
  [/^\/contests\/[^/]+/, 'Contest', 'Contests'],
  [/^\/contests/, 'Contests', 'Contests'],

  [/^\/settings/, 'Settings', 'Account'],
  [/^\/payment-success/, 'Payment success', 'Billing'],
  [/^\/support/, 'Support', 'Support'],
  [/^\/report-bug/, 'Report a bug', 'Support'],
  [/^\/offline/, 'Offline', 'System'],
  [/^\/admin\//, 'Admin', 'Admin'],
]

export function getScreenInfo(pathname: string | null | undefined): ScreenInfo {
  const path = (pathname || '/').split(/[?#]/)[0] || '/'

  for (const [pattern, screen, area] of SCREEN_RULES) {
    if (pattern.test(path)) return { screen, area }
  }

  const firstSegment = path.split('/').filter(Boolean)[0]
  return { screen: firstSegment ? `Other: /${firstSegment}` : 'Other', area: 'Other' }
}

/** Screen info from a full URL or a path; null when it can't be parsed. */
export function getScreenInfoFromUrl(url: string | null | undefined): ScreenInfo | null {
  if (!url) return null
  try {
    return getScreenInfo(new URL(url, 'https://placeholder.local').pathname)
  } catch {
    return null
  }
}
