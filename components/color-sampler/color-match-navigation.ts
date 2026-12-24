import type { SampledImageColor } from './types'

export function buildVaultColorMatchHref(
  sampleOrHex: SampledImageColor | string,
  params?: {
    brand?: string
    line?: string
    ownership?: string
  }
) {
  const hex = typeof sampleOrHex === 'string' ? sampleOrHex : sampleOrHex.hex
  const searchParams = new URLSearchParams()
  searchParams.set('tab', 'find')
  searchParams.set('matchHex', hex.toUpperCase())

  if (params?.brand) searchParams.set('brand', params.brand)
  if (params?.line) searchParams.set('line', params.line)
  if (params?.ownership && params.ownership !== 'all') {
    searchParams.set('ownership', params.ownership)
  }

  return `/vault?${searchParams.toString()}`
}

// The V3 Paints page, sorted by closeness to the picked color. Browser only:
// it carries over ?preview=1 from the current page.
export function buildPaintsColorMatchHref(hex: string) {
  const params = new URLSearchParams({ match: hex.toUpperCase() })
  if (new URLSearchParams(window.location.search).get('preview') === '1') params.set('preview', '1')
  return `/paints?${params.toString()}`
}
