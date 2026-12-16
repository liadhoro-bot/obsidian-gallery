// What the painter sees about where a push will land. A push goes to every
// device on the account, so "off in this browser" doesn't mean "no reminder".

export type PushReach = {
  /** The server can reach the browser that asked. */
  thisDevice: boolean
  /** Names of the account's other devices, e.g. "Android phone". */
  otherDevices: string[]
}

export function pushDeviceName(userAgent: string | null | undefined) {
  const ua = userAgent ?? ''
  if (/iPad/.test(ua)) return 'iPad'
  if (/iPhone|iPod/.test(ua)) return 'iPhone'
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android phone' : 'Android tablet'
  if (/Windows/.test(ua)) return 'Windows computer'
  if (/Macintosh/.test(ua)) return 'Mac'
  if (/CrOS/.test(ua)) return 'Chromebook'
  if (/Linux/.test(ua)) return 'Linux computer'
  return 'other device'
}

/** "your iPhone", "your iPhone and Mac", "your iPhone, Mac and Windows computer" */
export function listDevices(names: string[]) {
  const unique = [...new Set(names)]
  if (unique.length < 2) return `your ${unique[0] ?? 'other device'}`
  return `your ${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1]}`
}
