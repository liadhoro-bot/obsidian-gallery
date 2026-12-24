'use client'

import { openUpgradePromptFor } from '@/app/components/upgrade/upgrade-prompt'
import { FormEvent, PointerEvent as ReactPointerEvent, ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import AppHamburgerMenu from '../components/app-hamburger-menu'
import { getStoresForPaint, storeHref } from '../community/stores-data'
import { TrackedLink } from '../community/tracked-link'
import { findVisibleFeatureGuideIndex } from '../components/feature-guide-navigation'
import V3PerfIndicator from '../components/v3-perf-indicator'
import { capturePostHog, trackSearch } from '../../utils/analytics/client'
import styles from './paints-v3-silver.module.css'
import type { FeatureGuideEntry } from '../components/feature-guide-types'
import type { PaintsV3Payload } from './paints-v3-data'

type PaintRecord = {
  id: string
  name: string
  brand: string
  line: string
  finish: string
  size: string
  msrp?: string
  sku?: string | null
  color: string
  swatchImageUrl?: string | null
  owned: boolean
  wish: boolean
  saleAlert?: boolean
  colorMatchEnabled?: boolean
  notes: string
}

type PaintExportFormat = 'csv' | 'txt' | 'json' | 'pdf'
type PaintOwnershipAction = 'owned' | 'wishlist' | 'sale_alert'
type PaintOwnershipState = Pick<PaintRecord, 'owned' | 'wish'> &
  Required<Pick<PaintRecord, 'saleAlert'>>
type PaintSortMode = 'name-asc' | 'name-desc' | 'brand-asc' | 'line-asc' | 'match'
type PaintEquivalentMatch = {
  tier: 'chart' | 'community' | 'linked' | 'exact' | 'close' | 'near' | 'contextual'
  // Display bucket: similar (>= 85%), official, community, related, contextual, colour (< 85%).
  group: 'similar' | 'official' | 'community' | 'related' | 'contextual' | 'colour'
  deltaE: number | null
  similarity: number | null
  reason: string
  rank: number
}
type PaintEquivalentsView = {
  source: PaintRecord
  status: 'loading' | 'ready' | 'error'
  paints: PaintRecord[]
  matches: Record<string, PaintEquivalentMatch>
}
type PaintViewMode = 'grid' | 'card'
type PaintSwatchUrlMap = Record<string, string | null>

const deferredSwatchDelayMs = 9000
const FeatureGuideTour = dynamic(() => import('../components/feature-guide-tour'), {
  ssr: false,
})

const fallbackPaints: PaintRecord[] = [
  {
    id: 'abaddon-black',
    name: 'Abaddon Black',
    brand: 'WHC',
    line: 'Base',
    finish: 'Matte',
    size: '18ml',
    color: '#111417',
    owned: true,
    wish: false,
    notes: 'Reliable deep black for lining, armor joints, and final cleanup.',
  },
  {
    id: 'aethermatic-blue',
    name: 'Aethermatic Blue',
    brand: 'WHC',
    line: 'Technical',
    finish: 'Satin',
    size: '18ml',
    color: '#5aa7c9',
    owned: true,
    wish: false,
    notes: 'Useful transparent blue for glow effects and cold shadows.',
  },
  {
    id: 'agrellan-earth',
    name: 'Agrellan Earth',
    brand: 'WHC',
    line: 'Technical',
    finish: 'Crackle',
    size: '24ml',
    color: '#7a5d37',
    owned: true,
    wish: false,
    notes: 'Cracked earth texture for desert bases and weathered terrain.',
  },
  {
    id: 'angel-green',
    name: 'Angel Green',
    brand: 'VAL',
    line: 'Game Color',
    finish: 'Matte',
    size: '17ml',
    color: '#4eb282',
    owned: true,
    wish: false,
    notes: 'Clean green midtone for cloth, heraldry, and creature skin.',
  },
  {
    id: 'aztec-gold',
    name: 'Aztec Gold',
    brand: 'TAP',
    line: 'Warpaints',
    finish: 'Metallic',
    size: '18ml',
    color: '#d29631',
    owned: true,
    wish: false,
    notes: 'Warm metallic gold for trim, jewelry, and aged ornament.',
  },
  {
    id: 'bag-of-bones',
    name: 'Bag of Bones',
    brand: 'VAL',
    line: 'Game Color',
    finish: 'Matte',
    size: '17ml',
    color: '#d8bd83',
    owned: true,
    wish: false,
    notes: 'Bone highlight for skulls, parchment, cloth, and warm ivory.',
  },
  {
    id: 'black',
    name: 'Black',
    brand: 'VAL',
    line: 'Model Color',
    finish: 'Matte',
    size: '17ml',
    color: '#171815',
    owned: true,
    wish: false,
    notes: 'Neutral black with a soft finish for brush and airbrush work.',
  },
  {
    id: 'blood-for-the-blood-god',
    name: 'Blood for the Blood God',
    brand: 'WHC',
    line: 'Technical',
    finish: 'Gloss',
    size: '18ml',
    color: '#b51d20',
    owned: true,
    wish: false,
    notes: 'Gloss blood effect for wounds, blades, bases, and horror details.',
  },
  {
    id: 'caribbean-turquoise',
    name: 'Caribbean Turquoise',
    brand: 'VAL',
    line: 'Game Color',
    finish: 'Matte',
    size: '17ml',
    color: '#17b9c2',
    owned: true,
    wish: false,
    notes: 'High-saturation turquoise for cloth, gems, and bright accents.',
  },
  {
    id: 'cavalry-brown',
    name: 'Cavalry Brown',
    brand: 'VAL',
    line: 'Model Color',
    finish: 'Matte',
    size: '17ml',
    color: '#9b4b2f',
    owned: false,
    wish: true,
    notes: 'Earthy red-brown for leather, rust, and muted red shadows.',
  },
  {
    id: 'deep-blue',
    name: 'Deep Blue',
    brand: 'AK',
    line: '3rd Gen',
    finish: 'Matte',
    size: '17ml',
    color: '#1e4f92',
    owned: true,
    wish: false,
    notes: 'Strong navy blue for armor panels and cool shadow mixes.',
  },
  {
    id: 'druchii-violet',
    name: 'Druchii Violet',
    brand: 'WHC',
    line: 'Shade',
    finish: 'Satin',
    size: '18ml',
    color: '#4d315f',
    owned: false,
    wish: true,
    notes: 'Purple shade for shadows over skin, gold, red, and bone.',
  },
  {
    id: 'ivory',
    name: 'Ivory',
    brand: 'VAL',
    line: 'Model Color',
    finish: 'Matte',
    size: '17ml',
    color: '#efe3c5',
    owned: true,
    wish: false,
    notes: 'Soft off-white for highlights without a chalky pure white jump.',
  },
  {
    id: 'jungle-green',
    name: 'Jungle Green',
    brand: 'TAP',
    line: 'Warpaints',
    finish: 'Matte',
    size: '18ml',
    color: '#1f8f63',
    owned: true,
    wish: false,
    notes: 'Saturated green for foliage, scales, and lively midtones.',
  },
  {
    id: 'moon-dust',
    name: 'Moon Dust',
    brand: 'AK',
    line: '3rd Gen',
    finish: 'Matte',
    size: '17ml',
    color: '#b7b3a0',
    owned: true,
    wish: false,
    notes: 'Grey-beige neutral for stone, weathering, and desaturated cloth.',
  },
  {
    id: 'orange-fire',
    name: 'Orange Fire',
    brand: 'VAL',
    line: 'Game Color',
    finish: 'Matte',
    size: '17ml',
    color: '#f47622',
    owned: true,
    wish: false,
    notes: 'Bright orange for flame, hazard markings, and hot highlights.',
  },
  {
    id: 'royal-purple',
    name: 'Royal Purple',
    brand: 'TAP',
    line: 'Warpaints',
    finish: 'Matte',
    size: '18ml',
    color: '#5943a7',
    owned: true,
    wish: false,
    notes: 'Clean purple for cloaks, banners, and rich accent colors.',
  },
  {
    id: 'wolf-grey',
    name: 'Wolf Grey',
    brand: 'VAL',
    line: 'Game Color',
    finish: 'Matte',
    size: '17ml',
    color: '#9aafbd',
    owned: true,
    wish: false,
    notes: 'Cool grey-blue for space armor, winter cloth, and edge highlights.',
  },
]

// Continuous list: 12 cards (4 rows of 3) at a time, "Load more" adds 12.
const pageSize = 12
const colorMatchLimit = 24
const defaultMatchColor = '#17c9d2'
const paintExportOptions: {
  format: PaintExportFormat
  label: string
  description: string
}[] = [
  {
    format: 'csv',
    label: 'CSV',
    description: 'Spreadsheet-ready collection rows.',
  },
  {
    format: 'txt',
    label: 'TXT',
    description: 'Plain text list for sharing or notes.',
  },
  {
    format: 'json',
    label: 'JSON',
    description: 'Structured data for tools and backups.',
  },
  {
    format: 'pdf',
    label: 'PDF',
    description: 'Printable report in a new window.',
  },
]
const paintSortOptions: {
  value: PaintSortMode
  label: string
}[] = [
  {
    value: 'name-asc',
    label: 'Name A-Z',
  },
  {
    value: 'name-desc',
    label: 'Name Z-A',
  },
  {
    value: 'brand-asc',
    label: 'Brand A-Z',
  },
  {
    value: 'line-asc',
    label: 'Line A-Z',
  },
]

const matchSortOption: { value: PaintSortMode; label: string } = {
  value: 'match',
  label: 'Best match',
}

// Pills on each equivalent: "94% similar", "Official chart", "Community".
const SHOW_EQUIVALENT_BADGES = true

// User-facing reason in the info pane. The API's reason names the source
// chart; users only need to know what kind of match it is.
function describeEquivalent(match: PaintEquivalentMatch | undefined) {
  if (!match) return undefined
  if (match.group === 'similar' || match.group === 'colour') {
    return match.similarity === null ? 'Colour match.' : `${match.similarity}% similar colour.`
  }
  if (match.group === 'official') return 'Listed as an equivalent on an official conversion chart.'
  if (match.group === 'community') return 'Listed as an equivalent in community conversion charts.'
  if (match.group === 'related') return 'Related through its conversion-chart equivalents.'
  return 'Same type of product, used for the same job.'
}

function getEquivalentLabel(match: PaintEquivalentMatch | undefined) {
  if (!match) return undefined
  if ((match.group === 'similar' || match.group === 'colour') && match.similarity !== null) {
    return `${match.similarity}% similar`
  }
  if (match.group === 'official') return 'Official chart'
  if (match.group === 'community') return 'Community'
  if (match.group === 'related') return 'Related'
  if (match.group === 'contextual') return 'Same use'
  return undefined
}

function getPaintColorGroup(hex: string) {
  const value = hex.replace('#', '')
  const red = parseInt(value.slice(0, 2), 16)
  const green = parseInt(value.slice(2, 4), 16)
  const blue = parseInt(value.slice(4, 6), 16)
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)

  if (max < 45) return 'black'
  if (min > 205) return 'white'
  if (red > 150 && green > 115 && blue < 90) return 'yellow'
  if (red > 135 && green < 90 && blue < 90) return 'red'
  if (blue > red && blue > green) return 'blue'
  if (green > red && green > blue) return 'green'
  if (red > 100 && blue > 100) return 'violet'
  return 'brown'
}

function getColorDistance(firstHex: string, secondHex: string) {
  const first = firstHex.replace('#', '')
  const second = secondHex.replace('#', '')
  const firstRed = parseInt(first.slice(0, 2), 16)
  const firstGreen = parseInt(first.slice(2, 4), 16)
  const firstBlue = parseInt(first.slice(4, 6), 16)
  const secondRed = parseInt(second.slice(0, 2), 16)
  const secondGreen = parseInt(second.slice(2, 4), 16)
  const secondBlue = parseInt(second.slice(4, 6), 16)

  return Math.hypot(
    firstRed - secondRed,
    firstGreen - secondGreen,
    firstBlue - secondBlue
  )
}

function isUsableColorHex(hex: string | null | undefined) {
  return Boolean(hex && /^#[0-9A-Fa-f]{6}$/.test(hex))
}

function escapeCsvValue(value: string | boolean) {
  const stringValue = String(value)
  if (!/[",\n\r]/.test(stringValue)) {
    return stringValue
  }

  return `"${stringValue.replaceAll('"', '""')}"`
}

function getPaintExportFilename(format: PaintExportFormat) {
  return `obsidian-gallery-paints.${format === 'pdf' ? 'html' : format}`
}

function buildPaintExportPayload(format: Exclude<PaintExportFormat, 'pdf'>, paintList: PaintRecord[]) {
  if (format === 'json') {
    return JSON.stringify(paintList, null, 2)
  }

  if (format === 'txt') {
    return paintList
      .map(
        (paint) =>
          `${paint.name} - ${paint.brand} ${paint.line}, ${paint.finish}, ${paint.size}, ${
            paint.owned ? 'owned' : 'not owned'
          }${paint.wish ? ', wishlist' : ''}\n${paint.notes}`
      )
      .join('\n\n')
  }

  const columns = [
    'name',
    'brand',
    'line',
    'finish',
    'size',
    'color',
    'owned',
    'wishlist',
    'notes',
  ]
  const rows = paintList.map((paint) =>
    [
      paint.name,
      paint.brand,
      paint.line,
      paint.finish,
      paint.size,
      paint.color,
      paint.owned,
      paint.wish,
      paint.notes,
    ]
      .map(escapeCsvValue)
      .join(',')
  )

  return [columns.join(','), ...rows].join('\n')
}

function downloadPaintExport(
  format: Exclude<PaintExportFormat, 'pdf'>,
  paintList: PaintRecord[]
) {
  const mimeTypes = {
    csv: 'text/csv;charset=utf-8',
    txt: 'text/plain;charset=utf-8',
    json: 'application/json;charset=utf-8',
  } as const
  const payload = buildPaintExportPayload(format, paintList)
  const blob = new Blob([payload], { type: mimeTypes[format] })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = getPaintExportFilename(format)
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function openPaintPdfExport(paintList: PaintRecord[]) {
  const exportWindow = window.open('', '_blank', 'noopener,noreferrer')
  if (!exportWindow) {
    return
  }

  const rows = paintList
    .map(
      (paint) => `
        <tr>
          <td><span class="swatch" style="background:${paint.color}"></span>${paint.name}</td>
          <td>${paint.brand}</td>
          <td>${paint.line}</td>
          <td>${paint.finish}</td>
          <td>${paint.size}</td>
          <td>${paint.owned ? 'Owned' : paint.wish ? 'Wishlist' : 'Library'}</td>
        </tr>
      `
    )
    .join('')

  exportWindow.document.write(`
    <!doctype html>
    <html>
      <head>
        <title>Obsidian Gallery Paint Export</title>
        <style>
          body { background: #f8fafc; color: #0f172a; font-family: Arial, sans-serif; margin: 32px; }
          h1 { margin: 0 0 8px; font-size: 28px; }
          p { color: #475569; margin: 0 0 24px; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border-bottom: 1px solid #cbd5e1; padding: 10px; text-align: left; font-size: 12px; }
          th { color: #334155; text-transform: uppercase; letter-spacing: 0.08em; }
          .swatch { border: 1px solid #cbd5e1; border-radius: 999px; display: inline-block; height: 14px; margin-right: 8px; vertical-align: -2px; width: 14px; }
        </style>
      </head>
      <body>
        <h1>Obsidian Gallery Paint Export</h1>
        <p>${paintList.length} paints exported from the V3 Paint Vault preview.</p>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Brand</th>
              <th>Line</th>
              <th>Finish</th>
              <th>Size</th>
              <th>Ownership</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </body>
    </html>
  `)
  exportWindow.document.close()
  exportWindow.print()
}

function isCustomPaintId(paintId: string) {
  return paintId.startsWith('custom-')
}

function applyPaintStateOverrides(
  paints: PaintRecord[],
  overrides: Record<string, PaintOwnershipState>
) {
  return paints.map((paint) => ({
    ...paint,
    ...overrides[paint.id],
  }))
}

function applyPaintSwatchUrls(
  paints: PaintRecord[],
  swatchUrls: PaintSwatchUrlMap
) {
  if (Object.keys(swatchUrls).length === 0) {
    return paints
  }

  return paints.map((paint) => {
    if (paint.swatchImageUrl || !(paint.id in swatchUrls)) {
      return paint
    }

    return {
      ...paint,
      swatchImageUrl: swatchUrls[paint.id],
    }
  })
}

function uniqueSortedPaintValues(
  paints: PaintRecord[],
  getValue: (paint: PaintRecord) => string
) {
  return Array.from(new Set(paints.map(getValue).filter(Boolean))).sort(
    (first, second) => first.localeCompare(second)
  )
}

function sortPaintRecords(paints: PaintRecord[], sortMode: PaintSortMode) {
  return [...paints].sort((first, second) => {
    if (sortMode === 'name-desc') {
      return second.name.localeCompare(first.name)
    }

    if (sortMode === 'brand-asc') {
      return `${first.brand} ${first.name}`.localeCompare(
        `${second.brand} ${second.name}`
      )
    }

    if (sortMode === 'line-asc') {
      return `${first.line} ${first.brand} ${first.name}`.localeCompare(
        `${second.line} ${second.brand} ${second.name}`
      )
    }

    return first.name.localeCompare(second.name)
  })
}

function getBrandCode(brand: string) {
  const normalizedBrand = brand
    .replace(/^the\s+/i, '')
    .replace(/[^a-z0-9 ]/gi, ' ')
    .trim()

  return (normalizedBrand || brand).slice(0, 3).toUpperCase()
}

type PaintsV3PreviewProps = {
  featureGuides?: FeatureGuideEntry[]
  initialPayload?: PaintsV3Payload
  /** Opens the library sorted by closeness to this colour (from Match paint). */
  initialMatchColor?: string
}

type DeferredPaintLibraryPayload = Pick<
  PaintsV3Payload,
  'counts' | 'filters' | 'libraryPaints'
>

function PaintShowingCount({ count }: { count: number }) {
  return (
    <div
      aria-label={`Showing ${count} paint${count === 1 ? '' : 's'}`}
      data-v3-paints-indicator="showing-count"
    >
      <span>Showing</span>
      <strong>{count}</strong>
    </div>
  )
}

export default function PaintsV3Preview({
  featureGuides = [],
  initialPayload,
  initialMatchColor,
}: PaintsV3PreviewProps) {
  const [activeTab, setActiveTab] = useState<'owned' | 'library'>('library')
  const [query, setQuery] = useState('')
  const [activeGuideIndex, setActiveGuideIndex] = useState<number | null>(null)
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const [isSortOpen, setIsSortOpen] = useState(false)
  const [isMixOpen, setIsMixOpen] = useState(false)
  const [isExportOpen, setIsExportOpen] = useState(false)
  const [sortMode, setSortMode] = useState<PaintSortMode>('name-asc')
  const [viewMode, setViewMode] = useState<PaintViewMode>('grid')
  const searchToolbarRef = useRef<HTMLElement>(null)
  const [panelPosition, setPanelPosition] = useState<{ top: number; left: number; width: number } | null>(null)

  useEffect(() => {
    if (!isFilterOpen && !isSortOpen) {
      setPanelPosition(null)
      return
    }

    function updatePosition() {
      const rect = searchToolbarRef.current?.getBoundingClientRect()
      if (!rect) return
      setPanelPosition({ top: rect.bottom + 8, left: rect.left, width: rect.width })
    }

    updatePosition()

    function closeOnScrollOrResize() {
      setIsFilterOpen(false)
      setIsSortOpen(false)
    }

    window.addEventListener('resize', closeOnScrollOrResize)
    window.addEventListener('scroll', closeOnScrollOrResize, true)
    return () => {
      window.removeEventListener('resize', closeOnScrollOrResize)
      window.removeEventListener('scroll', closeOnScrollOrResize, true)
    }
  }, [isFilterOpen, isSortOpen])
  const [brandFilter, setBrandFilter] = useState('all')
  const [lineFilter, setLineFilter] = useState('all')
  const [ownershipFilter, setOwnershipFilter] = useState('all')
  const [colorGroupFilter, setColorGroupFilter] = useState('all')
  const [matchColor, setMatchColor] = useState(initialMatchColor ?? '')
  const [visibleCount, setVisibleCount] = useState(pageSize)
  const [paintStateOverrides, setPaintStateOverrides] = useState<
    Record<string, PaintOwnershipState>
  >({})
  const [pendingPaintActions, setPendingPaintActions] = useState<
    Record<string, PaintOwnershipAction>
  >({})
  const [equivalentsView, setEquivalentsView] =
    useState<PaintEquivalentsView | null>(null)
  // Filters the user had before opening equivalents, restored on the way back.
  const filtersBeforeEquivalentsRef = useRef<{
    query: string
    brandFilter: string
    lineFilter: string
    ownershipFilter: string
    colorGroupFilter: string
    matchColor: string
    sortMode: PaintSortMode
  } | null>(null)
  const [deferredLibraryPayload, setDeferredLibraryPayload] =
    useState<DeferredPaintLibraryPayload | null>(null)
  const [paintSwatchUrls, setPaintSwatchUrls] = useState<PaintSwatchUrlMap>({})
  const fetchedSwatchIdsRef = useRef(new Set<string>())
  const libraryBasePaints = useMemo(
    () =>
      deferredLibraryPayload?.libraryPaints ??
      initialPayload?.libraryPaints ??
      fallbackPaints,
    [deferredLibraryPayload, initialPayload]
  )
  const basePaints = useMemo(() => {
    const payloadPaints = initialPayload
      ? [...initialPayload.ownedPaints, ...libraryBasePaints]
      : fallbackPaints
    const seenPaintIds = new Set<string>()

    return payloadPaints.filter((paint) => {
      if (seenPaintIds.has(paint.id)) return false
      seenPaintIds.add(paint.id)
      return true
    })
  }, [initialPayload, libraryBasePaints])
  const basePaintIdsWithoutSwatches = useMemo(
    () =>
      basePaints
        .filter((paint) => !paint.swatchImageUrl)
        .map((paint) => paint.id),
    [basePaints]
  )
  const basePaintsWithSwatches = useMemo(
    () => applyPaintSwatchUrls(basePaints, paintSwatchUrls),
    [basePaints, paintSwatchUrls]
  )
  const libraryPaintsWithSwatches = useMemo(
    () => applyPaintSwatchUrls(libraryBasePaints, paintSwatchUrls),
    [libraryBasePaints, paintSwatchUrls]
  )
  const allPaints = useMemo(
    () => applyPaintStateOverrides(basePaintsWithSwatches, paintStateOverrides),
    [basePaintsWithSwatches, paintStateOverrides]
  )
  const libraryPaints = useMemo(
    () =>
      applyPaintStateOverrides(
        libraryPaintsWithSwatches,
        paintStateOverrides
      ),
    [libraryPaintsWithSwatches, paintStateOverrides]
  )
  const equivalentPaints = useMemo(
    () =>
      equivalentsView
        ? applyPaintStateOverrides(equivalentsView.paints, paintStateOverrides)
        : [],
    [equivalentsView, paintStateOverrides]
  )
  const activeFilterPaints = useMemo(() => {
    if (equivalentsView) return equivalentPaints

    return activeTab === 'owned'
      ? allPaints.filter((paint) => paint.owned || paint.wish)
      : libraryPaints
  }, [activeTab, allPaints, equivalentPaints, equivalentsView, libraryPaints])
  const brandOptions = useMemo(
    () => uniqueSortedPaintValues(activeFilterPaints, (paint) => paint.brand),
    [activeFilterPaints]
  )
  const lineOptions = useMemo(() => {
    const lineSourcePaints =
      brandFilter === 'all'
        ? activeFilterPaints
        : activeFilterPaints.filter((paint) => paint.brand === brandFilter)

    return uniqueSortedPaintValues(lineSourcePaints, (paint) => paint.line)
  }, [activeFilterPaints, brandFilter])
  const [selectedPaintId, setSelectedPaintId] = useState<string | null>(null)
  const [isSheetClosing, setIsSheetClosing] = useState(false)
  const sheetCloseTimerRef = useRef<number | null>(null)
  const [showRealSwatches, setShowRealSwatches] = useState(false)

  const mainRef = useRef<HTMLElement>(null)
  const gridSectionRef = useRef<HTMLElement>(null)

  // Row height comes from the space below the toolbar (CSS --paint-row-h):
  // 4 rows fill the screen, and the open sheet starts right under 2 rows.
  // The grid's top moves with the equivalents banner, so re-measure on every
  // render; writing a CSS variable directly doesn't trigger a re-render.
  useLayoutEffect(() => {
    const main = mainRef.current
    const grid = gridSectionRef.current
    if (!main || !grid) return
    const top = Math.round(grid.getBoundingClientRect().top - main.getBoundingClientRect().top)
    if (main.style.getPropertyValue('--paint-grid-top') !== `${top}px`) {
      main.style.setProperty('--paint-grid-top', `${top}px`)
    }
  })

  // Bring the selected paint's row to the top of the screen (second row when
  // there is a row above it) so it stays visible above the detail sheet.
  useEffect(() => {
    if (!selectedPaintId) return

    const frame = window.requestAnimationFrame(() => {
      const card = document.querySelector<HTMLElement>(
        `[data-paint-id="${CSS.escape(selectedPaintId)}"]`
      )
      const firstCard = card?.parentElement?.firstElementChild as HTMLElement | null
      if (!card || !firstCard) return

      const isFirstRow =
        Math.abs(card.getBoundingClientRect().top - firstCard.getBoundingClientRect().top) < 4
      // 8px = grid gap; the sheet's top edge is set to match in the CSS.
      card.style.scrollMarginTop = `${isFirstRow ? 10 : card.offsetHeight + 8 + 10}px`
      card.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
        block: 'start',
      })
    })

    return () => window.cancelAnimationFrame(frame)
  }, [selectedPaintId])

  useEffect(
    () => () => {
      if (sheetCloseTimerRef.current !== null) {
        window.clearTimeout(sheetCloseTimerRef.current)
      }
    },
    []
  )

  function openPaintSheet(paintId: string) {
    if (sheetCloseTimerRef.current !== null) {
      window.clearTimeout(sheetCloseTimerRef.current)
      sheetCloseTimerRef.current = null
    }
    setIsSheetClosing(false)
    setSelectedPaintId(paintId)
  }

  function closePaintSheet() {
    if (sheetCloseTimerRef.current !== null) return
    setIsSheetClosing(true)
    sheetCloseTimerRef.current = window.setTimeout(() => {
      sheetCloseTimerRef.current = null
      setIsSheetClosing(false)
      setSelectedPaintId(null)
    }, 220)
  }
  const [mixName, setMixName] = useState('')
  const [mixBase, setMixBase] = useState(allPaints[0]?.name ?? '')

  useEffect(() => {
    performance.mark('v3-paints-hydrated')
  }, [])

  useEffect(() => {
    const idleWindow = window as Window & {
      requestIdleCallback?: (
        callback: IdleRequestCallback,
        options?: IdleRequestOptions
      ) => number
      cancelIdleCallback?: (handle: number) => void
    }
    let idleHandle: number | null = null
    const timer = window.setTimeout(() => {
      if (idleWindow.requestIdleCallback) {
        idleHandle = idleWindow.requestIdleCallback(
          () => setShowRealSwatches(true),
          { timeout: 1600 }
        )
        return
      }

      setShowRealSwatches(true)
    }, deferredSwatchDelayMs)

    return () => {
      window.clearTimeout(timer)
      if (idleHandle !== null) {
        idleWindow.cancelIdleCallback?.(idleHandle)
      }
    }
  }, [])

  useEffect(() => {
    if (!initialPayload || deferredLibraryPayload) {
      return
    }

    const idleWindow = window as Window & {
      requestIdleCallback?: (
        callback: IdleRequestCallback,
        options?: IdleRequestOptions
      ) => number
      cancelIdleCallback?: (handle: number) => void
    }
    const controller = new AbortController()
    let idleHandle: number | null = null
    const timer = window.setTimeout(() => {
      const loadDeferredPaintLibrary = async () => {
        try {
          const response = await fetch('/api/paints/v3-library', {
            signal: controller.signal,
          })

          if (!response.ok) {
            return
          }

          const result =
            (await response.json()) as DeferredPaintLibraryPayload

          setDeferredLibraryPayload(result)
        } catch (error) {
          if ((error as Error).name !== 'AbortError') {
            setDeferredLibraryPayload(null)
          }
        }
      }

      if (idleWindow.requestIdleCallback) {
        idleHandle = idleWindow.requestIdleCallback(
          () => void loadDeferredPaintLibrary(),
          { timeout: 1800 }
        )
        return
      }

      void loadDeferredPaintLibrary()
    }, activeTab === 'library' ? 0 : 5000)

    return () => {
      controller.abort()
      window.clearTimeout(timer)
      if (idleHandle !== null) {
        idleWindow.cancelIdleCallback?.(idleHandle)
      }
    }
  }, [activeTab, deferredLibraryPayload, initialPayload])

  useEffect(() => {
    // Only ask for paints not looked up yet, so the deferred full library
    // load adds swatches instead of re-requesting (and replacing) them all.
    const paintIds = basePaintIdsWithoutSwatches.filter(
      (paintId) => !fetchedSwatchIdsRef.current.has(paintId)
    )

    if (!showRealSwatches || paintIds.length === 0) {
      return
    }

    const controller = new AbortController()

    async function loadPaintSwatches() {
      try {
        const response = await fetch('/api/paints/v3-swatches', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ paintIds }),
          signal: controller.signal,
        })

        if (!response.ok) {
          return
        }

        const result = (await response.json()) as {
          swatches?: PaintSwatchUrlMap
        }
        const swatches = result.swatches ?? {}

        for (const paintId of paintIds) {
          fetchedSwatchIdsRef.current.add(paintId)
        }

        setPaintSwatchUrls((currentUrls) => {
          const nextUrls = { ...currentUrls }

          for (const paintId of paintIds) {
            nextUrls[paintId] = swatches[paintId] ?? null
          }

          return nextUrls
        })
      } catch {
        // Keep whatever swatches already loaded; hex colors stay as fallback.
      }
    }

    loadPaintSwatches()

    return () => controller.abort()
  }, [basePaintIdsWithoutSwatches, showRealSwatches])

  useEffect(() => {
    if (brandFilter !== 'all' && !brandOptions.includes(brandFilter)) {
      setBrandFilter('all')
    }
  }, [brandFilter, brandOptions])

  useEffect(() => {
    if (lineFilter !== 'all' && !lineOptions.includes(lineFilter)) {
      setLineFilter('all')
    }
  }, [lineFilter, lineOptions])

  const filteredPaints = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    const matchingPaints = activeFilterPaints.filter((paint) => {
      const matchesQuery =
        !normalizedQuery ||
        paint.name.toLowerCase().includes(normalizedQuery) ||
        paint.brand.toLowerCase().includes(normalizedQuery) ||
        paint.line.toLowerCase().includes(normalizedQuery)
      const matchesBrand = brandFilter === 'all' || paint.brand === brandFilter
      const matchesLine = lineFilter === 'all' || paint.line === lineFilter
      const matchesOwnership =
        ownershipFilter === 'all' ||
        (ownershipFilter === 'owned' && paint.owned) ||
        (ownershipFilter === 'unowned' && !paint.owned) ||
        (ownershipFilter === 'wishlist' && paint.wish)
      const matchesColorGroup =
        colorGroupFilter === 'all' ||
        getPaintColorGroup(paint.color) === colorGroupFilter

      return (
        matchesQuery &&
        matchesBrand &&
        matchesLine &&
        matchesOwnership &&
        matchesColorGroup
      )
    })

    if (matchColor && isUsableColorHex(matchColor)) {
      return matchingPaints
        .filter(
          (paint) =>
            paint.colorMatchEnabled !== false && isUsableColorHex(paint.color)
        )
        .sort(
          (first, second) =>
            getColorDistance(first.color, matchColor) -
            getColorDistance(second.color, matchColor)
        )
        .slice(0, colorMatchLimit)
    }

    if (sortMode === 'match' && equivalentsView) {
      return [...matchingPaints].sort(
        (first, second) =>
          (equivalentsView.matches[first.id]?.rank ?? Infinity) -
          (equivalentsView.matches[second.id]?.rank ?? Infinity)
      )
    }

    return sortPaintRecords(matchingPaints, sortMode)
  }, [
    activeFilterPaints,
    brandFilter,
    colorGroupFilter,
    equivalentsView,
    lineFilter,
    matchColor,
    ownershipFilter,
    query,
    sortMode,
  ])

  // Once typing has stopped, with what the search actually found.
  const searchResultCount = filteredPaints.length
  useEffect(() => {
    const timer = window.setTimeout(
      () => trackSearch('paint_searched', query, { result_count: searchResultCount }),
      1500
    )
    return () => window.clearTimeout(timer)
  }, [query, searchResultCount])

  const visiblePaints = filteredPaints.slice(0, visibleCount)
  const remainingCount = filteredPaints.length - visiblePaints.length
  const visiblePaintKey = visiblePaints.map((paint) => paint.id).join(',')

  // Re-fit card names when the cards change, the screen resizes, or the
  // display font finishes loading (it changes text width).
  useLayoutEffect(() => {
    const grid = gridSectionRef.current
    if (!grid || viewMode !== 'grid') return

    let frame = 0
    const refit = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => fitPaintNames(grid))
    }

    fitPaintNames(grid)
    window.addEventListener('resize', refit)
    void document.fonts?.ready.then(refit)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', refit)
    }
  }, [visiblePaintKey, viewMode])
  const selectedPaint = selectedPaintId
    ? allPaints.find((paint) => paint.id === selectedPaintId) ??
      equivalentPaints.find((paint) => paint.id === selectedPaintId) ??
      (equivalentsView?.source.id === selectedPaintId
        ? { ...equivalentsView.source, ...paintStateOverrides[selectedPaintId] }
        : null)
    : null
  const sortOptions = equivalentsView
    ? [matchSortOption, ...paintSortOptions]
    : paintSortOptions
  const activeGuide =
    activeGuideIndex === null ? null : featureGuides[activeGuideIndex] ?? null

  function resetPaintListState() {
    setVisibleCount(pageSize)
    setSelectedPaintId(null)
  }

  function clearPaintFilters() {
    setQuery('')
    setBrandFilter('all')
    setLineFilter('all')
    setOwnershipFilter('all')
    setColorGroupFilter('all')
    setMatchColor('')
  }

  async function showEquivalents(source: PaintRecord) {
    if (!equivalentsView) {
      filtersBeforeEquivalentsRef.current = {
        query,
        brandFilter,
        lineFilter,
        ownershipFilter,
        colorGroupFilter,
        matchColor,
        sortMode,
      }
    }
    clearPaintFilters()
    setIsFilterOpen(false)
    setIsSortOpen(false)
    setSortMode('match')
    setVisibleCount(pageSize)
    setEquivalentsView({ source, status: 'loading', paints: [], matches: {} })

    // Ignore a response that arrives after the user moved on to another paint.
    const settle = (next: Omit<PaintEquivalentsView, 'source'>) =>
      setEquivalentsView((current) =>
        current?.source.id === source.id ? { source, ...next } : current
      )

    try {
      const response = await fetch(
        `/api/paints/v3-equivalents?paintId=${encodeURIComponent(source.id)}`
      )
      if (!response.ok) throw new Error('Failed to load equivalents.')

      const result = (await response.json()) as {
        paints?: PaintRecord[]
        matches?: Record<string, PaintEquivalentMatch>
      }
      settle({
        status: 'ready',
        paints: result.paints ?? [],
        matches: result.matches ?? {},
      })
    } catch {
      settle({ status: 'error', paints: [], matches: {} })
    }
  }

  function exitEquivalents() {
    const previous = filtersBeforeEquivalentsRef.current
    filtersBeforeEquivalentsRef.current = null
    setEquivalentsView(null)
    setVisibleCount(pageSize)

    if (!previous) {
      clearPaintFilters()
      setSortMode('name-asc')
      return
    }

    setQuery(previous.query)
    setBrandFilter(previous.brandFilter)
    setLineFilter(previous.lineFilter)
    setOwnershipFilter(previous.ownershipFilter)
    setColorGroupFilter(previous.colorGroupFilter)
    setMatchColor(previous.matchColor)
    setSortMode(previous.sortMode)
  }

  function selectGridPaint(paint: PaintRecord) {
    openPaintSheet(paint.id)
    const match = equivalentsView?.matches[paint.id]
    if (paint.id === selectedPaintId) return
    if (!equivalentsView || !match) {
      void capturePostHog('paint_detail_opened', {
        paint_id: paint.id,
        paint_name: paint.name,
        brand: paint.brand,
        owned: paint.owned,
      })
      return
    }
    void capturePostHog('paint_equivalent_selected', {
      source_paint_id: equivalentsView.source.id,
      source_brand: equivalentsView.source.brand,
      paint_id: paint.id,
      paint_name: paint.name,
      paint_brand: paint.brand,
      group: match.group,
      tier: match.tier,
      rank: match.rank,
      similarity: match.similarity,
      owned: paint.owned,
    })
  }

  function handleTabChange(nextTab: 'owned' | 'library') {
    if (equivalentsView) exitEquivalents()
    setActiveTab(nextTab)
    if (nextTab === 'library') {
      setOwnershipFilter('all')
    }
    resetPaintListState()
  }

  function handleMixSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMixName('')
    setMixBase(allPaints[0]?.name ?? '')
    setIsMixOpen(false)
  }

  function handleExport(format: PaintExportFormat) {
    if (format === 'pdf') {
      openPaintPdfExport(filteredPaints)
    } else {
      downloadPaintExport(format, filteredPaints)
    }
    setIsExportOpen(false)
  }

  async function togglePaintOwnershipState(
    paint: PaintRecord,
    action: PaintOwnershipAction
  ): Promise<boolean> {
    if (isCustomPaintId(paint.id) || pendingPaintActions[paint.id]) {
      return false
    }

    const previousState: PaintOwnershipState = {
      owned: paint.owned,
      wish: paint.wish,
      saleAlert: Boolean(paint.saleAlert),
    }
    const currentValue =
      action === 'owned'
        ? previousState.owned
        : action === 'wishlist'
          ? previousState.wish
          : previousState.saleAlert
    const optimisticState: PaintOwnershipState = {
      ...previousState,
      ...(action === 'owned' ? { owned: !currentValue } : {}),
      ...(action === 'wishlist' ? { wish: !currentValue } : {}),
      ...(action === 'sale_alert' ? { saleAlert: !currentValue } : {}),
    }

    setPaintStateOverrides((current) => ({
      ...current,
      [paint.id]: optimisticState,
    }))
    setPendingPaintActions((current) => ({
      ...current,
      [paint.id]: action,
    }))

    try {
      const response = await fetch('/api/vault/ownership', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action,
          currentValue,
          paintId: paint.id,
        }),
      })

      if (response.status === 402) {
        // Free-plan collection limit: show the upgrade prompt, then roll back.
        openUpgradePromptFor(await response.json().catch(() => null))
      }
      if (!response.ok) {
        throw new Error('Failed to update paint ownership.')
      }

      const result = (await response.json()) as {
        ownership?: {
          is_owned?: boolean | null
          is_wishlist?: boolean | null
          sale_alert?: boolean | null
        }
      }
      const ownership = result.ownership

      setPaintStateOverrides((current) => ({
        ...current,
        [paint.id]: {
          owned: Boolean(ownership?.is_owned),
          wish: Boolean(ownership?.is_wishlist),
          saleAlert: Boolean(ownership?.sale_alert),
        },
      }))
      if (action === 'sale_alert') {
        void capturePostHog('paint_sale_alert_toggled', {
          paint_id: paint.id,
          paint_brand: paint.brand,
          enabled: Boolean(ownership?.sale_alert),
        })
      }
      return true
    } catch {
      setPaintStateOverrides((current) => ({
        ...current,
        [paint.id]: previousState,
      }))
      return false
    } finally {
      setPendingPaintActions((current) => {
        const next = { ...current }
        delete next[paint.id]
        return next
      })
    }
  }

  return (
    <main
      ref={mainRef}
      className={styles.paintsSilver}
      data-v3-paints-indicator="root"
      data-v3-paints-source={initialPayload ? 'live' : 'fallback'}
      data-paint-sheet-open={selectedPaint ? 'true' : undefined}
    >
      <V3PerfIndicator surface="paints" detail={activeTab} />
      <div
        className="mx-auto flex w-full max-w-md flex-col gap-3 px-3 pb-48 pt-6"
        data-v3-paints-indicator="content"
      >
        <TopNav
          isHelpOpen={activeGuide !== null}
          onCreate={() => {
            setActiveGuideIndex(null)
            setIsFilterOpen(false)
            setIsSortOpen(false)
            setIsExportOpen(false)
            setIsMixOpen(true)
          }}
          onHelpToggle={() => {
            setIsFilterOpen(false)
            setIsSortOpen(false)
            setIsExportOpen(false)
            setIsMixOpen(false)
            if (!featureGuides.length) return
            setActiveGuideIndex(
              findVisibleFeatureGuideIndex(featureGuides, null, 1) ?? 0
            )
          }}
        />

        <div
          className="grid grid-cols-2 rounded-[8px] border border-white/[0.04] bg-white/[0.055] p-0.5"
          role="tablist"
          aria-label="Paint views"
          data-tour-target="paints.tabs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'library'}
            data-feature-guide-target="paints.tabs.library"
            onClick={() => handleTabChange('library')}
            className={[
              'h-9 rounded-[6px] text-xs font-black transition',
              activeTab === 'library'
                ? 'bg-[#101822] text-cyan-300 shadow-[inset_0_0_24px_rgba(34,211,238,0.06)]'
                : 'text-white/38 hover:text-white/70',
            ].join(' ')}
          >
            Paint Library
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'owned'}
            data-feature-guide-target="paints.tabs.my_paints"
            onClick={() => handleTabChange('owned')}
            className={[
              'h-9 rounded-[6px] text-xs font-black transition',
              activeTab === 'owned'
                ? 'bg-[#101822] text-cyan-300 shadow-[inset_0_0_24px_rgba(34,211,238,0.06)]'
                : 'text-white/38 hover:text-white/70',
            ].join(' ')}
          >
            My Paints
          </button>
        </div>

        <section
          className="relative"
          ref={searchToolbarRef}
          data-v3-paints-indicator="search-filter-toolbar"
        >
          <div
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2"
            data-tour-target="paints.toolbar"
          >
            <label
              className="relative block"
              data-feature-guide-target="paints.search"
            >
              <span className="sr-only">Search paints</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/28"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  resetPaintListState()
                }}
                placeholder="Search by name or brand"
                className="h-11 w-full rounded-[8px] border border-white/10 bg-[#111821] pl-8 pr-2 text-sm font-semibold text-white outline-none transition placeholder:text-white/28 focus:border-cyan-300/70"
              />
            </label>

            <button
              type="button"
              aria-expanded={isFilterOpen}
              aria-controls="paint-filters"
              onClick={() => {
                setActiveGuideIndex(null)
                setIsSortOpen(false)
                setIsExportOpen(false)
                setIsFilterOpen((open) => !open)
              }}
              className="flex h-11 flex-col items-center justify-center gap-0.5 rounded-[8px] border border-white/10 bg-[#111821] px-2.5 text-xs font-black leading-none text-white/48 transition hover:text-cyan-300"
              data-feature-guide-target="paints.filters"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 5h18l-7 8.5V19l-4 2v-7.5z" />
              </svg>
              Filter
            </button>

            <button
              type="button"
              aria-expanded={isSortOpen}
              aria-controls="paint-sort-actions"
              onClick={() => {
                setActiveGuideIndex(null)
                setIsFilterOpen(false)
                setIsExportOpen(false)
                setIsSortOpen((open) => !open)
              }}
              className="flex h-11 flex-col items-center justify-center gap-0.5 rounded-[8px] border border-white/10 bg-[#111821] px-2.5 text-xs font-black leading-none text-white/48 transition hover:text-cyan-300"
              data-feature-guide-target="paints.sort"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4" />
              </svg>
              Sort
            </button>
          </div>

          {isFilterOpen && panelPosition && typeof document !== 'undefined'
            ? createPortal(
            <div
              id="paint-filters"
              data-v3-paints-indicator="filter-panel"
              data-feature-guide-target="paints.filters"
              className="z-20 grid gap-4 rounded-[8px] border border-white/10 bg-[#071015] p-3 shadow-2xl shadow-black/45"
              style={{ position: 'fixed', top: panelPosition.top, left: panelPosition.left, width: panelPosition.width }}
            >
              <div className="grid grid-cols-3 gap-3">
                <label className="relative">
                  <span className="sr-only">Brand</span>
                  <select
                    value={brandFilter}
                    onChange={(event) => {
                      setBrandFilter(event.target.value)
                      setLineFilter('all')
                      resetPaintListState()
                    }}
                    className="h-11 w-full appearance-none rounded-[8px] border border-[#22304a] bg-[#02051a] px-4 pr-8 text-sm font-black text-white outline-none transition focus:border-cyan-300/60"
                  >
                    <option value="all">Brand</option>
                    {brandOptions.map((brand) => (
                      <option key={brand} value={brand}>
                        {brand}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/70">
                    v
                  </span>
                </label>

                <label className="relative">
                  <span className="sr-only">Line</span>
                  <select
                    value={lineFilter}
                    onChange={(event) => {
                      setLineFilter(event.target.value)
                      resetPaintListState()
                    }}
                    className="h-11 w-full appearance-none rounded-[8px] border border-[#22304a] bg-[#02051a] px-4 pr-8 text-sm font-black text-white outline-none transition focus:border-cyan-300/60"
                  >
                    <option value="all">Line</option>
                    {lineOptions.map((line) => (
                      <option key={line} value={line}>
                        {line}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/70">
                    v
                  </span>
                </label>

                <label className="relative">
                  <span className="sr-only">Ownership</span>
                  <select
                    value={ownershipFilter}
                    onChange={(event) => {
                      setOwnershipFilter(event.target.value)
                      resetPaintListState()
                    }}
                    className="h-11 w-full appearance-none rounded-[8px] border border-[#22304a] bg-[#02051a] px-4 pr-8 text-sm font-black text-white outline-none transition focus:border-cyan-300/60"
                  >
                    <option value="all">Ownership</option>
                    <option value="owned">Owned</option>
                    <option value="unowned">Unowned</option>
                    <option value="wishlist">Wishlist</option>
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/70">
                    v
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-[1fr_auto_auto] gap-2">
                <label className="relative">
                  <span className="sr-only">Color group</span>
                  <select
                    value={colorGroupFilter}
                    onChange={(event) => {
                      setColorGroupFilter(event.target.value)
                      resetPaintListState()
                    }}
                    className="h-11 w-full appearance-none rounded-[8px] border border-[#22304a] bg-[#02051a] px-4 pr-8 text-sm font-black text-white outline-none transition focus:border-cyan-300/60"
                  >
                    <option value="all">Color group</option>
                    <option value="black">Black</option>
                    <option value="blue">Blue</option>
                    <option value="brown">Brown</option>
                    <option value="green">Green</option>
                    <option value="red">Red</option>
                    <option value="violet">Violet</option>
                    <option value="white">White</option>
                    <option value="yellow">Yellow</option>
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/70">
                    v
                  </span>
                </label>

                <label
                  className={[
                    'relative flex h-11 cursor-pointer items-center gap-2 rounded-[8px] border px-3 text-sm font-black transition',
                    matchColor
                      ? 'border-cyan-300/60 bg-cyan-300/10 text-cyan-100'
                    : 'border-[#22304a] bg-[#02051a] text-white',
                  ].join(' ')}
                  data-feature-guide-target="paints.match_color"
                >
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 rounded-full border border-white/20"
                    style={{
                      background: matchColor
                        ? matchColor
                        : 'conic-gradient(#f43f5e, #f59e0b, #22c55e, #06b6d4, #8b5cf6, #f43f5e)',
                    }}
                  />
                  {matchColor ? 'Matching' : 'Match a Color'}
                  <input
                    type="color"
                    value={matchColor || defaultMatchColor}
                    onChange={(event) => {
                      setMatchColor(event.target.value)
                      resetPaintListState()
                    }}
                    className="absolute inset-0 cursor-pointer opacity-0"
                    aria-label="Match a color"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setBrandFilter('all')
                    setLineFilter('all')
                    setOwnershipFilter('all')
                    setColorGroupFilter('all')
                    setMatchColor('')
                    resetPaintListState()
                  }}
                  className="h-11 rounded-[8px] border border-[#22304a] bg-[#02051a] px-4 text-sm font-black text-white transition hover:border-cyan-300/55 hover:text-cyan-200"
                >
                  Clear
                </button>
              </div>
            </div>,
              document.body
            )
            : null}

          {isSortOpen && panelPosition && typeof document !== 'undefined'
            ? createPortal(
            <div
              id="paint-sort-actions"
              data-v3-paints-indicator="sort-panel"
              className="z-20 grid gap-3 rounded-[8px] border border-white/10 bg-[#071015] p-3 shadow-2xl shadow-black/45"
              style={{ position: 'fixed', top: panelPosition.top, left: panelPosition.left, width: panelPosition.width }}
            >
              <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
                <label className="relative">
                  <span className="sr-only">Sort paints</span>
                  <select
                    value={sortMode}
                    onChange={(event) => {
                      setSortMode(event.target.value as PaintSortMode)
                      resetPaintListState()
                    }}
                    className="h-11 w-full appearance-none rounded-[8px] border border-[#22304a] bg-[#02051a] px-4 pr-8 text-sm font-black text-white outline-none transition focus:border-cyan-300/60"
                  >
                    {sortOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/70">
                    v
                  </span>
                </label>

                <div
                  className="flex h-11 w-full rounded-[8px] border border-white/10 bg-[#111821] p-1"
                  data-v3-paints-indicator="view-toggle"
                  role="group"
                  aria-label="Paint view"
                >
                  <button
                    type="button"
                    aria-pressed={viewMode === 'grid'}
                    onClick={() => setViewMode('grid')}
                    className={[
                      'grid flex-1 place-items-center rounded-[6px] transition',
                      viewMode === 'grid'
                        ? 'bg-cyan-300/10 text-cyan-300'
                        : 'text-white/28 hover:text-white/60',
                    ].join(' ')}
                    data-active={viewMode === 'grid' ? 'true' : undefined}
                  >
                    <span className="sr-only">Grid view</span>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === 'card'}
                    onClick={() => setViewMode('card')}
                    className={[
                      'grid flex-1 place-items-center rounded-[6px] transition',
                      viewMode === 'card'
                        ? 'bg-cyan-300/10 text-cyan-300'
                        : 'text-white/28 hover:text-white/60',
                    ].join(' ')}
                    data-active={viewMode === 'card' ? 'true' : undefined}
                  >
                    <span className="sr-only">Card view</span>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                    </svg>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-2">
                <PaintShowingCount count={filteredPaints.length} />

                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={isExportOpen}
                  onClick={() => {
                    setActiveGuideIndex(null)
                    setIsFilterOpen(false)
                    setIsSortOpen(false)
                    setIsExportOpen(true)
                  }}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-[8px] border border-white/10 bg-[#111821] px-3 text-[11px] font-black text-white/48 transition hover:border-cyan-300/45 hover:text-cyan-300"
                  data-feature-guide-target="paints.export"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 3v12" />
                    <path d="m7 10 5 5 5-5" />
                    <path d="M5 21h14" />
                  </svg>
                  Export
                </button>
              </div>
            </div>,
              document.body
            )
            : null}
        </section>

        {equivalentsView ? (
          <EquivalentsBanner
            count={filteredPaints.length}
            isSourceSelected={selectedPaintId === equivalentsView.source.id}
            onExit={exitEquivalents}
            onSelectSource={() => openPaintSheet(equivalentsView.source.id)}
            source={equivalentsView.source}
            status={equivalentsView.status}
          />
        ) : null}

        <section className="relative" ref={gridSectionRef}>
          {equivalentsView && equivalentsView.status !== 'ready' ? (
            <div
              className="rounded-[8px] border border-dashed border-white/10 bg-[#111821] p-6 text-center"
              data-v3-paints-indicator="equivalents-status"
            >
              <p className="text-sm font-black text-white">
                {equivalentsView.status === 'loading'
                  ? 'Finding equivalents...'
                  : 'Equivalents could not be loaded'}
              </p>
              {equivalentsView.status === 'error' ? (
                <button
                  type="button"
                  onClick={() => showEquivalents(equivalentsView.source)}
                  className="mt-3 rounded-full border border-cyan-300/40 px-4 py-1.5 text-xs font-black text-cyan-200 transition hover:bg-cyan-300/10"
                >
                  Try again
                </button>
              ) : null}
            </div>
          ) : visiblePaints.length > 0 ? (
            <div
              className={
                viewMode === 'grid' ? 'grid grid-cols-3 gap-2' : 'grid gap-2'
              }
              aria-label="Paint swatches"
              data-feature-guide-target="paints.swatch_grid"
              data-v3-paints-indicator={
                equivalentsView
                  ? 'equivalents-grid'
                  : activeTab === 'owned'
                    ? 'my-paints-grid'
                    : 'library-grid'
              }
            >
              {visiblePaints.map((paint) => (
                viewMode === 'grid' ? (
                  <PaintSwatch
                    key={paint.id}
                    matchLabel={
                      SHOW_EQUIVALENT_BADGES
                        ? getEquivalentLabel(equivalentsView?.matches[paint.id])
                        : undefined
                    }
                    paint={paint}
                    isSelected={paint.id === selectedPaintId && !isSheetClosing}
                    showRealSwatch={showRealSwatches}
                    onSelect={() => selectGridPaint(paint)}
                  />
                ) : (
                  <PaintCard
                    key={paint.id}
                    matchLabel={
                      SHOW_EQUIVALENT_BADGES
                        ? getEquivalentLabel(equivalentsView?.matches[paint.id])
                        : undefined
                    }
                    paint={paint}
                    isSelected={paint.id === selectedPaintId}
                    showRealSwatch={showRealSwatches}
                    onSelect={() => selectGridPaint(paint)}
                  />
                )
              ))}
            </div>
          ) : (
            <div
              className="rounded-[8px] border border-dashed border-white/10 bg-[#111821] p-6 text-center"
              data-v3-paints-indicator={
                activeTab === 'owned' ? 'my-paints-empty' : 'library-empty'
              }
            >
              <p className="text-sm font-black text-white">No paints found</p>
              <p className="mt-2 text-xs font-semibold leading-5 text-white/42">
                Try clearing the search or filters.
              </p>
            </div>
          )}

          {remainingCount > 0 && !(equivalentsView && equivalentsView.status !== 'ready') ? (
            <button
              type="button"
              onClick={() => setVisibleCount((current) => current + pageSize)}
              className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-[8px] border text-xs font-black transition"
              data-v3-paints-indicator="load-more"
            >
              Load more
              <span className="font-semibold opacity-70">
                {visiblePaints.length} of {filteredPaints.length}
              </span>
            </button>
          ) : null}
        </section>
      </div>

      {selectedPaint ? (
        <PaintDetailSheet
          isClosing={isSheetClosing}
          isEquivalentsSource={equivalentsView?.source.id === selectedPaint.id}
          matchNote={describeEquivalent(equivalentsView?.matches[selectedPaint.id])}
          onClose={closePaintSheet}
          onToggleEquivalents={() =>
            equivalentsView?.source.id === selectedPaint.id
              ? exitEquivalents()
              : showEquivalents(selectedPaint)
          }
          paint={selectedPaint}
          pendingAction={pendingPaintActions[selectedPaint.id]}
          showRealSwatch={showRealSwatches}
          onToggleOwned={() => togglePaintOwnershipState(selectedPaint, 'owned')}
          onToggleWishlist={() =>
            togglePaintOwnershipState(selectedPaint, 'wishlist')
          }
          onToggleSaleAlert={() =>
            togglePaintOwnershipState(selectedPaint, 'sale_alert')
          }
        />
      ) : null}

      {isExportOpen ? (
        <div className="fixed inset-0 z-[60] grid place-items-end bg-black/65 px-3 py-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="paint-export-title"
            className="w-full max-w-md rounded-[8px] border border-white/10 bg-[#10161d] p-4 shadow-2xl shadow-black/50"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-cyan-300">
                  Export
                </p>
                <h2
                  id="paint-export-title"
                  className="mt-1 text-2xl font-black leading-tight"
                >
                  Export paints
                </h2>
                <p className="mt-2 text-xs font-semibold leading-5 text-white/45">
                  Export {filteredPaints.length} currently visible paint
                  records.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close paint export"
                onClick={() => setIsExportOpen(false)}
                className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.06] text-lg font-black text-white/48 transition hover:text-white"
              >
                x
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              {paintExportOptions.map((option) => (
                <button
                  key={option.format}
                  type="button"
                  onClick={() => handleExport(option.format)}
                  className="min-h-[92px] rounded-[8px] border border-white/10 bg-black/20 p-4 text-left transition hover:border-cyan-300/55 hover:bg-cyan-300/10"
                >
                  <span className="text-lg font-black text-white">
                    {option.label}
                  </span>
                  <span className="mt-2 block text-xs font-semibold leading-5 text-white/42">
                    {option.description}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {isMixOpen ? (
        <div className="fixed inset-0 z-[60] grid place-items-end bg-black/65 px-3 py-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="custom-mix-title"
            className="w-full max-w-md rounded-[8px] border border-white/10 bg-[#10161d] p-4 shadow-2xl shadow-black/50"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-cyan-300">
                  Custom Mix
                </p>
                <h2
                  id="custom-mix-title"
                  className="mt-1 text-2xl font-black leading-tight"
                >
                  Create mix
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close custom mix"
                onClick={() => setIsMixOpen(false)}
                className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.06] text-lg font-black text-white/48 transition hover:text-white"
              >
                x
              </button>
            </div>

            <form onSubmit={handleMixSubmit} className="mt-5 grid gap-4">
              <label className="grid gap-2">
                <span className="text-xs font-black uppercase tracking-[0.18em] text-white/42">
                  Mix name
                </span>
                <input
                  value={mixName}
                  onChange={(event) => setMixName(event.target.value)}
                  placeholder="e.g. Dried Blood Shadow"
                  className="h-12 rounded-[8px] border border-white/10 bg-black/24 px-4 text-sm font-semibold text-white outline-none transition placeholder:text-white/25 focus:border-cyan-300/70"
                />
              </label>

              <label className="grid gap-2">
                <span className="text-xs font-black uppercase tracking-[0.18em] text-white/42">
                  Base paint
                </span>
                <select
                  value={mixBase}
                  onChange={(event) => setMixBase(event.target.value)}
                  className="h-12 rounded-[8px] border border-white/10 bg-black/24 px-4 text-sm font-semibold text-white outline-none transition focus:border-cyan-300/70"
                >
                  {allPaints.slice(0, 9).map((paint) => (
                    <option key={paint.id}>{paint.name}</option>
                  ))}
                </select>
              </label>

              <label className="grid gap-2">
                <span className="text-xs font-black uppercase tracking-[0.18em] text-white/42">
                  Formula
                </span>
                <textarea
                  rows={3}
                  placeholder="2 drops base, 1 drop black, glaze medium"
                  className="resize-none rounded-[8px] border border-white/10 bg-black/24 px-4 py-3 text-sm font-semibold text-white outline-none transition placeholder:text-white/25 focus:border-cyan-300/70"
                />
              </label>

              <button
                type="submit"
                className="h-12 rounded-[8px] bg-cyan-300 text-sm font-black text-black transition hover:bg-cyan-200"
              >
                Save preview mix
              </button>
            </form>
          </section>
        </div>
      ) : null}

      {activeGuide !== null && activeGuideIndex !== null ? (
        <FeatureGuideTour
          activeIndex={activeGuideIndex}
          guide={activeGuide}
          onClose={() => setActiveGuideIndex(null)}
          onNext={() =>
            setActiveGuideIndex((current) =>
              findVisibleFeatureGuideIndex(featureGuides, current, 1) ??
              current ??
              0
            )
          }
          onPrevious={() =>
            setActiveGuideIndex((current) =>
              findVisibleFeatureGuideIndex(featureGuides, current, -1) ??
              current ??
              0
            )
          }
          totalGuides={featureGuides.length}
        />
      ) : null}
    </main>
  )
}

function TopNav({
  isHelpOpen,
  onCreate,
  onHelpToggle,
}: {
  isHelpOpen: boolean
  onCreate: () => void
  onHelpToggle: () => void
}) {
  return (
    <header data-v3-paints-indicator="app-header">
      <AppHamburgerMenu
        data-v3-paints-indicator="menu-control"
        aria-label="Open paint vault menu"
      />

      <h1
        data-v3-paints-indicator="app-title"
        data-feature-guide-target="paints.page"
      >
        Paint Vault
      </h1>

      <div data-v3-paints-indicator="app-header-actions">
        <button
          type="button"
          aria-expanded={isHelpOpen}
          aria-controls="paints-help"
          aria-label="About paint vault"
          onClick={onHelpToggle}
          data-feature-guide-target="paints.help"
          data-feature-guide-launcher-button="true"
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" aria-hidden="true">
            <path d="M9.6 9a2.6 2.6 0 0 1 4.95 1.15c0 1.75-1.55 2.25-2.25 3.3-.22.33-.3.68-.3 1.05" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" />
            <path d="M12 18h.01" stroke="currentColor" strokeLinecap="round" strokeWidth="2.6" />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Create custom mix"
          onClick={onCreate}
          data-feature-guide-target="paints.create_custom_mix"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
          </svg>
        </button>
      </div>
    </header>
  )
}

function PaintSwatch({
  isSelected,
  matchLabel,
  onSelect,
  paint,
  showRealSwatch,
}: {
  isSelected: boolean
  matchLabel?: string
  onSelect: () => void
  paint: PaintRecord
  showRealSwatch: boolean
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      data-v3-paints-indicator="paint-swatch"
      data-paint-id={paint.id}
      className="relative flex flex-col overflow-hidden rounded-[8px] border text-left transition"
    >
      {/* Top half: swatch photo (hex fill until it loads). */}
      <span
        className="relative h-1/2 w-full shrink-0 overflow-hidden"
        data-part="thumb"
        style={{ backgroundColor: paint.color }}
      >
        {showRealSwatch && paint.swatchImageUrl ? (
          <Image
            src={paint.swatchImageUrl}
            alt=""
            fill
            sizes="(max-width: 640px) 31vw, 128px"
            className="object-cover"
          />
        ) : null}
        {matchLabel ? (
          <span
            className="absolute left-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.06em]"
            data-v3-paints-indicator="equivalent-badge"
          >
            {matchLabel}
          </span>
        ) : null}
        {paint.owned || paint.wish ? (
          <span
            className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full text-[10px] font-black"
            data-v3-paints-indicator="paint-state-badge"
            aria-label={paint.owned ? 'Owned' : 'On wishlist'}
          >
            {paint.owned ? <IconCheck className="h-2.5 w-2.5" /> : '+'}
          </span>
        ) : null}
      </span>
      {/* Bottom half: name, then brand and line on their own lines. Long
          names drop a font size (and may take a third line) so they fit. */}
      <span
        className="flex h-1/2 min-h-0 flex-col justify-center px-1.5 py-1"
        data-part="label"
      >
        <span className="min-h-0 break-words" data-part="name">
          {paint.name}
        </span>
        <span className="mt-0.5 block min-w-0 truncate" data-part="brand">
          {paint.brand}
        </span>
        <span className="block min-w-0 truncate" data-part="line">
          {paint.line}
        </span>
      </span>
    </button>
  )
}

// Shrinks each grid card name until the whole name fits in the card's text
// half (the name box gets whatever height brand + line leave over).
const minPaintNameFontPx = 9

function fitPaintNames(root: ParentNode) {
  const names = root.querySelectorAll<HTMLElement>(
    '[data-v3-paints-indicator="paint-swatch"] [data-part="name"]'
  )
  for (const name of names) {
    name.style.fontSize = ''
    let size = parseFloat(getComputedStyle(name).fontSize)
    while (name.scrollHeight > name.clientHeight + 1 && size > minPaintNameFontPx) {
      size = Math.max(minPaintNameFontPx, size - 0.5)
      name.style.fontSize = `${size}px`
    }
  }
}

function PaintCard({
  isSelected,
  matchLabel,
  onSelect,
  paint,
  showRealSwatch,
}: {
  isSelected: boolean
  matchLabel?: string
  onSelect: () => void
  paint: PaintRecord
  showRealSwatch: boolean
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      data-v3-paints-indicator="paint-card"
      data-paint-id={paint.id}
      className={[
        'grid min-h-[76px] grid-cols-[52px_1fr_auto] items-center gap-3 rounded-[8px] border bg-[#111821] p-2 text-left transition',
        isSelected
          ? 'border-cyan-300/75 shadow-[0_0_0_1px_rgba(34,211,238,0.35)]'
          : 'border-white/[0.055] hover:border-cyan-300/45',
      ].join(' ')}
    >
      <span
        className="relative h-12 w-12 overflow-hidden rounded-[8px] border border-white/10"
        style={{ backgroundColor: paint.color }}
      >
        {showRealSwatch && paint.swatchImageUrl ? (
          <Image
            src={paint.swatchImageUrl}
            alt=""
            fill
            sizes="52px"
            className="object-cover"
          />
        ) : null}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-black text-white">
          {paint.name}
        </span>
        <span className="mt-1 flex min-w-0 items-center gap-1 overflow-hidden text-[10px] font-black uppercase tracking-[0.1em] text-white/36">
          <span className="shrink-0">{getBrandCode(paint.brand)}</span>
          <span className="text-white/24">/</span>
          <span className="min-w-0 truncate">{paint.line}</span>
        </span>
      </span>
      <span className="grid justify-items-end gap-1 text-[9px] font-black text-white/34">
        {matchLabel ? (
          <span
            className="text-cyan-200"
            data-v3-paints-indicator="equivalent-badge"
          >
            {matchLabel}
          </span>
        ) : null}
        <span>{paint.finish}</span>
        {paint.size ? <span>{paint.size}</span> : null}
      </span>
    </button>
  )
}

// Drag the handle down past this many pixels to dismiss the sheet.
const sheetDismissDistance = 90

function PaintDetailSheet({
  isClosing,
  isEquivalentsSource,
  matchNote,
  onClose,
  onToggleEquivalents,
  onToggleOwned,
  onToggleSaleAlert,
  onToggleWishlist,
  paint,
  pendingAction,
  showRealSwatch,
}: {
  isClosing: boolean
  isEquivalentsSource: boolean
  matchNote?: string
  onClose: () => void
  onToggleEquivalents: () => void
  onToggleOwned: () => void
  onToggleSaleAlert: () => Promise<boolean>
  onToggleWishlist: () => void
  paint: PaintRecord
  pendingAction?: PaintOwnershipAction
  showRealSwatch: boolean
}) {
  const isCustomPaint = isCustomPaintId(paint.id)
  const [storesPaintId, setStoresPaintId] = useState<string | null>(null)
  const isStoresOpen = storesPaintId === paint.id
  const stores = useMemo(
    () => getStoresForPaint({ brand: paint.brand, line: paint.line, name: paint.name }),
    [paint.brand, paint.line, paint.name]
  )
  const [saleAlertErrorPaintId, setSaleAlertErrorPaintId] = useState<string | null>(null)
  const [dragOffset, setDragOffset] = useState(0)
  const dragStartRef = useRef<number | null>(null)
  const scrollAreaRef = useRef<HTMLDivElement>(null)

  const metaItems = [
    paint.size ? { key: 'size', icon: <IconBottle />, text: paint.size } : null,
    paint.sku ? { key: 'sku', icon: <IconBarcode />, text: `SKU ${paint.sku}` } : null,
    paint.msrp && paint.msrp !== '-'
      ? { key: 'msrp', icon: <IconTag />, text: paint.msrp }
      : null,
  ].filter((item) => item !== null)

  useEffect(() => {
    scrollAreaRef.current?.scrollTo({ top: 0 })
  }, [paint.id])

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  async function toggleSaleAlert() {
    // Pending owned/wishlist saves for this paint make the shared toggle a
    // no-op (it returns false without trying), so only flag real failures.
    if (isCustomPaint || pendingAction) return
    const paintId = paint.id
    setSaleAlertErrorPaintId(null)
    const saved = await onToggleSaleAlert()
    if (!saved) setSaleAlertErrorPaintId(paintId)
  }

  function toggleStores() {
    const opening = !isStoresOpen
    setStoresPaintId(opening ? paint.id : null)
    if (opening) {
      void capturePostHog('paint_where_to_buy_opened', {
        paint_id: paint.id,
        paint_brand: paint.brand,
        store_count: stores.length,
      })
    }
  }

  function handleDragStart(event: ReactPointerEvent<HTMLDivElement>) {
    dragStartRef.current = event.clientY
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handleDragMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragStartRef.current === null) return
    setDragOffset(Math.max(0, event.clientY - dragStartRef.current))
  }

  function handleDragEnd() {
    if (dragStartRef.current === null) return
    dragStartRef.current = null
    if (dragOffset > sheetDismissDistance) {
      onClose()
      return
    }
    setDragOffset(0)
  }

  return (
    <aside
      className="fixed inset-x-2 z-40 mx-auto flex max-w-md flex-col overflow-hidden"
      data-v3-paints-indicator="paint-info-panel"
      data-feature-guide-target="paints.paint_info_panel"
      data-sheet-state={isClosing ? 'closing' : 'open'}
      data-dragging={dragOffset > 0 ? 'true' : undefined}
      aria-label={`${paint.name} details`}
      style={dragOffset > 0 ? { transform: `translateY(${dragOffset}px)` } : undefined}
    >
      <div
        className="flex h-5 shrink-0 cursor-grab touch-none items-center justify-center"
        data-part="handle"
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        aria-hidden="true"
      >
        <span />
      </div>

      <div ref={scrollAreaRef} className="min-h-0 overflow-y-auto px-3 pb-3" data-part="body">
        <div className="grid grid-cols-[76px_minmax(0,1fr)_auto] gap-3" data-part="header">
          <div
            className="relative h-[76px] w-[76px] overflow-hidden rounded-[8px]"
            data-part="thumb"
            style={{ backgroundColor: paint.color }}
          >
            {showRealSwatch && paint.swatchImageUrl ? (
              <Image src={paint.swatchImageUrl} alt="" fill sizes="76px" className="object-cover" />
            ) : null}
          </div>
          <div className="min-w-0 self-center">
            <h2 className="line-clamp-2" data-part="name">
              {paint.name}
            </h2>
            <p className="truncate" data-part="brand-line">
              {paint.brand} · {paint.line}
            </p>
            {metaItems.length > 0 ? (
              <ul className="mt-1.5 flex flex-wrap items-center" data-part="meta">
                {metaItems.map((item) => (
                  <li key={item.key} className="flex items-center gap-1">
                    {item.icon}
                    <span>{item.text}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close paint details"
            className="grid h-8 w-8 place-items-center rounded-full"
            data-part="close"
          >
            <IconX className="h-4 w-4" />
          </button>
        </div>

        {matchNote ? (
          <p className="mt-2 line-clamp-2" data-part="note">
            {matchNote}
          </p>
        ) : null}

        <div className="mt-3 grid grid-cols-3 gap-2" data-v3-paints-indicator="ownership-actions">
          <button
            type="button"
            onClick={onToggleOwned}
            disabled={isCustomPaint}
            aria-pressed={paint.owned}
            aria-busy={pendingAction === 'owned' || undefined}
            data-part="action"
          >
            {paint.owned ? <IconCheck className="h-4 w-4" /> : <IconX className="h-4 w-4" />}
            {paint.owned ? 'Owned' : 'Not owned'}
          </button>
          <button
            type="button"
            onClick={onToggleWishlist}
            disabled={isCustomPaint}
            aria-pressed={paint.wish}
            aria-busy={pendingAction === 'wishlist' || undefined}
            data-part="action"
          >
            <IconCart filled={paint.wish} className="h-4 w-4" />
            {paint.wish ? 'Wishlisted' : 'Wishlist'}
          </button>
          <button
            type="button"
            onClick={onToggleEquivalents}
            disabled={isCustomPaint}
            aria-pressed={isEquivalentsSource}
            data-v3-paints-indicator="show-equivalents"
            data-part="action"
          >
            <IconScale className="h-4 w-4" />
            {isEquivalentsSource ? 'Hide Equivalents' : 'Equivalents'}
          </button>
        </div>

        <button
          type="button"
          onClick={toggleStores}
          disabled={isCustomPaint}
          aria-expanded={isStoresOpen}
          aria-controls="paint-where-to-buy"
          className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-[8px]"
          data-part="where-to-buy"
        >
          <IconPin className="h-4 w-4" />
          Where can I buy this?
          <IconChevron className="h-4 w-4" data-part="chevron" />
        </button>

        <div
          id="paint-where-to-buy"
          className="grid"
          data-part="stores"
          data-open={isStoresOpen ? 'true' : undefined}
          aria-hidden={!isStoresOpen}
          inert={!isStoresOpen}
        >
          <div className="min-h-0 overflow-hidden">
            {stores.length > 0 ? (
              <ul className="mt-2 grid gap-2" aria-label={`Stores that sell ${paint.brand}`}>
                {stores.map((store) => (
                  <li
                    key={store.id}
                    className="grid grid-cols-[76px_minmax(0,1fr)_auto] items-center gap-3 rounded-[8px] p-2"
                    data-part="store"
                  >
                    <span
                      className="relative h-12 w-[76px] overflow-hidden rounded-[6px]"
                      data-part="store-thumb"
                      data-logo={store.imageIsLogo ? 'true' : undefined}
                    >
                      <Image
                        src={store.image}
                        alt=""
                        fill
                        sizes="76px"
                        className={store.imageIsLogo ? 'object-contain p-1' : 'object-cover'}
                      />
                      {store.promo ? <span data-part="featured">Featured</span> : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate" data-part="store-name">
                        {store.name}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1" data-part="store-location">
                        {store.city ? <IconPin className="h-3 w-3" /> : <IconGlobe className="h-3 w-3" />}
                        <span className="truncate">{store.city ?? 'Online (Israel)'}</span>
                      </span>
                    </span>
                    <TrackedLink
                      href={storeHref(store)}
                      click={{
                        targetType: 'store',
                        targetId: store.id,
                        linkKind: 'store_page',
                        source: 'paints_where_to_buy',
                      }}
                      className="flex h-9 items-center gap-1 rounded-[6px] px-3"
                      data-part="view-store"
                    >
                      View Store
                      <IconChevron className="h-3.5 w-3.5 -rotate-90" />
                    </TrackedLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 rounded-[8px] p-3 text-center" data-part="no-stores">
                None of our partner stores list {[paint.brand, paint.line].filter(Boolean).join(' ')} yet.
              </p>
            )}
          </div>
        </div>

        <div
          className="mt-2 flex items-center gap-3 rounded-[8px] px-3 py-2"
          data-part="sale-alert"
        >
          <IconBell className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1" id={`sale-alert-label-${paint.id}`}>
            Notify me when this paint is on sale
            {saleAlertErrorPaintId === paint.id ? (
              <span className="block" data-part="sale-alert-error">
                Couldn&apos;t save that. Try again.
              </span>
            ) : null}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(paint.saleAlert)}
            aria-labelledby={`sale-alert-label-${paint.id}`}
            aria-busy={pendingAction === 'sale_alert' || undefined}
            disabled={isCustomPaint}
            onClick={toggleSaleAlert}
            className="relative h-6 w-11 shrink-0 rounded-full"
            data-part="switch"
          >
            <span aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  )
}

type IconProps = { className?: string; 'data-part'?: string }

function SheetIcon({ children, className = 'h-3.5 w-3.5', ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      {children}
    </svg>
  )
}

function IconCheck(props: IconProps) {
  return <SheetIcon {...props}><path d="m5 12.5 4.5 4.5L19 7.5" /></SheetIcon>
}

function IconX(props: IconProps) {
  return <SheetIcon {...props}><path d="M6 6l12 12M18 6 6 18" /></SheetIcon>
}

function IconCart({ filled, ...props }: IconProps & { filled: boolean }) {
  return (
    <SheetIcon {...props}>
      <path d="M3 4h2.5l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.1L21 8H6.4" fill="none" />
      {filled ? <path d="M7 8h13.5l-1.6 6.1a1 1 0 0 1-1 .8H8.6z" fill="currentColor" stroke="none" /> : null}
      <circle cx="9.5" cy="19.5" r="1.4" fill={filled ? 'currentColor' : 'none'} />
      <circle cx="17" cy="19.5" r="1.4" fill={filled ? 'currentColor' : 'none'} />
    </SheetIcon>
  )
}

function IconScale(props: IconProps) {
  return (
    <SheetIcon {...props}>
      <path d="M12 3v18M7 21h10M5 7h14M12 5l-7 2M12 5l7 2" />
      <path d="M5 7 2.5 13a3 3 0 0 0 5 0zM19 7l-2.5 6a3 3 0 0 0 5 0z" />
    </SheetIcon>
  )
}

function IconPin(props: IconProps) {
  return (
    <SheetIcon {...props}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </SheetIcon>
  )
}

function IconGlobe(props: IconProps) {
  return (
    <SheetIcon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </SheetIcon>
  )
}

function IconChevron(props: IconProps) {
  return <SheetIcon {...props}><path d="m6 9 6 6 6-6" /></SheetIcon>
}

function IconBell(props: IconProps) {
  return (
    <SheetIcon {...props}>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </SheetIcon>
  )
}

function IconBottle(props: IconProps) {
  return (
    <SheetIcon {...props}>
      <path d="M10 3h4v3l2 2.5V20a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V8.5L10 6z" />
      <path d="M8 12h8" />
    </SheetIcon>
  )
}

function IconBarcode(props: IconProps) {
  return <SheetIcon {...props}><path d="M4 5v14M7 5v14M10.5 5v14M13 5v14M16.5 5v14M20 5v14" /></SheetIcon>
}

function IconTag(props: IconProps) {
  return (
    <SheetIcon {...props}>
      <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" />
      <circle cx="7.5" cy="7.5" r="1.3" />
    </SheetIcon>
  )
}

function EquivalentsBanner({
  count,
  isSourceSelected,
  onExit,
  onSelectSource,
  source,
  status,
}: {
  count: number
  isSourceSelected: boolean
  onExit: () => void
  onSelectSource: () => void
  source: PaintRecord
  status: PaintEquivalentsView['status']
}) {
  return (
    <section
      className="flex items-center gap-3 rounded-[8px] border border-cyan-300/25 bg-cyan-300/[0.06] p-2"
      data-v3-paints-indicator="equivalents-banner"
      aria-live="polite"
    >
      {/* Tapping the source brings it back to the info pane after browsing equivalents. */}
      <button
        type="button"
        onClick={onSelectSource}
        aria-pressed={isSourceSelected}
        aria-label={`Show ${source.name} in the info pane`}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
        data-v3-paints-indicator="equivalents-source"
      >
        <span
          aria-hidden="true"
          className="h-8 w-8 shrink-0 rounded-[6px] border border-white/15"
          style={{ backgroundColor: source.color }}
        />
        <span className="min-w-0 flex-1">
          <span className="block text-[9px] font-black uppercase tracking-[0.14em] text-cyan-300">
            Equivalents for
          </span>
          <span className="block truncate text-xs font-black text-white">
            {source.name}
            <span className="font-semibold text-white/40">
              {' '}
              · {source.brand}
              {status === 'ready' ? ` · ${count} shown` : ''}
            </span>
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onExit}
        data-v3-paints-indicator="equivalents-back"
        className="shrink-0 rounded-full border border-white/12 px-3 py-1 text-[10px] font-black text-white/62 transition hover:border-cyan-300/45 hover:text-cyan-200"
      >
        Back to paints
      </button>
    </section>
  )
}
