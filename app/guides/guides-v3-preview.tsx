'use client'

import { completeEditorExit, confirmLeaveEditor, useUnsavedChanges } from '@/app/components/navigation-feedback/unsaved-changes'

import ViewCardsLink from './shared/view-cards-link'
import Image from 'next/image'
import Link from '@/app/components/navigation-feedback/navigation-link'
import { ReactNode, useEffect, useRef, useState, useTransition } from 'react'
import AppHamburgerMenu from '../components/app-hamburger-menu'
import FeatureGuideTour from '../components/feature-guide-tour'
import { findVisibleFeatureGuideIndex } from '../components/feature-guide-navigation'
import V3PerfIndicator from '../components/v3-perf-indicator'
import styles from './guides-v3-silver.module.css'
import { capturePostHog, trackSearch } from '../../utils/analytics/client'
import { createDeckFromForge, createGuideFromDecks, upgradeDeckToGuide } from './actions'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import { visibilityFromStatus } from './shared/guide-visibility'
import type { FeatureGuideEntry } from '../components/feature-guide-types'
import type {
  GuidesV3Deck,
  GuidesV3GuideFile,
  GuidesV3Payload,
} from './guides-v3-data'
import type { GuidesV3DeckDetail } from './guides-v3-detail-data'
import DeckEditorClient, {
  type DeckEditorInitialCard,
  type DeckEditorSavePayload,
} from './decks/[id]/deck-editor-client'
import { CompactGuideCard, GuideCardSummary, LibrarySection } from './shared/discover-guide-list'
import GuideSocialActions from './shared/guide-social-actions'
import { buildMyGuidesItems, type MyGuidesItem, type MyGuidesSortMode } from './shared/my-guides-items'
import { FolderedGuideList, FolderItem, FoldersIcon, MoveToFolderSheet, NewFolderButton, SortIcon, useGuideFolders, type FolderListItem, type GuideFolders } from './shared/guide-folders'
import type { GuideFolderScope, GuideFoldersSnapshot } from './shared/guide-folder-types'
import { buildTagLookup, type TagDirectoryEntry } from './shared/tag-directory'
import { BrowseTagsPanel, FunnelIcon, type BrowseTagSection } from './shared/browse-tags-panel'
import { useDiscoverPage } from './shared/use-discover-page'
import DiscoverTagsPanel from './shared/discover-tags-panel'
import { UnitSourceDialog } from './shared/unit-source-dialog'
import type { UnitGuideDraft } from './shared/unit-guide-draft'
import type { DiscoverPage } from './discover-data'
import type { DiscoverQuery, DiscoverSort } from './shared/discover-query'

const noGuideFolders: GuideFoldersSnapshot = { folders: [], assignments: {} }

// 'guides' is My Guides (the viewer's guides and decks); 'saved' is other
// creators' guides they saved. The retired ?tab=decks opens My Guides.
type GuideTab = 'guides' | 'saved' | 'library'
function tabFromParam(value: string | null): GuideTab {
  if (value === 'guides' || value === 'decks') return 'guides'
  return value === 'saved' ? 'saved' : 'library'
}
type ForgeMode = 'guide' | 'deck'
type ForgeScreen =
  | 'guide-decks'
  | 'guide-compose'
  | 'source'
  | 'project'
  | 'photos'
  | 'paints'
  | 'blank'
  | 'draft'
  | 'build'
  | 'deck-editor'
type SourceKind = 'unit' | 'project' | 'photos' | 'paints' | 'blank' | 'scratch'
type BuildTab = 'details' | 'cards' | 'preview'
type DeckDifficulty = 'Beginner' | 'Intermediate' | 'Advanced'
type DeckStatus = 'Draft' | 'Private' | 'Public'
type CardTemplate = 'title' | 'step' | 'theme' | 'image' | 'small-image' | 'paints' | 'video'

type GuideFile = GuidesV3GuideFile & {
  draft?: ForgeGuideDraft
}
type Deck = GuidesV3Deck & {
  draft?: ForgeDeck
}

type ForgeGuideDraft = {
  deckIds: string[]
  name: string
  description: string
  image: string
}

type ForgeDeck = {
  id: string
  title: string
  description: string
  difficulty: DeckDifficulty
  status: DeckStatus
  type: string
  cards: ForgeCard[]
  gallery: ForgeDeckImage[]
  heroImageId: string
  required: boolean
  // Set when the guide starts from real data (From Unit): these open in the
  // editor as they are, paints included, instead of being derived from `cards`.
  editorCards?: DeckEditorInitialCard[]
}

type ForgeCard = {
  id: string
  title: string
  template: CardTemplate
  body: string
  image: string
}

type ForgeDeckImage = {
  id: string
  url: string
  alt: string
}

type SourceUnit = {
  id: string
  title: string
  meta: string
  image: string
}

type SourceProject = {
  id: string
  title: string
  meta: string
  image: string
  units: SourceUnit[]
}

const initialGuideFiles: GuideFile[] = [
  {
    id: 'classic-tomb-kings',
    title: 'Classic Tomb Kings Skeletons',
    subtitle: 'Bone, gold, and turquoise armor for ancient warriors.',
    image: '/onboarding/pains/tough-choices.jpeg',
    decks: 6,
    cards: 24,
    level: 'Beginner',
    ownedPercent: 78,
    palette: ['#d8bd83', '#d29631', '#17b9c2', '#7a5d37', '#111417'],
    deckIds: [],
    difficulty: null,
    isOwner: false,
    likeCount: 12,
    saveCount: 8,
    viewerHasLiked: false,
    viewerHasSaved: false,
    createdAt: '2026-08-20T00:00:00.000Z',
  },
  {
    id: 'ultramarines-battleline',
    title: 'Ultramarines Battleline',
    subtitle: 'Blue armor, metal, and gold for the sons of Guilliman.',
    image: '/onboarding/pains/paint-management.jpeg',
    decks: 5,
    cards: 20,
    level: 'Beginner',
    ownedPercent: 63,
    palette: ['#1e4f92', '#9aafbd', '#d29631', '#171815', '#efe3c5'],
    deckIds: [],
    difficulty: null,
    isOwner: false,
    likeCount: 9,
    saveCount: 5,
    viewerHasLiked: false,
    viewerHasSaved: false,
    createdAt: '2026-08-15T00:00:00.000Z',
  },
  {
    id: 'emerald-grave-guard',
    title: 'Emerald Grave Guard',
    subtitle: 'Ancient bone, toxic emeralds, and spectral highlights.',
    image: '/onboarding/pains/scheme-loss.jpeg',
    decks: 4,
    cards: 18,
    level: 'Intermediate',
    ownedPercent: 68,
    palette: ['#4eb282', '#17b9c2', '#d8bd83', '#5943a7', '#111417'],
    deckIds: [],
    difficulty: null,
    isOwner: false,
    likeCount: 6,
    saveCount: 3,
    viewerHasLiked: false,
    viewerHasSaved: false,
    createdAt: '2026-08-10T00:00:00.000Z',
  },
]

const initialDecks: Deck[] = [
  {
    id: 'ancient-bone',
    title: 'Ancient Bone',
    category: 'Bone',
    cards: 4,
    paints: 5,
    usedIn: 3,
    image: '/onboarding/pains/pile-of-shame.jpeg',
    difficulty: null,
    saved: true,
    isOwner: true,
    accent: '#d8bd83',
    createdAt: '2026-08-20T00:00:00.000Z',
  },
  {
    id: 'forgotten-tomb-gold',
    title: 'Forgotten Tomb Gold',
    category: 'Gold',
    cards: 4,
    paints: 4,
    usedIn: 2,
    image: '/onboarding/first-project-bg.jpeg',
    difficulty: null,
    saved: true,
    isOwner: true,
    accent: '#d29631',
    createdAt: '2026-08-18T00:00:00.000Z',
  },
  {
    id: 'verdigris-brass-weapons',
    title: 'Verdigris Brass Weapons',
    category: 'Metal',
    cards: 6,
    paints: 6,
    usedIn: 4,
    image: '/onboarding/pains/tough-choices.jpeg',
    difficulty: null,
    saved: true,
    isOwner: true,
    accent: '#17b9c2',
    createdAt: '2026-08-16T00:00:00.000Z',
  },
  {
    id: 'classic-turquoise-armour',
    title: 'Classic Turquoise Armour',
    category: 'Armour',
    cards: 4,
    paints: 5,
    usedIn: 3,
    image: '/onboarding/pains/paint-management.jpeg',
    difficulty: null,
    saved: true,
    isOwner: true,
    accent: '#17b9c2',
    createdAt: '2026-08-14T00:00:00.000Z',
  },
  {
    id: 'desert-sand-bases',
    title: 'Desert Sand Bases',
    category: 'Basing',
    cards: 5,
    paints: 7,
    usedIn: 5,
    image: '/onboarding/pains/scheme-loss.jpeg',
    difficulty: null,
    saved: true,
    isOwner: true,
    accent: '#d29631',
    createdAt: '2026-08-12T00:00:00.000Z',
  },
]

const sourceUnits: SourceUnit[] = [
  {
    id: 'guido',
    title: 'Guido',
    meta: '6 stages - 14 paints - 9 photos',
    image: '/onboarding/first-project-bg.jpeg',
  },
  {
    id: 'tomb-guard-captain',
    title: 'Tomb Guard Captain',
    meta: '7 stages - 16 paints - 11 photos',
    image: '/onboarding/pains/tough-choices.jpeg',
  },
  {
    id: 'skeleton-warriors',
    title: 'Skeleton Warriors',
    meta: '5 stages - 12 paints - 8 photos',
    image: '/onboarding/pains/paint-management.jpeg',
  },
  {
    id: 'sepulchral-chariot',
    title: 'Sepulchral Chariot',
    meta: '6 stages - 14 paints - 9 photos',
    image: '/onboarding/pains/scheme-loss.jpeg',
  },
]

const sourceProjects: SourceProject[] = [
  {
    id: 'classic-tomb-kings-army',
    title: 'Classic Tomb Kings Army',
    meta: '4 units - 65 paints - 45 photos',
    image: '/onboarding/pains/tough-choices.jpeg',
    units: sourceUnits.slice(1),
  },
  {
    id: 'samurai-pizza-cats',
    title: 'Samurai Pizza Cats',
    meta: '3 units - 28 paints - 22 photos',
    image: '/onboarding/first-project-bg.jpeg',
    units: sourceUnits.slice(0, 3),
  },
]

const sourcePhotos = [
  '/onboarding/first-project-bg.jpeg',
  '/onboarding/pains/tough-choices.jpeg',
  '/onboarding/pains/paint-management.jpeg',
  '/onboarding/pains/scheme-loss.jpeg',
  '/onboarding/pains/pile-of-shame.jpeg',
  '/onboarding/problem-desk.jpeg',
]

const sourcePaints = [
  { name: 'Ushabti Bone', brand: 'Citadel', type: 'Base', color: '#d8bd83' },
  { name: 'Screaming Skull', brand: 'Citadel', type: 'Layer', color: '#efe3c5' },
  { name: 'Zandri Dust', brand: 'Citadel', type: 'Base', color: '#b7b3a0' },
  { name: 'Retributor Armour', brand: 'Citadel', type: 'Base', color: '#d29631' },
  { name: 'Stormhost Silver', brand: 'Citadel', type: 'Layer', color: '#9aafbd' },
  { name: 'Akhelian Green', brand: 'Citadel', type: 'Layer', color: '#17b9c2' },
]

type BlankTemplateStep = {
  glyph: string
  template: CardTemplate
}

type BlankTemplate = {
  id: string
  name: string
  description: string
  sequence: BlankTemplateStep[]
}

const blankTemplates: BlankTemplate[] = [
  {
    id: '4-step-recipe',
    name: '4-Step Recipe',
    description: 'Paints + 4 steps. Fast and practical.',
    sequence: [
      { glyph: '\u{1F3A8}', template: 'paints' },
      { glyph: '1', template: 'step' },
      { glyph: '2', template: 'step' },
      { glyph: '3', template: 'step' },
      { glyph: '4', template: 'step' },
      { glyph: '\u{1F5BC}', template: 'image' },
    ],
  },
  {
    id: 'photo-walkthrough',
    name: 'Photo Walkthrough',
    description: 'Progress photos paired with instructions.',
    sequence: [
      { glyph: '\u{1F5BC}', template: 'image' },
      { glyph: '1', template: 'step' },
      { glyph: '\u{1F5BC}', template: 'image' },
      { glyph: '2', template: 'step' },
      { glyph: '\u{1F5BC}', template: 'image' },
    ],
  },
  {
    id: 'color-scheme',
    name: 'Color Scheme',
    description: 'Palette-first guide for recreating a look.',
    sequence: [
      { glyph: '◈', template: 'theme' },
      { glyph: '\u{1F3A8}', template: 'paints' },
      { glyph: '1', template: 'step' },
      { glyph: '2', template: 'step' },
      { glyph: '3', template: 'step' },
      { glyph: '\u{1F5BC}', template: 'image' },
    ],
  },
  {
    id: 'technique-lesson',
    name: 'Technique Lesson',
    description: 'Teach one skill with video and examples.',
    sequence: [
      { glyph: '▶', template: 'video' },
      { glyph: '1', template: 'step' },
      { glyph: '\u{1F5BC}', template: 'image' },
      { glyph: '2', template: 'step' },
    ],
  },
  {
    id: 'showcase',
    name: 'Showcase',
    description: 'Image-led presentation of finished work.',
    sequence: [
      { glyph: '◈', template: 'theme' },
      { glyph: '\u{1F5BC}', template: 'image' },
      { glyph: '\u{1F5BC}', template: 'image' },
      { glyph: '\u{1F5BC}', template: 'image' },
      { glyph: '\u{1F3A8}', template: 'paints' },
    ],
  },
  {
    id: 'full-tutorial',
    name: 'Full Tutorial',
    description: 'The complete start-to-finish process.',
    sequence: [
      { glyph: '\u{1F3A8}', template: 'paints' },
      { glyph: '1', template: 'step' },
      { glyph: '\u{1F5BC}', template: 'image' },
      { glyph: '2', template: 'step' },
      { glyph: '▶', template: 'video' },
      { glyph: '3', template: 'step' },
      { glyph: '\u{1F5BC}', template: 'image' },
    ],
  },
]

const LIBRARY_PAGE_SIZE = 9

type GuideSortMode =
  | 'mine-first'
  | 'saved-first'
  | 'name-asc'
  | 'name-desc'
  | 'popularity'
  | 'new-old'
  | 'old-new'
type GuideViewMode = 'card' | 'grid'

const guideSortOptions: { value: GuideSortMode; label: string }[] = [
  { value: 'name-asc', label: 'Name A-Z' },
  { value: 'name-desc', label: 'Name Z-A' },
  { value: 'popularity', label: 'Popularity' },
  { value: 'new-old', label: 'Newest First' },
  { value: 'old-new', label: 'Oldest First' },
]

// 'mine-first'/'saved-first' ordered the old combined Guides tab's sections;
// a restored one now means newest first.
function withoutSectionSort(mode: GuideSortMode): MyGuidesSortMode {
  return mode === 'mine-first' || mode === 'saved-first' ? 'new-old' : mode
}

function sortGuideFiles(guides: GuideFile[], mode: GuideSortMode): GuideFile[] {
  const sorted = [...guides]
  switch (mode) {
    case 'mine-first':
    case 'saved-first':
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      break
    case 'name-asc':
      sorted.sort((a, b) => a.title.localeCompare(b.title))
      break
    case 'name-desc':
      sorted.sort((a, b) => b.title.localeCompare(a.title))
      break
    case 'popularity':
      sorted.sort(
        (a, b) => b.likeCount + b.saveCount - (a.likeCount + a.saveCount)
      )
      break
    case 'new-old':
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      break
    case 'old-new':
      sorted.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      break
  }
  return sorted
}

const publicGuideFiles: GuideFile[] = [
  {
    id: 'khemri-royal-guard',
    title: 'Khemri Royal Guard',
    subtitle: 'by HerPainter - Tomb Kings',
    image: '/onboarding/pains/tough-choices.jpeg',
    decks: 6,
    cards: 26,
    level: 'Intermediate',
    ownedPercent: 42,
    palette: ['#d8bd83', '#d29631', '#17b9c2', '#7a5d37', '#111417'],
    deckIds: [],
    difficulty: null,
    isOwner: false,
    likeCount: 21,
    saveCount: 14,
    viewerHasLiked: false,
    viewerHasSaved: false,
    createdAt: '2026-08-22T00:00:00.000Z',
  },
  {
    id: 'ultramarines-intercessors',
    title: 'Ultramarines Intercessors',
    subtitle: 'by BrushDoctor - Ultramarines',
    image: '/onboarding/pains/paint-management.jpeg',
    decks: 5,
    cards: 21,
    level: 'Beginner',
    ownedPercent: 55,
    palette: ['#1e4f92', '#9aafbd', '#d29631', '#171815', '#efe3c5'],
    deckIds: [],
    difficulty: null,
    isOwner: false,
    likeCount: 17,
    saveCount: 11,
    viewerHasLiked: false,
    viewerHasSaved: false,
    createdAt: '2026-08-19T00:00:00.000Z',
  },
]

const deckDifficultyOptions: DeckDifficulty[] = [
  'Beginner',
  'Intermediate',
  'Advanced',
]

const deckStatusOptions: DeckStatus[] = ['Draft', 'Private', 'Public']

const cardTemplateOptions: Array<{
  template: CardTemplate
  title: string
  body: string
}> = [
  {
    template: 'title',
    title: 'Title',
    body: 'Opening card with the guide name, promise, and hero reference.',
  },
  {
    template: 'step',
    title: 'Step',
    body: 'Instruction card for one painting move, technique, or stage.',
  },
  {
    template: 'theme',
    title: 'Theme',
    body: 'Palette, mood, army scheme, or color story reference.',
  },
  {
    template: 'image',
    title: 'Big Image',
    body: 'Full-card reference photo with a small title and notes panel.',
  },
  {
    template: 'small-image',
    title: 'Small Image',
    body: 'Cover-style image above title and longer reference notes.',
  },
  {
    template: 'paints',
    title: 'Paints',
    body: 'The guide\'s paints and current ownership status, at a glance.',
  },
  {
    template: 'video',
    title: 'Video',
    body: 'YouTube, Instagram, TikTok and more, with a short caption.',
  },
]

function makeForgeCard(title: string, index: number): ForgeCard {
  const lowerTitle = title.toLowerCase()
  let template: CardTemplate = 'step'

  if (lowerTitle.includes('palette') || lowerTitle.includes('theme')) {
    template = 'theme'
  } else if (lowerTitle.includes('small image')) {
    template = 'small-image'
  } else if (lowerTitle.includes('image') || lowerTitle.includes('photo')) {
    template = 'image'
  } else if (lowerTitle.includes('cover') || lowerTitle.includes('title')) {
    template = 'title'
  }

  return {
    id: `card-${index}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    title,
    template,
    body:
      template === 'title'
        ? 'Introduce the technique and what the finished model should feel like.'
        : template === 'theme'
          ? 'Capture the palette, finish, and visual intent for this guide.'
          : template === 'image'
            ? 'Use this card as a visual checkpoint for comparison.'
            : template === 'small-image'
              ? 'Use this card for reference notes, comparison cues, or a longer explanation.'
              : 'Describe the painting action, timing, and result to check before moving on.',
    image:
      template === 'image' || template === 'small-image'
        ? '/onboarding/pains/paint-management.jpeg'
        : '/onboarding/pains/tough-choices.jpeg',
  }
}

function makeTemplateCard(template: CardTemplate, existingCards: ForgeCard[]): ForgeCard {
  const option = cardTemplateOptions.find((item) => item.template === template)
  const label = option?.title ?? 'Step'
  const occurrence = existingCards.filter((card) => card.template === template).length + 1
  const title = template === 'title' ? `${label} Card` : `${label} ${occurrence}`

  return {
    id: `card-${Date.now()}-${existingCards.length}-${template}`,
    title,
    template,
    body: option?.body ?? 'Add the card notes here.',
    image:
      template === 'image' || template === 'small-image'
        ? '/onboarding/pains/paint-management.jpeg'
        : template === 'theme'
          ? '/onboarding/first-project-bg.jpeg'
          : '/onboarding/pains/tough-choices.jpeg',
  }
}

function makeDeckGallery(seed: string): ForgeDeckImage[] {
  return [
    {
      id: `${seed}-gallery-hero`,
      url: '/onboarding/pains/tough-choices.jpeg',
      alt: 'Main guide reference',
    },
    {
      id: `${seed}-gallery-palette`,
      url: '/onboarding/first-project-bg.jpeg',
      alt: 'Palette reference',
    },
    {
      id: `${seed}-gallery-finish`,
      url: '/onboarding/pains/paint-management.jpeg',
      alt: 'Finished card reference',
    },
  ]
}

function toEditorCard(card: ForgeCard): DeckEditorInitialCard {
  return {
    id: card.id,
    title: card.title,
    template: card.template === 'title' ? 'cover' : card.template,
    body: card.body,
    image: card.image,
    paints: [],
    videoUrl: null,
  }
}

function toEditorCards(deck: ForgeDeck): DeckEditorInitialCard[] {
  if (deck.editorCards) return deck.editorCards
  const cards = deck.cards.map(toEditorCard)
  if (cards.some((card) => card.template === 'cover')) return cards

  return [
    {
      id: `${deck.id}:cover`,
      title: deck.title,
      template: 'cover',
      body: deck.description,
      image:
        deck.gallery.find((image) => image.id === deck.heroImageId)?.url ??
        deck.gallery[0]?.url ??
        null,
      paints: [],
      videoUrl: null,
    },
    ...cards,
  ]
}

function toEditorDeckDetail(deck: ForgeDeck): GuidesV3DeckDetail {
  const heroImage =
    deck.gallery.find((image) => image.id === deck.heroImageId)?.url ??
    deck.gallery[0]?.url ??
    '/onboarding/pains/tough-choices.jpeg'
  const startingPaints = deck.editorCards?.find((card) => card.template === 'paints')?.paints ?? []

  return {
    id: deck.id,
    title: deck.title,
    category: deck.type,
    cards: deck.cards.length,
    paints: startingPaints.length,
    usedIn: 0,
    image: heroImage,
    fullImage: heroImage,
    difficulty: deck.difficulty,
    saved: true,
    isOwner: true,
    accent: '#22d3ee',
    description: deck.description,
    isPublic: deck.status === 'Public',
    ownerLabel: 'Created by you',
    steps: [],
    paintList: startingPaints.map((paint) => ({
      id: paint.id,
      name: paint.name ?? 'Unnamed Paint',
      brand: paint.brand ?? '',
      line: paint.line ?? '',
      color: paint.hex_approx ?? '#17b9c2',
      swatchImageUrl: paint.swatch_image_url,
      isOwned: paint.is_owned ?? false,
      isWishlist: false,
    })),
    createdAt: new Date().toISOString(),
  }
}

const defaultForgeDecks: ForgeDeck[] = [
  {
    id: 'palette-card',
    title: 'Palette Card',
    description: 'A compact color reference for the guide.',
    difficulty: 'Beginner',
    status: 'Draft',
    type: 'Palette',
    cards: ['Palette overview'].map(makeForgeCard),
    gallery: makeDeckGallery('palette-card'),
    heroImageId: 'palette-card-gallery-hero',
    required: true,
  },
  {
    id: 'ancient-bone',
    title: 'Ancient Bone',
    description: 'A reusable sequence for painting aged bone and sepulchral details.',
    difficulty: 'Intermediate',
    status: 'Draft',
    type: 'Steps',
    cards: ['Cover Card', 'Basecoat', 'Shade the bone', 'Drybrush'].map(
      makeForgeCard
    ),
    gallery: makeDeckGallery('ancient-bone'),
    heroImageId: 'ancient-bone-gallery-hero',
    required: true,
  },
  {
    id: 'forgotten-tomb-gold',
    title: 'Forgotten Tomb Gold',
    description: 'Warm metallics with verdigris and final edge shine.',
    difficulty: 'Intermediate',
    status: 'Draft',
    type: 'Steps',
    cards: ['Cover Card', 'Base metal', 'Verdigris wash', 'Final shine'].map(
      makeForgeCard
    ),
    gallery: makeDeckGallery('forgotten-tomb-gold'),
    heroImageId: 'forgotten-tomb-gold-gallery-hero',
    required: true,
  },
  {
    id: 'verdigris-brass-weapons',
    title: 'Verdigris Brass Weapons',
    description: 'A focused corrosion pass for brass weapon details.',
    difficulty: 'Advanced',
    status: 'Private',
    type: 'Steps',
    cards: ['Cover Card', 'Brass base', 'Green oxidation', 'Edge cleanup'].map(
      makeForgeCard
    ),
    gallery: makeDeckGallery('verdigris-brass-weapons'),
    heroImageId: 'verdigris-brass-weapons-gallery-hero',
    required: false,
  },
  {
    id: 'classic-turquoise-armour',
    title: 'Classic Turquoise Armour',
    description: 'Clean turquoise armor panels with crisp shade and highlight notes.',
    difficulty: 'Intermediate',
    status: 'Draft',
    type: 'Steps',
    cards: ['Cover Card', 'Teal base', 'Dark shade', 'Edge highlight'].map(
      makeForgeCard
    ),
    gallery: makeDeckGallery('classic-turquoise-armour'),
    heroImageId: 'classic-turquoise-armour-gallery-hero',
    required: false,
  },
]

type GuidesV3PreviewProps = {
  initialTab?: GuideTab
  initialCreate?: boolean
  initialDiscover?: DiscoverPage
  initialDiscoverQuery?: DiscoverQuery
  featureGuides?: FeatureGuideEntry[]
  initialPayload?: GuidesV3Payload
  guideFolders?: Record<GuideFolderScope, GuideFoldersSnapshot>
  tagDirectory?: TagDirectoryEntry[]
}

const noTagDirectory: TagDirectoryEntry[] = []

export default function GuidesV3Preview({
  featureGuides: initialFeatureGuides = [],
  initialTab = 'library',
  initialCreate = false,
  initialDiscover,
  initialDiscoverQuery,
  initialPayload,
  guideFolders,
  tagDirectory = noTagDirectory,
}: GuidesV3PreviewProps) {
  const [featureGuides, setFeatureGuides] = useState(initialFeatureGuides)
  // Held here, not in the tabs, so folder changes survive switching tabs.
  const myGuideFolders = useGuideFolders('mine', guideFolders?.mine ?? noGuideFolders)
  const savedGuideFolders = useGuideFolders('saved', guideFolders?.saved ?? noGuideFolders)
  // Never seed from sample content: its ids don't exist, so every sample card
  // 404s. An empty list renders the tab's empty state instead.
  const seedGuideFiles: GuideFile[] = initialPayload?.guideFiles ?? []
  const seedDecks: Deck[] = initialPayload?.decks ?? []
  const [activeTab, setActiveTab] = useState<GuideTab>(initialTab)
  const [guideFiles, setGuideFiles] = useState(seedGuideFiles)
  const [decks] = useState<Deck[]>(seedDecks)
  const [query, setQuery] = useState(initialDiscoverQuery?.search ?? '')
  const [libraryTagFilters, setLibraryTagFilters] = useState<string[]>(initialDiscoverQuery?.tags ?? [])
  const [librarySortMode, setLibrarySortMode] = useState<GuideSortMode>(initialDiscoverQuery?.sort ?? 'new-old')
  const [libraryVisibleCount, setLibraryVisibleCount] = useState(LIBRARY_PAGE_SIZE)
  const [guidesQuery, setGuidesQuery] = useState('')
  const [guidesSortMode, setGuidesSortMode] = useState<GuideSortMode>('new-old')
  const [savedQuery, setSavedQuery] = useState('')
  const [savedSortMode, setSavedSortMode] = useState<GuideSortMode>('new-old')
  const [guidesViewMode, setGuidesViewMode] = useState<GuideViewMode>('card')
  const [savedViewMode, setSavedViewMode] = useState<GuideViewMode>('card')
  const [libraryViewMode, setLibraryViewMode] = useState<GuideViewMode>('card')
  const [browseRestored, setBrowseRestored] = useState(false)
  // Once typing has stopped, record what they looked for and on which tab.
  const tabQuery = activeTab === 'library' ? query : activeTab === 'saved' ? savedQuery : guidesQuery
  useEffect(() => {
    const timer = window.setTimeout(
      () => trackSearch('guide_searched', tabQuery, { tab: activeTab }),
      1500
    )
    return () => window.clearTimeout(timer)
  }, [activeTab, tabQuery])
  useEffect(() => {
    function restore() {
      const saved = window.history.state?.guidesBrowse
      const tab = new URLSearchParams(window.location.search).get('tab')
      setActiveTab(tabFromParam(tab))
      if (saved) {
        setQuery(saved.query ?? ''); setLibraryTagFilters(saved.libraryTagFilters ?? []); setGuidesQuery(saved.guidesQuery ?? ''); setSavedQuery(saved.savedQuery ?? '')
        setLibrarySortMode(saved.librarySortMode ?? 'new-old'); setGuidesSortMode(withoutSectionSort(saved.guidesSortMode ?? 'new-old')); setSavedSortMode(withoutSectionSort(saved.savedSortMode ?? 'new-old'))
        setGuidesViewMode(saved.guidesViewMode ?? 'card'); setSavedViewMode(saved.savedViewMode ?? 'card'); setLibraryViewMode(saved.libraryViewMode ?? 'card')
        setLibraryVisibleCount(saved.libraryVisibleCount ?? LIBRARY_PAGE_SIZE)
      }
      setBrowseRestored(true)
    }
    restore()
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  useEffect(() => {
    if (!browseRestored) return
    const url = new URL(window.location.href)
    url.searchParams.set('tab', activeTab)
    if (activeTab === 'library') {
      if (query) url.searchParams.set('q', query); else url.searchParams.delete('q')
      url.searchParams.set('sort', librarySortMode)
      url.searchParams.delete('tag')
      libraryTagFilters.forEach(tag => url.searchParams.append('tag', tag))
    }
    window.history.replaceState({ ...window.history.state, guidesBrowse: { query, libraryTagFilters, guidesQuery, savedQuery, librarySortMode, guidesSortMode, savedSortMode, guidesViewMode, savedViewMode, libraryViewMode, libraryVisibleCount } }, '', url)
  }, [browseRestored, activeTab, query, libraryTagFilters, guidesQuery, savedQuery, librarySortMode, guidesSortMode, savedSortMode, guidesViewMode, savedViewMode, libraryViewMode, libraryVisibleCount])
  const [activeGuideIndex, setActiveGuideIndex] = useState<number | null>(null)
  const router = useRouter()
  const [forgeMode, setForgeMode] = useState<ForgeMode>('guide')
  const [forgeScreen, setForgeScreen] = useState<ForgeScreen | null>(null)
  const [sourceKind, setSourceKind] = useState<SourceKind>('unit')
  const [isUnitDialogOpen, setIsUnitDialogOpen] = useState(false)
  const [selectedProjectId, setSelectedProjectId] = useState(sourceProjects[0].id)
  const [selectedProjectUnitIds, setSelectedProjectUnitIds] = useState(
    () => new Set(sourceProjects[0].units.map((unit) => unit.id))
  )
  const [selectedPhotoIds, setSelectedPhotoIds] = useState(
    () => new Set(['0', '1', '2'])
  )
  const [selectedPaintIds, setSelectedPaintIds] = useState(
    () => new Set(sourcePaints.slice(0, 4).map((paint) => paint.name))
  )
  const [selectedTemplateId, setSelectedTemplateId] = useState(blankTemplates[0].id)
  const selectedTemplate =
    blankTemplates.find((template) => template.id === selectedTemplateId) ??
    blankTemplates[0]
  const [forgeDecks, setForgeDecks] = useState<ForgeDeck[]>(defaultForgeDecks)
  const [buildTab, setBuildTab] = useState<BuildTab>('details')
  const [editingDeckId, setEditingDeckId] = useState(defaultForgeDecks[1].id)
  const [editingCardId, setEditingCardId] = useState<string | null>(null)
  const [isAddCardOpen, setIsAddCardOpen] = useState(false)
  const [isEditingDeckDetails, setIsEditingDeckDetails] = useState(false)
  const [guideDeckSearch, setGuideDeckSearch] = useState('')
  const [selectedGuideDeckIds, setSelectedGuideDeckIds] = useState(
    () => new Set<string>()
  )
  const [guideName, setGuideName] = useState('')
  const [guideDescription, setGuideDescription] = useState('')
  const [guideImage, setGuideImage] = useState('/onboarding/pains/tough-choices.jpeg')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isSavingForge, startSaveTransition] = useTransition()
  const isSavingForgeRef = useRef(false)
  const hasGuideDraft = forgeMode === 'guide' && (
    selectedGuideDeckIds.size > 0 || guideName !== '' || guideDescription !== '' ||
    guideImage !== '/onboarding/pains/tough-choices.jpeg'
  )
  const hasDeckDraft = forgeMode === 'deck' && (
    forgeScreen === 'draft' || forgeScreen === 'build' || forgeScreen === 'deck-editor'
  )
  useUnsavedChanges(Boolean(forgeScreen) && (isSavingForge || hasGuideDraft || hasDeckDraft))

  useEffect(() => {
    performance.mark('v3-guides-hydrated')
  }, [])

  useEffect(() => {
    if (initialCreate) {
      setForgeMode('deck')
      setSourceKind('unit')
      setForgeDecks([defaultForgeDecks[0]])
      setEditingDeckId(defaultForgeDecks[0].id)
      setForgeScreen('source')
    }
  }, [initialCreate])

  // Browse Tags: a guide's tags are read through the directory, so an alias
  // that slipped past save still matches its canonical tag. Skill Level tags
  // also match the guide's difficulty.
  const tagLookup = buildTagLookup(tagDirectory)
  const discover = useDiscoverPage(activeTab === 'library', {
    search: query.trim(), sort: withoutSectionSort(librarySortMode) as DiscoverSort,
    tags: libraryTagFilters, offset: 0,
  }, initialDiscover, initialDiscoverQuery)

  // Anything the viewer didn't create is here because they saved it. Local
  // drafts are always their own.
  const ownGuideFiles = guideFiles.filter((guide) => guide.isOwner || guide.draft)
  const savedGuideFiles = guideFiles.filter((guide) => !guide.isOwner && !guide.draft)
  const guideMatches = (guide: GuideFile, search: string) =>
    `${guide.title} ${guide.subtitle} ${(guide.tags ?? []).join(' ')}`.toLowerCase().includes(search)
  const normalizedGuidesQuery = guidesQuery.trim().toLowerCase()
  const myGuidesSort = withoutSectionSort(guidesSortMode)
  const myGuidesItems = buildMyGuidesItems(
    ownGuideFiles.filter((guide) => guideMatches(guide, normalizedGuidesQuery)),
    decks.filter((deck) => `${deck.title} ${deck.category}`.toLowerCase().includes(normalizedGuidesQuery)),
    myGuidesSort
  )
  const myGuidesTotal = buildMyGuidesItems(ownGuideFiles, decks, myGuidesSort).length
  const normalizedSavedQuery = savedQuery.trim().toLowerCase()
  const sortedSavedGuideFiles = sortGuideFiles(
    savedGuideFiles.filter((guide) => guideMatches(guide, normalizedSavedQuery)),
    savedSortMode
  )
  const normalizedGuideDeckSearch = guideDeckSearch.trim().toLowerCase()
  const filteredCollectionDecks = decks.filter((deck) =>
    `${deck.title} ${deck.category}`.toLowerCase().includes(normalizedGuideDeckSearch)
  )
  const selectedGuideDecks = Array.from(selectedGuideDeckIds)
    .map((deckId) => decks.find((deck) => deck.id === deckId))
    .filter((deck): deck is Deck => Boolean(deck))
  const selectedProject =
    sourceProjects.find((project) => project.id === selectedProjectId) ??
    sourceProjects[0]
  const editingDeck =
    forgeDecks.find((deck) => deck.id === editingDeckId) ?? forgeDecks[0]
  const editingCard =
    editingDeck?.cards.find((card) => card.id === editingCardId) ?? null
  const forgeTitle =
    sourceKind === 'project'
      ? selectedProject.title
      : sourceKind === 'photos'
        ? 'Photo Built Guide'
        : sourceKind === 'paints'
          ? 'Paint List Guide'
          : selectedTemplate.name
  const activeGuide =
    activeGuideIndex === null ? null : featureGuides[activeGuideIndex] ?? null
  const shouldUseSharedDeckEditor =
    forgeScreen === 'build' &&
    (forgeMode === 'deck' || sourceKind === 'blank' || sourceKind === 'scratch')

  // One way to create: the guide starters (template, unit, project, photos,
  // paints or blank). Assembling existing guides happens in the guide
  // editor's + Add > Existing Guide.
  function openCreateChoice() {
    if (initialTab === 'library') {
      router.push('/guides?preview=1&tab=guides&create=1')
      return
    }
    setActiveGuideIndex(null)
    startCreate('deck')
  }

  async function startFeatureTour() {
    if (!featureGuides.length) {
      try {
        const response = await fetch('/api/guides/discover?mode=help')
        if (!response.ok) return
        const data = await response.json() as { guides: FeatureGuideEntry[] }
        setFeatureGuides(data.guides)
        setActiveGuideIndex(findVisibleFeatureGuideIndex(data.guides, null, 1) ?? 0)
      } catch { /* Help is optional; browsing remains available. */ }
      return
    }
    setActiveGuideIndex(findVisibleFeatureGuideIndex(featureGuides, null, 1) ?? 0)
  }

  function closeFeatureTour() {
    setActiveGuideIndex(null)
  }

  function showPreviousGuide() {
    setActiveGuideIndex((current) =>
      findVisibleFeatureGuideIndex(featureGuides, current, -1) ?? current ?? 0
    )
  }

  function showNextGuide() {
    setActiveGuideIndex((current) =>
      findVisibleFeatureGuideIndex(featureGuides, current, 1) ?? current ?? 0
    )
  }

  function startCreate(mode: ForgeMode) {
    setForgeMode(mode)
    if (mode === 'guide') {
      setSourceKind('unit')
      setSelectedGuideDeckIds(new Set())
      setGuideDeckSearch('')
      setGuideName('')
      setGuideDescription('')
      setGuideImage('/onboarding/pains/tough-choices.jpeg')
      setForgeScreen('guide-decks')
      return
    }

    setSourceKind('unit')
    setForgeDecks([defaultForgeDecks[0]])
    setEditingDeckId(defaultForgeDecks[0].id)
    setForgeScreen('source')
  }

  function closeForge(saved = false) {
    if (!saved && !confirmLeaveEditor()) return
    setForgeScreen(null)
    setIsUnitDialogOpen(false)
    setIsAddCardOpen(false)
    setEditingCardId(null)
    setIsEditingDeckDetails(false)
    setSaveError(null)
    setBuildTab('details')
  }

  function chooseSource(nextSource: Exclude<SourceKind, 'scratch' | 'unit'>) {
    setSourceKind(nextSource)
    setForgeScreen(nextSource)
  }

  function startFromTemplate(template: BlankTemplate) {
    void capturePostHog('guide_template_used', {
      template_id: template.id,
      template_name: template.name,
    })
    setForgeMode('deck')
    setSourceKind('blank')
    setSelectedTemplateId(template.id)
    const deckId = 'draft-deck-blank'
    const cards: ForgeCard[] = [makeTemplateCard('title', [])]
    template.sequence.forEach((step) => {
      cards.push(makeTemplateCard(step.template, cards))
    })
    const baseDecks: ForgeDeck[] = [
      {
        id: deckId,
        title: template.name,
        description: template.description,
        difficulty: 'Beginner',
        status: 'Draft',
        type: 'Steps',
        cards,
        gallery: makeDeckGallery(deckId),
        heroImageId: `${deckId}-gallery-hero`,
        required: true,
      },
    ]

    setForgeDecks(baseDecks)
    setEditingDeckId(baseDecks[0].id)
    setBuildTab('details')
    setForgeScreen('build')
  }

  function startBlankDeck() {
    setForgeMode('deck')
    setSourceKind('scratch')
    const deckId = 'draft-deck-scratch'
    const baseDecks: ForgeDeck[] = [
      {
        id: deckId,
        title: 'New Guide',
        description: 'A guide built entirely from scratch.',
        difficulty: 'Beginner',
        status: 'Draft',
        type: 'Steps',
        cards: [makeTemplateCard('title', [])],
        gallery: makeDeckGallery(deckId),
        heroImageId: `${deckId}-gallery-hero`,
        required: true,
      },
    ]

    setForgeDecks(baseDecks)
    setEditingDeckId(baseDecks[0].id)
    setBuildTab('details')
    setForgeScreen('build')
  }

  function startFromUnit(draft: UnitGuideDraft, unitId: string) {
    void capturePostHog('guide_from_unit_used', { card_count: draft.cards.length })
    setForgeMode('deck')
    setSourceKind('unit')
    const deckId = `draft-deck-unit-${unitId}`
    const baseDecks: ForgeDeck[] = [
      {
        id: deckId,
        title: draft.title,
        description: draft.description,
        difficulty: 'Beginner',
        status: 'Draft',
        type: 'Image + Steps',
        cards: [],
        editorCards: draft.cards,
        gallery: draft.coverImage ? [{ id: `${deckId}-cover`, url: draft.coverImage, alt: draft.title }] : [],
        heroImageId: `${deckId}-cover`,
        required: true,
      },
    ]

    setForgeDecks(baseDecks)
    setEditingDeckId(baseDecks[0].id)
    setBuildTab('details')
    setIsUnitDialogOpen(false)
    setForgeScreen('build')
  }

  function continueToDraft() {
    setForgeMode('deck')
    const deckTitle =
      sourceKind === 'project'
        ? `${selectedProject.title} Guide`
        : sourceKind === 'photos'
          ? 'Photo Sequence Guide'
          : 'Paint List Guide'
    const cards: ForgeCard[] = [
      'Title Card',
      'Theme Card',
      'Card 01 - Basecoat',
      'Card 02 - Finish',
    ].map(makeForgeCard)
    const baseDecks: ForgeDeck[] = [
      {
        id: `draft-deck-${sourceKind}`,
        title: deckTitle,
        description: `A working guide built from ${sourceKind} source material.`,
        difficulty: 'Intermediate',
        status: 'Draft',
        type: sourceKind === 'photos' ? 'Image + Steps' : 'Steps',
        cards,
        gallery: makeDeckGallery(`draft-deck-${sourceKind}`),
        heroImageId: `draft-deck-${sourceKind}-gallery-hero`,
        required: true,
      },
    ]

    setForgeDecks(baseDecks)
    setEditingDeckId(baseDecks[0].id)
    setForgeScreen('draft')
  }

  function continueToBuild() {
    setBuildTab('details')
    setForgeScreen('build')
  }

  function backFromBuild() {
    if (!confirmLeaveEditor()) return
    if (sourceKind === 'scratch' || sourceKind === 'unit') {
      setForgeScreen('source')
      return
    }
    if (sourceKind === 'blank') {
      setForgeScreen('blank')
      return
    }
    setForgeScreen('draft')
  }

  function resetDeckForge() {
    setForgeDecks([defaultForgeDecks[0]])
    setEditingDeckId(defaultForgeDecks[0].id)
    setSourceKind('unit')
    setSelectedTemplateId(blankTemplates[0].id)
  }

  function saveForgeToHome() {
    if (isSavingForge || isSavingForgeRef.current) return

    if (forgeMode === 'deck') {
      saveDeckEditorPayload({
        title: editingDeck.title,
        description: editingDeck.description,
        difficulty: editingDeck.difficulty,
        status: editingDeck.status,
        heroImage:
          editingDeck.gallery.find((image) => image.id === editingDeck.heroImageId)?.url ??
          editingDeck.gallery[0]?.url ??
          null,
        heroFocalX: 50,
        heroFocalY: 50,
        inventoryNotes: '',
        expertTips: '',
        cards: toEditorCards(editingDeck),
      })
      return
    } else {
      saveGuideForgePayload()
    }
  }

  function saveGuideForgePayload() {
    if (isSavingForge || isSavingForgeRef.current) return
    if (!selectedGuideDecks.length) {
      setSaveError('Choose at least one guide to include.')
      return
    }

    const guideDeckTotal = selectedGuideDecks.length
    const cardTotal = selectedGuideDecks.reduce((sum, deck) => sum + deck.cards, 0)
    const guideName_ = guideName.trim() || 'New Guide'
    const guideDescription_ =
      guideDescription.trim() ||
      'A custom guide assembled from guides in your collection.'
    const guideDeckIds = selectedGuideDecks.map((deck) => deck.id)
    const inferredDifficulty =
      cardTotal >= 12 ? 'Advanced' : cardTotal >= 6 ? 'Intermediate' : 'Beginner'

    isSavingForgeRef.current = true
    setSaveError(null)
    startSaveTransition(async () => {
      try {
        const savedGuide = await createGuideFromDecks({
          title: guideName_,
          description: guideDescription_,
          image: guideImage,
          deckIds: guideDeckIds,
          difficulty: inferredDifficulty,
        })

        const savedGuideFile: GuideFile = {
          id: savedGuide.id,
          title: guideName_,
          subtitle: guideDescription_,
          image: guideImage,
          decks: guideDeckTotal,
          cards: cardTotal,
          difficulty: inferredDifficulty,
          level: cardTotal > 5 ? 'Intermediate' : 'Beginner',
          ownedPercent: 0,
          palette: selectedGuideDecks.length
            ? selectedGuideDecks.slice(0, 5).map((deck) => deck.accent)
            : ['#d8bd83', '#d29631', '#17b9c2', '#7a5d37', '#111417'],
          deckId: guideDeckIds[0],
          deckIds: guideDeckIds,
          isOwner: true,
          likeCount: 0,
          saveCount: 0,
          viewerHasLiked: false,
          viewerHasSaved: false,
          createdAt: new Date().toISOString(),
        }

        setGuideFiles((current) => [
          savedGuideFile,
          ...current.filter((guide) => guide.id !== savedGuideFile.id && !guide.draft),
        ])
        setActiveTab('guides')
        closeForge(true)
      } catch (error) {
        setSaveError(
          error instanceof Error ? error.message : 'Could not save guide.'
        )
      } finally {
        isSavingForgeRef.current = false
      }
    })
  }

  function saveDeckEditorPayload(payload: DeckEditorSavePayload) {
    if (isSavingForge || isSavingForgeRef.current) return

    isSavingForgeRef.current = true
    setSaveError(null)
    startSaveTransition(async () => {
      try {
        const savedDeck = await createDeckFromForge({
          title: payload.title,
          description: payload.description,
          status: payload.status,
          difficulty: payload.difficulty,
          image: payload.heroImage,
          cards: payload.cards.map((card) => ({
            title: card.title,
            template: card.template === 'cover' ? 'title' : card.template,
            body: card.body,
            image: card.image,
            videoUrl: card.videoUrl,
            paintAlignment: card.paintAlignment ?? 'left',
            paintVerticalAlignment: card.paintVerticalAlignment ?? 'top',
            subtitle: card.subtitle ?? null,
            workflowStep: card.workflowStep ?? null,
            paints: card.paints?.map((paint) => ({
              id: paint.id,
              ratio_text: paint.ratio_text ?? null,
            })),
          })),
        })

        // What was built becomes the guide's own cards; open it in the
        // guide editor, where everything else (nesting guides, Index and
        // Cover cards) is available.
        const { guideId } = await upgradeDeckToGuide(savedDeck.id, visibilityFromStatus(payload.status))
        resetDeckForge()
        closeForge(true)
        completeEditorExit(() => router.push(`/guides/${guideId}?preview=1&edit=1&editorTab=decks`))
      } catch (error) {
        setSaveError(
          error instanceof Error ? error.message : 'Could not save guide.'
        )
      } finally {
        isSavingForgeRef.current = false
      }
    })
  }

  function editDraftDeck(deck: Deck) {
    if (!deck.draft) return
    setForgeMode('deck')
    setForgeDecks([deck.draft])
    setEditingDeckId(deck.draft.id)
    setBuildTab('details')
    setForgeScreen('build')
    setActiveTab('guides')
  }

  function editDraftGuide(guide: GuideFile) {
    if (!guide.draft) return
    setForgeMode('guide')
    setSelectedGuideDeckIds(new Set(guide.draft.deckIds))
    setGuideDeckSearch('')
    setGuideName(guide.draft.name)
    setGuideDescription(guide.draft.description)
    setGuideImage(guide.draft.image)
    setSaveError(null)
    setForgeScreen('guide-compose')
  }

  function addCardToDeck(cardType: CardTemplate) {
    setForgeDecks((current) =>
      current.map((deck) =>
        deck.id === editingDeck.id
          ? {
              ...deck,
              cards: [
                ...deck.cards,
                makeTemplateCard(cardType, deck.cards),
              ],
            }
          : deck
      )
    )
    setIsAddCardOpen(false)
  }

  function updateEditingDeck(patch: Partial<ForgeDeck>) {
    setForgeDecks((current) =>
      current.map((deck) =>
        deck.id === editingDeck.id ? { ...deck, ...patch } : deck
      )
    )
  }

  function updateEditingCard(cardId: string, patch: Partial<ForgeCard>) {
    setForgeDecks((current) =>
      current.map((deck) =>
        deck.id === editingDeck.id
          ? {
              ...deck,
              cards: deck.cards.map((card) =>
                card.id === cardId ? { ...card, ...patch } : card
              ),
            }
          : deck
      )
    )
  }

  function deleteEditingCard(cardId: string) {
    setForgeDecks((current) =>
      current.map((deck) =>
        deck.id === editingDeck.id
          ? {
              ...deck,
              cards: deck.cards.filter((card) => card.id !== cardId),
            }
          : deck
      )
    )
    setEditingCardId(null)
  }

  function reorderEditingCard(cardId: string, targetIndex: number) {
    setForgeDecks((current) =>
      current.map((deck) => {
        if (deck.id !== editingDeck.id) return deck
        const currentIndex = deck.cards.findIndex((card) => card.id === cardId)

        if (
          currentIndex < 0 ||
          targetIndex < 0 ||
          targetIndex > deck.cards.length ||
          currentIndex === targetIndex
        ) {
          return deck
        }

        const cards = [...deck.cards]
        const [movedCard] = cards.splice(currentIndex, 1)
        const adjustedTargetIndex =
          currentIndex < targetIndex ? targetIndex - 1 : targetIndex
        cards.splice(adjustedTargetIndex, 0, movedCard)
        return { ...deck, cards }
      })
    )
  }

  function addDeckToDraft() {
    const nextDeck: ForgeDeck = {
      id: `added-deck-${Date.now()}`,
      title: 'New Optional Section',
      description: 'A new optional section.',
      difficulty: 'Beginner',
      status: 'Draft',
      type: 'Steps',
      cards: ['Title Card'].map(makeForgeCard),
      gallery: makeDeckGallery('added-deck'),
      heroImageId: 'added-deck-gallery-hero',
      required: false,
    }
    setForgeDecks((current) => [...current, nextDeck])
    setEditingDeckId(nextDeck.id)
  }

  function toggleGuideDeck(deckId: string) {
    setSelectedGuideDeckIds((current) => {
      const next = new Set(current)
      if (next.has(deckId)) {
        next.delete(deckId)
      } else {
        next.add(deckId)
      }
      return next
    })
  }

  function moveGuideDeck(deckId: string, direction: -1 | 1) {
    const currentIndex = selectedGuideDecks.findIndex((deck) => deck.id === deckId)
    const nextIndex = currentIndex + direction
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= selectedGuideDecks.length) {
      return
    }

    const reordered = [...selectedGuideDecks]
    const [movedDeck] = reordered.splice(currentIndex, 1)
    reordered.splice(nextIndex, 0, movedDeck)
    setSelectedGuideDeckIds(new Set(reordered.map((deck) => deck.id)))
  }

  function continueToGuideCompose() {
    // Only auto-fill name/description/image the first time through (i.e.
    // when starting a brand-new guide) - otherwise returning to this screen
    // to add/remove a deck from an already-named guide (new or persisted)
    // would silently clobber the user's own title and description.
    if (!guideName.trim()) {
      const firstDeck = selectedGuideDecks[0]
      setGuideName(firstDeck ? `${firstDeck.title} Guide` : 'New Guide')
      setGuideDescription(
        firstDeck
          ? `A custom guide built from ${selectedGuideDecks.length} saved decks.`
          : ''
      )
      setGuideImage(firstDeck?.image ?? '/onboarding/pains/tough-choices.jpeg')
    }
    setForgeScreen('guide-compose')
  }

  if (forgeScreen) {
    return (
      <ForgeShell
        onBack={() => {
          if (forgeScreen === 'guide-decks') closeForge()
          else if (forgeScreen === 'guide-compose') setForgeScreen('guide-decks')
          else if (forgeScreen === 'source') closeForge()
          else if (forgeScreen === 'draft') {
            setForgeScreen(sourceKind === 'scratch' || sourceKind === 'unit' ? 'source' : sourceKind)
          } else if (forgeScreen === 'build') {
            backFromBuild()
          } else if (forgeScreen === 'deck-editor') {
            setForgeScreen('build')
          } else setForgeScreen('source')
        }}
        onClose={() => closeForge()}
        title={getForgeScreenTitle(forgeScreen, forgeMode)}
      >
        <V3PerfIndicator surface="guide-forge" detail={forgeScreen} />
        {forgeScreen === 'guide-decks' ? (
          <GuideDeckPickerScreen
            decks={filteredCollectionDecks}
            query={guideDeckSearch}
            selectedDeckIds={selectedGuideDeckIds}
            selectedDecks={selectedGuideDecks}
            onContinue={continueToGuideCompose}
            onQueryChange={setGuideDeckSearch}
            onToggleDeck={toggleGuideDeck}
          />
        ) : null}
        {forgeScreen === 'guide-compose' ? (
          <GuideComposeScreen
            description={guideDescription}
            image={guideImage}
            isSaving={isSavingForge}
            name={guideName}
            selectedDecks={selectedGuideDecks}
            onDescriptionChange={setGuideDescription}
            onImageChange={setGuideImage}
            onManageDecks={() => setForgeScreen('guide-decks')}
            onMoveDeck={moveGuideDeck}
            onNameChange={setGuideName}
            onSave={saveForgeToHome}
            saveError={saveError}
          />
        ) : null}
        {forgeScreen === 'source' ? (
          <SourcePicker
            onChooseSource={(source) => {
              if (source === 'scratch') {
                startBlankDeck()
                return
              }
              if (source === 'unit') {
                setIsUnitDialogOpen(true)
                return
              }
              chooseSource(source)
            }}
          />
        ) : null}
        {forgeScreen === 'source' && isUnitDialogOpen ? (
          <UnitSourceDialog
            onBuild={startFromUnit}
            onClose={() => setIsUnitDialogOpen(false)}
          />
        ) : null}
        {forgeScreen === 'project' ? (
          <ProjectSourceScreen
            selectedProject={selectedProject}
            selectedProjectId={selectedProjectId}
            selectedProjectUnitIds={selectedProjectUnitIds}
            onProjectChange={(projectId) => {
              const project =
                sourceProjects.find((item) => item.id === projectId) ??
                sourceProjects[0]
              setSelectedProjectId(project.id)
              setSelectedProjectUnitIds(new Set(project.units.map((unit) => unit.id)))
            }}
            onUnitToggle={(unitId) => {
              setSelectedProjectUnitIds((current) => {
                const next = new Set(current)
                if (next.has(unitId)) next.delete(unitId)
                else next.add(unitId)
                return next
              })
            }}
            onContinue={continueToDraft}
          />
        ) : null}
        {forgeScreen === 'photos' ? (
          <PhotoSourceScreen
            selectedPhotoIds={selectedPhotoIds}
            onPhotoToggle={(photoId) => {
              setSelectedPhotoIds((current) => {
                const next = new Set(current)
                if (next.has(photoId)) next.delete(photoId)
                else next.add(photoId)
                return next
              })
            }}
            onContinue={continueToDraft}
          />
        ) : null}
        {forgeScreen === 'paints' ? (
          <PaintSourceScreen
            selectedPaintIds={selectedPaintIds}
            onPaintToggle={(paintId) => {
              setSelectedPaintIds((current) => {
                const next = new Set(current)
                if (next.has(paintId)) next.delete(paintId)
                else next.add(paintId)
                return next
              })
            }}
            onContinue={continueToDraft}
          />
        ) : null}
        {forgeScreen === 'blank' ? (
          <BlankSourceScreen onSelectTemplate={startFromTemplate} />
        ) : null}
        {forgeScreen === 'draft' ? (
          <DraftReviewScreen
            decks={forgeDecks}
            title={editingDeck?.title ?? forgeTitle}
            onAddDeck={addDeckToDraft}
            onContinue={continueToBuild}
          />
        ) : null}
        {shouldUseSharedDeckEditor ? (
          <DeckEditorClient
            key={editingDeck.id}
            backHref="/guides?preview=1"
            deck={toEditorDeckDetail(editingDeck)}
            featureGuides={featureGuides}
            initialCards={toEditorCards(editingDeck)}
            initialStatus={editingDeck.status}
            isSaving={isSavingForge}
            onBack={backFromBuild}
            onSaveDraft={saveDeckEditorPayload}
            saveError={saveError}
            saveLabel="Save"
          />
        ) : null}
        {forgeScreen === 'build' && !shouldUseSharedDeckEditor ? (
          <GuideBuildScreen
            buildTab={buildTab}
            deck={editingDeck}
            isEditingDetails={isEditingDeckDetails}
            onAddCard={() => setIsAddCardOpen(true)}
            onBack={backFromBuild}
            onBuildTabChange={setBuildTab}
            onCardEdit={setEditingCardId}
            onDetailsEditToggle={() =>
              setIsEditingDeckDetails((current) => !current)
            }
            onHelp={startFeatureTour}
            isSaving={isSavingForge}
            onReorderCard={reorderEditingCard}
            onSave={saveForgeToHome}
            onUpdateDeck={updateEditingDeck}
            saveError={saveError}
          />
        ) : null}
        {forgeScreen === 'deck-editor' ? (
          <DeckEditorScreen
            deck={editingDeck}
            onAddCard={() => setIsAddCardOpen(true)}
            onCardEdit={setEditingCardId}
            isSaving={isSavingForge}
            onReorderCard={reorderEditingCard}
            onSave={saveForgeToHome}
            saveError={saveError}
          />
        ) : null}

        {isAddCardOpen ? (
          <AddCardSheet
            onClose={() => setIsAddCardOpen(false)}
            onAddCard={addCardToDeck}
          />
        ) : null}
        {editingCard ? (
          <EditCardSheet
            card={editingCard}
            onChange={(patch) => updateEditingCard(editingCard.id, patch)}
            onClose={() => setEditingCardId(null)}
            onDelete={() => deleteEditingCard(editingCard.id)}
          />
        ) : null}
      </ForgeShell>
    )
  }

  return (
    <main
      className={styles.guidesSilver}
      data-v3-guides-indicator="root"
      data-v3-guides-source={initialPayload || initialDiscover ? 'live' : 'fallback'}
    >
      <V3PerfIndicator surface="guides" detail={activeTab} />
      <div
        className="mx-auto flex w-full max-w-md flex-col gap-3 px-3 pb-28 pt-6"
        data-v3-guides-indicator="content"
      >
        <TopNav
          isHelpOpen={activeGuide !== null}
          onCreate={openCreateChoice}
          onHelpToggle={startFeatureTour}
        />

        <Tabs activeTab={activeTab} onTabChange={tab => {
          if (tab === activeTab) return
          const url = new URL(window.location.href)
          url.searchParams.set('tab', tab)
          url.searchParams.delete('create')
          router.push(`${url.pathname}${url.search}`)
        }} />

        {activeTab === 'guides' ? (
          <MyGuidesTab
            items={myGuidesItems}
            total={myGuidesTotal}
            onCreate={openCreateChoice}
            onOpenDraft={editDraftGuide}
            onEditDraftDeck={editDraftDeck}
            folders={myGuideFolders}
            query={guidesQuery}
            onQueryChange={setGuidesQuery}
            sortMode={myGuidesSort}
            onSortChange={setGuidesSortMode}
            viewMode={guidesViewMode}
            onViewModeChange={setGuidesViewMode}
          />
        ) : null}
        {activeTab === 'saved' ? (
          <SavedTab
            guideFiles={sortedSavedGuideFiles}
            total={savedGuideFiles.length}
            onOpenDraft={editDraftGuide}
            folders={savedGuideFolders}
            query={savedQuery}
            onQueryChange={setSavedQuery}
            sortMode={savedSortMode}
            onSortChange={setSavedSortMode}
            viewMode={savedViewMode}
            onViewModeChange={setSavedViewMode}
          />
        ) : null}
        {activeTab === 'library' ? (
          <div aria-busy={discover.busy} className="grid gap-3">
          {discover.busy ? <p role="status">Loading guides…</p> : null}
          {discover.error ? <p role="alert">{discover.error} <button type="button" onClick={discover.retry}>Try again</button></p> : null}
          <LibraryTab
            tagSections={[]}
            tagGuideTags={[]}
            tagLookup={tagLookup}
            renderTags={close => <DiscoverTagsPanel search={query} applied={libraryTagFilters} onApply={tags => {
              setLibraryTagFilters(tags)
              setLibraryVisibleCount(LIBRARY_PAGE_SIZE)
              close()
            }} />}
            tagFilters={libraryTagFilters}
            onTagFiltersChange={(tags) => {
              setLibraryTagFilters(tags)
              setLibraryVisibleCount(LIBRARY_PAGE_SIZE)
            }}
            query={query}
            onQueryChange={(value) => {
              setQuery(value)
              setLibraryVisibleCount(LIBRARY_PAGE_SIZE)
            }}
            guides={discover.guides}
            hasMore={discover.hasMore && !discover.busy}
            onLoadMore={() => { void discover.loadMore() }}
            viewMode={libraryViewMode}
            onViewModeChange={setLibraryViewMode}
            sortMode={librarySortMode}
            onSortChange={(mode) => {
              setLibrarySortMode(mode)
              setLibraryVisibleCount(LIBRARY_PAGE_SIZE)
            }}
          />
          </div>
        ) : null}
      </div>


      {activeGuide !== null && activeGuideIndex !== null ? (
        <FeatureGuideTour
          activeIndex={activeGuideIndex}
          guide={activeGuide}
          guides={featureGuides}
          onClose={closeFeatureTour}
          onNext={showNextGuide}
          onPrevious={showPreviousGuide}
          totalGuides={featureGuides.length}
        />
      ) : null}
    </main>
  )
}

function getForgeScreenTitle(screen: ForgeScreen, mode: ForgeMode) {
  if (screen === 'guide-decks') return 'Create Guide'
  if (screen === 'guide-compose') return 'Guide Details'
  if (screen === 'source') return 'Create Guide'
  if (screen === 'project') return 'Choose Source Project'
  if (screen === 'photos') return 'Build From Photos'
  if (screen === 'paints') return 'Build From Paints'
  if (screen === 'blank') return 'Choose a Template'
  if (screen === 'draft') return 'Guide Draft'
  if (screen === 'build') return 'Guide Details'
  return mode === 'deck' ? 'Edit Guide' : 'Guide Editor'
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
    <header data-v3-guides-indicator="app-header">
      <AppHamburgerMenu
        data-v3-guides-indicator="menu-control"
        aria-label="Open guides menu"
      />

      <h1
        data-v3-guides-indicator="app-title"
        data-feature-guide-target="guides.page"
      >
        Guides
      </h1>

      <div data-v3-guides-indicator="app-header-actions">
        <button
          type="button"
          aria-expanded={isHelpOpen}
          aria-controls="guides-help"
          aria-label="About guides"
          onClick={onHelpToggle}
          data-feature-guide-target="guides.help"
          data-feature-guide-launcher-button="true"
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" aria-hidden="true">
            <path d="M9.6 9a2.6 2.6 0 0 1 4.95 1.15c0 1.75-1.55 2.25-2.25 3.3-.22.33-.3.68-.3 1.05" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" />
            <path d="M12 18h.01" stroke="currentColor" strokeLinecap="round" strokeWidth="2.6" />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Create guide"
          onClick={onCreate}
          data-feature-guide-target="guides.create_button"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
          </svg>
        </button>
      </div>
    </header>
  )
}

function ForgeShell({
  children,
  onBack,
  onClose,
  title,
}: {
  children: ReactNode
  onBack: () => void
  onClose: () => void
  title: string
}) {
  return (
    <main
      className={styles.guidesSilver}
      data-v3-guides-indicator="forge-root"
    >
      <div
        className="mx-auto flex w-full max-w-md flex-col gap-4 px-3 pb-28 pt-7"
        data-v3-guides-indicator="forge-content"
      >
        <header
          className="flex items-center justify-between gap-3"
          data-v3-guides-indicator="forge-header"
        >
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.06] text-white/70"
          >
            &lt;
          </button>
          <h1 className="min-w-0 flex-1 truncate text-center text-xl font-black">
            {title}
          </h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close forge"
            className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.06] text-white/70"
          >
            x
          </button>
        </header>
        {children}
      </div>
    </main>
  )
}

function GuideDeckPickerScreen({
  decks,
  onContinue,
  onQueryChange,
  onToggleDeck,
  query,
  selectedDeckIds,
  selectedDecks,
}: {
  decks: Deck[]
  onContinue: () => void
  onQueryChange: (query: string) => void
  onToggleDeck: (deckId: string) => void
  query: string
  selectedDeckIds: Set<string>
  selectedDecks: Deck[]
}) {
  return (
    <section className="grid gap-4">
      <section className="rounded-[10px] border border-white/10 bg-[#111821] p-4">
        <span className="block text-sm font-black text-[color:var(--og-text-primary)]">
          Add decks from your collection
        </span>
        <span className="mt-2 block text-xs font-semibold leading-5 text-[color:var(--og-text-muted)]">
          Guides are folders for decks. Search your saved deck library, add the
          pieces you want, then order and name the guide.
        </span>
      </section>

      <SearchInput
        placeholder="Search your guides..."
        value={query}
        onChange={onQueryChange}
      />

      <section className="overflow-hidden rounded-[10px] border border-white/10 bg-[#111821]">
        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="text-[10px] font-black uppercase tracking-[0.2em]">
            Your Guides
          </h2>
          <span className="text-[10px] font-black text-[color:var(--og-brass-700)]">
            {selectedDecks.length} selected
          </span>
        </div>
        <div className="divide-y divide-white/[0.06]">
          {decks.map((deck) => (
            <GuideDeckSelectRow
              key={deck.id}
              deck={deck}
              selected={selectedDeckIds.has(deck.id)}
              onToggle={() => onToggleDeck(deck.id)}
            />
          ))}
        </div>
      </section>

      {selectedDecks.length ? (
        <section
          className="rounded-[10px] border p-3"
          style={{
            borderColor: 'color-mix(in srgb, var(--og-brass-700) 42%, var(--og-border-subtle))',
            backgroundColor: 'color-mix(in srgb, var(--og-paper-50) 38%, var(--og-surface-primary))',
          }}
        >
          <span className="block text-[10px] font-black uppercase tracking-[0.18em] text-[color:var(--og-brass-700)]">
            Current Guide
          </span>
          <div className="mt-3 flex flex-wrap gap-2">
            {selectedDecks.map((deck) => (
              <button
                key={deck.id}
                type="button"
                onClick={() => onToggleDeck(deck.id)}
                className="rounded-full border px-3 py-1.5 text-[10px] font-black"
                style={{
                  borderColor: 'color-mix(in srgb, var(--og-ink-950) 24%, var(--og-border-subtle))',
                  backgroundColor: 'var(--og-surface-primary)',
                  color: 'var(--og-text-secondary)',
                }}
              >
                {deck.title} x
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <button
        type="button"
        onClick={onContinue}
        disabled={!selectedDecks.length}
        data-v3-guides-indicator="primary-button"
        className="tap-press h-12 rounded-[10px] text-sm font-black transition"
      >
        Continue to Guide Details
      </button>
    </section>
  )
}

function GuideDeckSelectRow({
  deck,
  onToggle,
  selected,
}: {
  deck: Deck
  onToggle: () => void
  selected: boolean
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="grid w-full grid-cols-[52px_1fr_auto] items-center gap-3 px-4 py-3 text-left transition hover:bg-white/[0.035]"
    >
      <span className="relative h-12 w-12 overflow-hidden rounded-[8px] bg-black">
        <Image unoptimized src={deck.image} alt="" fill sizes="48px" className="object-cover" />
        <span
          className="absolute inset-x-0 bottom-0 h-1"
          style={{ backgroundColor: deck.accent }}
        />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-black text-[color:var(--og-text-primary)]">
          {deck.title}
        </span>
        <span className="mt-1 block text-[10px] font-semibold text-[color:var(--og-text-muted)]">
          {deck.category} - {deck.cards} cards - {deck.paints} paints
        </span>
      </span>
      <span
        className="grid h-8 w-8 place-items-center rounded-full border text-sm font-black"
        style={
          selected
            ? {
                borderColor: 'color-mix(in srgb, var(--og-brass-500) 72%, var(--og-walnut-700))',
                backgroundColor: 'var(--og-brass-500)',
                color: 'var(--og-ink-950)',
              }
            : {
                borderColor: 'var(--og-border-subtle)',
                backgroundColor: 'var(--og-surface-primary)',
                color: 'var(--og-text-muted)',
              }
        }
      >
        {selected ? <CheckIcon /> : '+'}
      </span>
    </button>
  )
}

function GuideComposeScreen({
  description,
  image,
  isSaving,
  name,
  onDescriptionChange,
  onImageChange,
  onManageDecks,
  onMoveDeck,
  onNameChange,
  onSave,
  saveError,
  selectedDecks,
}: {
  description: string
  image: string
  isSaving: boolean
  name: string
  onDescriptionChange: (description: string) => void
  onImageChange: (image: string) => void
  onManageDecks: () => void
  onMoveDeck: (deckId: string, direction: -1 | 1) => void
  onNameChange: (name: string) => void
  onSave: () => void
  saveError: string | null
  selectedDecks: Deck[]
}) {
  const cardTotal = selectedDecks.reduce((sum, deck) => sum + deck.cards, 0)

  return (
    <section className="grid gap-4">
      <section className="overflow-hidden rounded-[12px] border border-white/10 bg-[#111821]">
        <div className="relative h-40 bg-black">
          <Image unoptimized
            src={image}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, 448px"
            className="object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/5 to-black/82" />
          <div className="absolute inset-x-0 bottom-0 p-4">
            <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-[color:var(--og-brass-500)]">
              Guide Draft
            </span>
            <h2 className="mt-1 line-clamp-2 text-2xl font-black" style={{ color: '#fff' }}>
              {name || 'New Guide'}
            </h2>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 p-3 text-center text-[10px] font-black text-[color:var(--og-text-muted)]">
          <span>{selectedDecks.length} decks</span>
          <span>{cardTotal} cards</span>
          <span>Draft</span>
        </div>
      </section>

      <section className="grid gap-3 rounded-[10px] border border-white/10 bg-[#111821] p-4">
        <label className="grid gap-2">
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[color:var(--og-text-muted)]">
            Guide Name
          </span>
          <input
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
            className="h-11 rounded-[8px] border px-3 text-sm font-black outline-none"
            style={{
              borderColor: 'color-mix(in srgb, var(--og-brass-700) 42%, var(--og-border-subtle))',
              backgroundColor: 'color-mix(in srgb, var(--og-paper-50) 38%, var(--og-surface-primary))',
              color: 'var(--og-text-primary)',
            }}
          />
        </label>
        <label className="grid gap-2">
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[color:var(--og-text-muted)]">
            Description
          </span>
          <textarea
            value={description}
            onChange={(event) => onDescriptionChange(event.target.value)}
            rows={3}
            className="resize-none rounded-[8px] border px-3 py-3 text-sm font-semibold leading-5 outline-none"
            style={{
              borderColor: 'color-mix(in srgb, var(--og-brass-700) 42%, var(--og-border-subtle))',
              backgroundColor: 'color-mix(in srgb, var(--og-paper-50) 38%, var(--og-surface-primary))',
              color: 'var(--og-text-primary)',
            }}
          />
        </label>
      </section>

      <section className="rounded-[10px] border border-white/10 bg-[#111821] p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em]">
            Cover Image
          </h3>
          <span className="text-[10px] font-black text-[color:var(--og-text-muted)]">
            From selected decks
          </span>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {selectedDecks.map((deck) => (
            <button
              key={deck.id}
              type="button"
              onClick={() => onImageChange(deck.image)}
              className="relative aspect-square overflow-hidden rounded-[8px] border bg-black"
              style={{
                borderColor:
                  image === deck.image
                    ? 'var(--og-brass-500)'
                    : 'var(--og-border-subtle)',
              }}
            >
              <Image unoptimized src={deck.image} alt="" fill sizes="25vw" className="object-cover" />
            </button>
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-[10px] border border-white/10 bg-[#111821]">
        <div className="flex items-center justify-between px-4 py-3">
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em]">
            Guide Order
          </h3>
          <button
            type="button"
            onClick={onManageDecks}
            className="text-[10px] font-black uppercase tracking-[0.14em] text-[color:var(--og-brass-700)] underline-offset-2 hover:underline"
          >
            Add / Remove Guides
          </button>
        </div>
        <div className="divide-y divide-white/[0.06]">
          {selectedDecks.map((deck, index) => (
            <div
              key={deck.id}
              className="grid grid-cols-[auto_48px_1fr_auto] items-center gap-3 px-4 py-3"
            >
              <span className="text-[10px] font-black text-[color:var(--og-text-muted)]">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="relative h-12 w-12 overflow-hidden rounded-[8px] bg-black">
                <Image unoptimized src={deck.image} alt="" fill sizes="48px" className="object-cover" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-black text-[color:var(--og-text-primary)]">
                  {deck.title}
                </span>
                <span className="mt-1 block text-[10px] font-semibold text-[color:var(--og-text-muted)]">
                  {deck.cards} cards
                </span>
              </span>
              <span className="grid grid-cols-2 overflow-hidden rounded-full border border-white/10">
                <button
                  type="button"
                  onClick={() => onMoveDeck(deck.id, -1)}
                  disabled={index === 0}
                  className="grid h-8 w-8 place-items-center text-xs font-black text-[color:var(--og-text-primary)] disabled:text-[color:var(--og-text-muted)] disabled:opacity-45"
                >
                  up
                </button>
                <button
                  type="button"
                  onClick={() => onMoveDeck(deck.id, 1)}
                  disabled={index === selectedDecks.length - 1}
                  className="grid h-8 w-8 place-items-center border-l border-white/10 text-xs font-black text-[color:var(--og-text-primary)] disabled:text-[color:var(--og-text-muted)] disabled:opacity-45"
                >
                  dn
                </button>
              </span>
            </div>
          ))}
        </div>
      </section>

      <PrimaryButton onClick={onSave} disabled={isSaving}>
        {isSaving ? 'Saving...' : 'Save Guide'}
      </PrimaryButton>
      {saveError ? (
        <p className="text-center text-xs font-bold text-red-300">{saveError}</p>
      ) : null}
    </section>
  )
}

const sourceChoices: {
  id: SourceKind
  title: string
  body: string
  disabled?: boolean
}[] = [
  {
    id: 'blank',
    title: 'From Template',
    body: 'Start from a proven card structure.',
  },
  {
    id: 'unit',
    title: 'From Unit',
    body: "Start from a unit's photos, paints, notes and progress.",
  },
  {
    id: 'project',
    title: 'From Project',
    body: 'Build a guide from units and shared palette.',
    disabled: true,
  },
  {
    id: 'photos',
    title: 'From Photos',
    body: 'Upload progress photos and let the app arrange them.',
    disabled: true,
  },
  {
    id: 'paints',
    title: 'From Paint List',
    body: 'Start with paints and build steps around them.',
    disabled: true,
  },
  {
    id: 'scratch',
    title: 'From Blank',
    body: 'Start with an empty guide and build everything yourself.',
  },
]

function SourcePicker({
  onChooseSource,
}: {
  onChooseSource: (source: SourceKind) => void
}) {
  return (
    <section className="grid gap-3">
      <p className="text-sm font-semibold leading-6 text-white/48">
        Start a guide from existing data or begin from scratch.
      </p>
      {sourceChoices.map(({ id, title, body, disabled }) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          aria-disabled={disabled}
          onClick={() => {
            if (disabled) return
            onChooseSource(id)
          }}
          data-v3-guides-indicator="source-choice-card"
          className={[
            'flex items-center gap-3 rounded-[10px] border p-3 text-left transition',
            disabled
              ? 'cursor-not-allowed border-white/5 bg-[#111821]/50 opacity-45'
              : 'border-white/10 bg-[#111821] hover:border-cyan-300/45',
          ].join(' ')}
        >
          <span
            className={[
              'grid h-14 w-14 shrink-0 place-items-center rounded-[8px] text-xl font-black',
              disabled ? 'bg-white/5 text-white/30' : 'bg-cyan-300/10 text-cyan-300',
            ].join(' ')}
          >
            {title.slice(5, 6)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="block text-sm font-black text-white">{title}</span>
              {disabled ? (
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-white/45">
                  Soon
                </span>
              ) : null}
            </span>
            <span className="mt-1 block text-xs font-semibold leading-5 text-white/45">
              {body}
            </span>
          </span>
          {disabled ? null : <span className="text-white/36">&gt;</span>}
        </button>
      ))}
    </section>
  )
}

function ProjectSourceScreen({
  onContinue,
  onProjectChange,
  onUnitToggle,
  selectedProject,
  selectedProjectId,
  selectedProjectUnitIds,
}: {
  onContinue: () => void
  onProjectChange: (id: string) => void
  onUnitToggle: (id: string) => void
  selectedProject: SourceProject
  selectedProjectId: string
  selectedProjectUnitIds: Set<string>
}) {
  return (
    <section className="grid gap-4">
      <SearchInput placeholder="Search projects..." />
      <div className="grid gap-2">
        {sourceProjects.map((project) => (
          <SelectableMediaRow
            key={project.id}
            image={project.image}
            meta={project.meta}
            selected={project.id === selectedProjectId}
            title={project.title}
            onClick={() => onProjectChange(project.id)}
          />
        ))}
      </div>
      <section className="rounded-[10px] border border-white/10 bg-[#111821] p-3">
        <p className="mb-3 text-[10px] font-black uppercase tracking-[0.2em] text-white/28">
          Select units to include
        </p>
        <div className="grid gap-2">
          {selectedProject.units.map((unit) => (
            <button
              key={unit.id}
              type="button"
              onClick={() => onUnitToggle(unit.id)}
              className="flex items-center gap-3 rounded-[8px] bg-white/[0.04] p-2 text-left"
            >
              <span
                className={[
                  'grid h-6 w-6 place-items-center rounded-[6px] border text-xs font-black',
                  selectedProjectUnitIds.has(unit.id)
                    ? 'border-cyan-300 bg-cyan-300 text-black'
                    : 'border-white/16 text-transparent',
                ].join(' ')}
              >
                <CheckIcon />
              </span>
              <span className="relative h-10 w-10 overflow-hidden rounded-[6px] bg-black">
                <Image unoptimized src={unit.image} alt="" fill sizes="40px" className="object-cover" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-black">{unit.title}</span>
                <span className="block text-[10px] font-semibold text-white/38">
                  {unit.meta}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>
      <PrimaryButton onClick={onContinue}>Build Guide from Project</PrimaryButton>
    </section>
  )
}

function PhotoSourceScreen({
  onContinue,
  onPhotoToggle,
  selectedPhotoIds,
}: {
  onContinue: () => void
  onPhotoToggle: (id: string) => void
  selectedPhotoIds: Set<string>
}) {
  return (
    <section className="grid gap-4">
      <p className="text-sm font-semibold text-white/48">
        Select and order your progress photos.
      </p>
      <div className="grid grid-cols-3 gap-3">
        {sourcePhotos.map((photo, index) => {
          const id = String(index)
          const selected = selectedPhotoIds.has(id)
          return (
            <button
              key={photo}
              type="button"
              onClick={() => onPhotoToggle(id)}
              className={[
                'relative aspect-[0.78] overflow-hidden rounded-[8px] border bg-black',
                selected ? 'border-cyan-300' : 'border-white/10',
              ].join(' ')}
            >
              <Image unoptimized src={photo} alt="" fill sizes="33vw" className="object-cover" />
              <span className="absolute bottom-2 left-1/2 grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full bg-black/70 text-xs font-black">
                {index + 1}
              </span>
            </button>
          )
        })}
      </div>
      <InfoBox>
        Selected photos can become cover cards, step cards, image cards, or
        palette cards.
      </InfoBox>
      <PrimaryButton onClick={onContinue}>Use Selected Photos</PrimaryButton>
    </section>
  )
}

function PaintSourceScreen({
  onContinue,
  onPaintToggle,
  selectedPaintIds,
}: {
  onContinue: () => void
  onPaintToggle: (id: string) => void
  selectedPaintIds: Set<string>
}) {
  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {['Bone', 'Armour', 'Metal', 'Cloth', 'Base', 'Other'].map((tag) => (
          <span
            key={tag}
            className="rounded-full border border-cyan-300/20 bg-cyan-300/8 px-3 py-1 text-[10px] font-black text-cyan-300"
          >
            {tag}
          </span>
        ))}
      </div>
      <div className="grid gap-2 rounded-[10px] border border-white/10 bg-[#111821] p-3">
        {sourcePaints.map((paint) => (
          <button
            key={paint.name}
            type="button"
            onClick={() => onPaintToggle(paint.name)}
            className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-[8px] bg-white/[0.04] p-2 text-left"
          >
            <span
              className="h-8 w-8 rounded-full border border-white/10"
              style={{ backgroundColor: paint.color }}
            />
            <span>
              <span className="block text-sm font-black">{paint.name}</span>
              <span className="block text-[10px] font-semibold text-white/38">
                {paint.brand}
              </span>
            </span>
            <span className="rounded-full border border-white/10 px-2 py-1 text-[10px] font-black text-white/44">
              {selectedPaintIds.has(paint.name) ? 'Selected' : paint.type}
            </span>
          </button>
        ))}
      </div>
      <PrimaryButton onClick={onContinue}>Build Guide from Paints</PrimaryButton>
    </section>
  )
}

function BlankSourceScreen({
  onSelectTemplate,
}: {
  onSelectTemplate: (template: BlankTemplate) => void
}) {
  return (
    <section className="grid gap-4">
      <p className="text-sm font-semibold text-white/48">
        Choose a template to get started.
      </p>
      <div className="grid gap-3">
        {blankTemplates.map((template) => (
          <button
            key={template.id}
            type="button"
            onClick={() => onSelectTemplate(template)}
            data-v3-guides-indicator="template-choice-card"
            className="block w-full text-left transition"
          >
            <span
              className="block"
              data-v3-guides-indicator="template-choice-title"
            >
              {template.name}
            </span>
            <span
              className="mt-1 block"
              data-v3-guides-indicator="template-choice-description"
            >
              {template.description}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

function DraftReviewScreen({
  decks,
  onAddDeck,
  onContinue,
  title,
}: {
  decks: ForgeDeck[]
  onAddDeck: () => void
  onContinue: () => void
  title: string
}) {
  return (
    <section className="grid gap-4">
      <section className="rounded-[10px] border border-white/10 bg-[#111821] p-4">
        <p className="text-sm font-black">{title}</p>
        <p className="mt-1 text-xs font-semibold text-white/42">
          Suggested card structure from your source data.
        </p>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center text-[10px] font-black text-white/40">
          <span>{decks.length} Draft</span>
          <span>{decks.reduce((sum, deck) => sum + deck.cards.length, 0)} Cards</span>
          <span>12 Paints</span>
          <span>8 Images</span>
        </div>
      </section>

      <section className="rounded-[10px] border border-white/10 bg-[#111821]">
        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-white/28">
            Draft Sections
          </h2>
        </div>
        <div className="divide-y divide-white/[0.06]">
          {decks.map((deck) => (
            <ForgeDeckRow key={deck.id} deck={deck} />
          ))}
        </div>
        <button
          type="button"
          onClick={onAddDeck}
          className="h-11 w-full border-t border-white/[0.06] text-sm font-black text-cyan-300"
        >
          + Add Section
        </button>
      </section>
      <PrimaryButton onClick={onContinue}>Continue to Guide</PrimaryButton>
    </section>
  )
}

function GuideBuildScreen({
  buildTab,
  deck,
  isEditingDetails,
  onAddCard,
  onBack,
  onBuildTabChange,
  onCardEdit,
  onDetailsEditToggle,
  onHelp,
  isSaving,
  onReorderCard,
  onSave,
  onUpdateDeck,
  saveError,
}: {
  buildTab: BuildTab
  deck: ForgeDeck
  isEditingDetails: boolean
  isSaving: boolean
  onAddCard: () => void
  onBack: () => void
  onBuildTabChange: (tab: BuildTab) => void
  onCardEdit: (cardId: string) => void
  onDetailsEditToggle: () => void
  onHelp: () => void
  onReorderCard: (cardId: string, targetIndex: number) => void
  onSave: () => void
  onUpdateDeck: (patch: Partial<ForgeDeck>) => void
  saveError: string | null
}) {
  const heroImage =
    deck.gallery.find((image) => image.id === deck.heroImageId) ?? deck.gallery[0]

  return (
    <section className="grid gap-4" data-v3-guides-indicator="deck-editor-page">
      <DeckEditorHero
        cardCount={deck.cards.length}
        deck={deck}
        heroImage={heroImage}
        onBack={onBack}
        onHelp={onHelp}
        isSaving={isSaving}
        onSave={onSave}
      />
      <div
        className="grid grid-cols-3 rounded-[8px] bg-white/[0.055] p-0.5"
        role="tablist"
        aria-label="Guide editor sections"
      >
        {(['details', 'cards', 'preview'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={buildTab === tab}
            onClick={() => onBuildTabChange(tab)}
            className={[
              'h-9 rounded-[6px] text-xs font-black capitalize',
              buildTab === tab ? 'bg-[#101822] text-cyan-300' : 'text-white/38',
            ].join(' ')}
          >
            {tab}
          </button>
        ))}
      </div>
      {buildTab === 'details' ? (
        <div className="grid gap-4">
          <DeckDetailsPanel
            deck={deck}
            isEditingDetails={isEditingDetails}
            onDetailsEditToggle={onDetailsEditToggle}
            onUpdateDeck={onUpdateDeck}
          />
          <DeckGalleryPanel
            deck={deck}
            onSetHero={(heroImageId) => onUpdateDeck({ heroImageId })}
          />
        </div>
      ) : null}
      {buildTab === 'cards' ? (
        <section className="rounded-[10px] border border-white/10 bg-[#111821]">
          <div className="flex items-center justify-between px-4 py-3">
            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-white/28">
              Cards ({deck.cards.length})
            </h3>
            <button
              type="button"
              onClick={onAddCard}
              data-v3-guides-indicator="editor-action"
              className="inline-flex h-8 items-center rounded-[6px] px-3 text-[10px] font-black"
            >
              + Add Card
            </button>
          </div>
          <CardOrderList
            cards={deck.cards}
            onCardEdit={onCardEdit}
            onReorderCard={onReorderCard}
          />
        </section>
      ) : null}
      {buildTab === 'preview' ? (
        <DeckPreview deck={deck} />
      ) : null}
      {saveError ? (
        <p className="rounded-[8px] border border-red-300/30 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-100">
          {saveError}
        </p>
      ) : null}
    </section>
  )
}

function DeckEditorHero({
  cardCount,
  deck,
  heroImage,
  isSaving,
  onBack,
  onHelp,
  onSave,
}: {
  cardCount: number
  deck: ForgeDeck
  heroImage: ForgeDeckImage | undefined
  isSaving: boolean
  onBack: () => void
  onHelp: () => void
  onSave: () => void
}) {
  return (
    <section
      className="overflow-hidden rounded-[12px] border border-white/10 bg-[#111821]"
      data-v3-guides-indicator="deck-editor-hero"
    >
      <div className="relative h-56 bg-black">
        {heroImage ? (
          <Image unoptimized
            src={heroImage.url}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, 448px"
            className="object-cover"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/68 to-black/16" />

        <div className="absolute left-3 top-3 z-10 flex gap-2">
          <button
            type="button"
            onClick={onBack}
            data-v3-guides-indicator="hero-icon-action"
            className="grid h-10 w-10 place-items-center rounded-full"
            aria-label="Back"
          >
            &lt;
          </button>
          <button
            type="button"
            onClick={onHelp}
            data-v3-guides-indicator="hero-icon-action"
            className="grid h-10 w-10 place-items-center rounded-full"
            aria-label="Show guide editor help"
          >
            ?
          </button>
        </div>

        <div className="absolute right-3 top-3 z-10 flex items-center gap-2">
          <button
            type="button"
            data-v3-guides-indicator="hero-icon-action"
            className="grid h-10 w-10 place-items-center rounded-full"
            aria-label="Save guide to favorites"
          >
            <HeartIcon />
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving}
            data-v3-guides-indicator="editor-action"
            className="inline-flex h-10 items-center rounded-[6px] px-3 text-xs font-black disabled:cursor-wait disabled:opacity-60"
          >
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>

        <div className="absolute inset-x-0 bottom-0 z-10 p-5">
          <p className="text-xs font-black uppercase tracking-[0.18em] text-white/62">
            Guide
          </p>
          <h2 className="mt-1 text-3xl font-black leading-tight text-white">
            {deck.title}
          </h2>
          <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-black text-white/68">
            <span data-v3-guides-indicator="hero-counter">Saved by 0</span>
            <span data-v3-guides-indicator="hero-counter">{cardCount} cards</span>
          </div>
        </div>
      </div>
    </section>
  )
}

function DeckDetailsPanel({
  deck,
  isEditingDetails,
  onDetailsEditToggle,
  onUpdateDeck,
}: {
  deck: ForgeDeck
  isEditingDetails: boolean
  onDetailsEditToggle: () => void
  onUpdateDeck: (patch: Partial<ForgeDeck>) => void
}) {
  return (
    <section className="rounded-[10px] border border-white/10 bg-[#111821] p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-white/28">
          Details
        </h3>
        <button
          type="button"
          onClick={onDetailsEditToggle}
          data-v3-guides-indicator="editor-action"
          className="inline-flex h-8 items-center gap-1.5 rounded-[6px] px-3 text-[10px] font-black"
        >
          <EditIcon />
          {isEditingDetails ? 'Done' : 'Edit'}
        </button>
      </div>
      <div className="mt-4 grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <label
            className="grid gap-1.5"
            data-v3-guides-indicator="detail-field"
          >
            <span className="text-[9px] font-black uppercase tracking-[0.16em] text-white/28">
              Title
            </span>
            <input
              value={deck.title}
              disabled={!isEditingDetails}
              onChange={(event) => onUpdateDeck({ title: event.target.value })}
              className="h-11 px-3 text-sm font-semibold disabled:opacity-75"
            />
          </label>
          <PickerField
            disabled={!isEditingDetails}
            label="Difficulty"
            value={deck.difficulty}
            options={deckDifficultyOptions}
            onChange={(value) =>
              onUpdateDeck({ difficulty: value as DeckDifficulty })
            }
          />
          <PickerField
            disabled={!isEditingDetails}
            label="Status"
            value={deck.status}
            options={deckStatusOptions}
            onChange={(value) => onUpdateDeck({ status: value as DeckStatus })}
          />
          <InfoPair label="Cards" value={String(deck.cards.length)} />
        </div>
        <section
          className="rounded-[10px] border border-white/10 bg-white/[0.035] p-3"
          data-v3-guides-indicator="description-panel"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-[9px] font-black uppercase tracking-[0.16em] text-white/28">
              Description
            </h4>
          </div>
          <textarea
            value={deck.description}
            disabled={!isEditingDetails}
            onChange={(event) => onUpdateDeck({ description: event.target.value })}
            rows={4}
            className="mt-2 w-full resize-none px-3 py-2 text-sm font-semibold leading-5 disabled:opacity-75"
          />
        </section>
      </div>
    </section>
  )
}

function DeckGalleryPanel({
  deck,
  onSetHero,
}: {
  deck: ForgeDeck
  onSetHero: (heroImageId: string) => void
}) {
  return (
    <section className="rounded-[10px] border border-white/10 bg-[#111821] p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-white/28">
          Gallery
        </h3>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3">
        {deck.gallery.map((image) => {
          const isHero = image.id === deck.heroImageId

          return (
            <article
              key={image.id}
              className="overflow-hidden rounded-[8px] border border-white/10 bg-black"
            >
              <div className="relative h-24">
                <Image unoptimized
                  src={image.url}
                  alt=""
                  fill
                  sizes="33vw"
                  className="object-cover"
                />
              </div>
              <button
                type="button"
                onClick={() => onSetHero(image.id)}
                data-v3-guides-indicator={isHero ? 'hero-image-active' : 'hero-image-action'}
                className="h-9 w-full text-[10px] font-black"
              >
                {isHero ? 'Hero' : 'Set Hero'}
              </button>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function PickerField({
  disabled,
  label,
  onChange,
  options,
  value,
}: {
  disabled: boolean
  label: string
  onChange: (value: string) => void
  options: string[]
  value: string
}) {
  return (
    <label className="grid gap-1.5" data-v3-guides-indicator="detail-field">
      <span className="text-[9px] font-black uppercase tracking-[0.16em] text-white/28">
        {label}
      </span>
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        data-v3-guides-indicator="editor-select"
        className="h-11 rounded-[6px] px-3 text-sm font-semibold disabled:opacity-75"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  )
}

function CardOrderList({
  cards,
  onCardEdit,
  onReorderCard,
}: {
  cards: ForgeCard[]
  onCardEdit: (cardId: string) => void
  onReorderCard: (cardId: string, targetIndex: number) => void
}) {
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{
    edge: 'before' | 'after'
    index: number
  } | null>(null)

  return (
    <div className="grid gap-1.5 px-3 pb-3" data-v3-guides-indicator="card-order-list">
      {cards.map((card, index) => {
        const isDragging = draggingCardId === card.id
        const isDropBefore = dropTarget?.index === index && dropTarget.edge === 'before'
        const isDropAfter = dropTarget?.index === index && dropTarget.edge === 'after'

        return (
        <article
          key={card.id}
          data-dragging={isDragging}
          data-drop-before={isDropBefore}
          data-drop-after={isDropAfter}
          data-v3-guides-indicator="card-order-row"
          className="relative grid grid-cols-[36px_44px_1fr_40px] items-center gap-3 rounded-[8px] px-1 py-2"
          onDragOver={(event) => {
            event.preventDefault()
            const rect = event.currentTarget.getBoundingClientRect()
            const edge =
              event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
            setDropTarget({ edge, index })
            event.dataTransfer.dropEffect = 'move'
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
            setDropTarget(null)
          }}
          onDrop={(event) => {
            event.preventDefault()
            const draggedId =
              event.dataTransfer.getData('text/plain') || draggingCardId
            const targetIndex = dropTarget?.index ?? index
            const targetEdge = dropTarget?.edge ?? 'before'
            if (draggedId) onReorderCard(draggedId, targetIndex + (targetEdge === 'after' ? 1 : 0))
            setDraggingCardId(null)
            setDropTarget(null)
          }}
        >
          <span
            className="grid h-10 w-8 cursor-grab place-items-center rounded-[6px] text-lg font-black active:cursor-grabbing"
            aria-label="Move card"
            data-v3-guides-indicator="card-drag-handle"
            draggable
            onDragStart={(event) => {
              setDraggingCardId(card.id)
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('text/plain', card.id)
            }}
            onDragEnd={() => {
              setDraggingCardId(null)
              setDropTarget(null)
            }}
          >
            ::
          </span>
          <span
            className="grid h-11 w-11 place-items-center rounded-[7px]"
            data-v3-guides-indicator="card-order-number"
            aria-label={`Card ${index + 1}`}
          >
            {index + 1}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-black text-[color:var(--og-text-primary)]">{card.title}</span>
            <span className="block text-[10px] font-semibold capitalize text-[color:var(--og-text-secondary)]">
              {card.template}
            </span>
          </span>
          <button
            type="button"
            onClick={() => onCardEdit(card.id)}
            data-v3-guides-indicator="card-edit-button"
            className="grid h-9 w-9 place-items-center rounded-[6px] border text-lg font-black"
            aria-label={`Edit ${card.title}`}
          >
            <EditIcon />
          </button>
        </article>
        )
      })}
    </div>
  )
}

function DeckPreview({ deck }: { deck: ForgeDeck }) {
  return (
    <section
      className="rounded-[10px] border border-white/10 bg-[#111821] p-3"
      data-v3-guides-indicator="deck-preview"
    >
      <div className="grid gap-3">
        {deck.cards.map((card, index) => (
          <article
            key={card.id}
            className="overflow-hidden rounded-[10px] border border-white/10 bg-white/[0.035]"
          >
            <div className="relative h-36 bg-black">
              <Image unoptimized
                src={card.image}
                alt=""
                fill
                sizes="(max-width: 640px) 100vw, 448px"
                className="object-cover"
              />
            </div>
            <div className="p-4">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-white/32">
                {index + 1} - {card.template}
              </p>
              <h4 className="mt-1 text-lg font-black">{card.title}</h4>
              <p className="mt-2 text-sm font-semibold leading-5 text-white/50">
                {card.body}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function DeckEditorScreen({
  deck,
  isSaving,
  onAddCard,
  onCardEdit,
  onReorderCard,
  onSave,
  saveError,
}: {
  deck: ForgeDeck
  isSaving: boolean
  onAddCard: () => void
  onCardEdit: (cardId: string) => void
  onReorderCard: (cardId: string, targetIndex: number) => void
  onSave: () => void
  saveError: string | null
}) {
  return (
    <section className="grid gap-4">
      <section className="rounded-[10px] border border-white/10 bg-[#111821] p-4">
        <div className="grid grid-cols-[64px_1fr] gap-3">
          <span className="relative h-16 overflow-hidden rounded-[8px] bg-black">
            <Image unoptimized
              src="/onboarding/pains/pile-of-shame.jpeg"
              alt=""
              fill
              sizes="64px"
              className="object-cover"
            />
          </span>
          <span>
            <h2 className="text-lg font-black">{deck.title}</h2>
            <p className="mt-1 text-xs font-semibold text-white/42">
              Deck type: {deck.type}
            </p>
          </span>
        </div>
      </section>
      <section className="rounded-[10px] border border-white/10 bg-[#111821]">
        <div className="flex items-center justify-between px-4 py-3">
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-white/28">
            Cards ({deck.cards.length})
          </h3>
          <button
            type="button"
            onClick={onAddCard}
            data-v3-guides-indicator="editor-action"
            className="inline-flex h-8 items-center rounded-[6px] px-3 text-[10px] font-black"
          >
            + Add Card
          </button>
        </div>
        <CardOrderList
          cards={deck.cards}
          onCardEdit={onCardEdit}
          onReorderCard={onReorderCard}
        />
      </section>
      <p className="text-center text-xs font-semibold text-white/32">
        Use the left handle to move cards up or down.
      </p>
      {saveError ? (
        <p className="rounded-[8px] border border-red-300/30 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-100">
          {saveError}
        </p>
      ) : null}
      <PrimaryButton onClick={onSave} disabled={isSaving}>
        {isSaving ? 'Saving Guide...' : 'Save Guide'}
      </PrimaryButton>
    </section>
  )
}

function AddCardSheet({
  onAddCard,
  onClose,
}: {
  onAddCard: (cardType: CardTemplate) => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-[70] grid place-items-end bg-black/65 px-3 py-4 backdrop-blur-sm">
      <section
        className="w-full max-w-md rounded-[14px] border border-white/10 bg-[#10161d] p-4 shadow-2xl shadow-black/50"
        data-v3-guides-indicator="add-card-sheet"
      >
        <div className="mb-4 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full bg-white/[0.06]"
            aria-label="Close add card"
          >
            x
          </button>
          <h2 className="text-xl font-black">Add Card</h2>
        </div>
        <div className="grid gap-3">
          {cardTemplateOptions.map((card) => (
            <button
              key={card.template}
              type="button"
              onClick={() => onAddCard(card.template)}
              className="grid grid-cols-[64px_1fr] gap-3 rounded-[10px] border border-white/10 bg-white/[0.04] p-3 text-left"
            >
              <span className="relative h-16 overflow-hidden rounded-[8px] bg-black">
                <Image unoptimized
                  src="/onboarding/pains/paint-management.jpeg"
                  alt=""
                  fill
                  sizes="64px"
                  className="object-cover"
                />
              </span>
              <span>
                <span className="block text-sm font-black">{card.title}</span>
                <span className="mt-1 block text-xs font-semibold leading-5 text-white/45">
                  {card.body}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

function EditCardSheet({
  card,
  onChange,
  onClose,
  onDelete,
}: {
  card: ForgeCard
  onChange: (patch: Partial<ForgeCard>) => void
  onClose: () => void
  onDelete: () => void
}) {
  return (
    <div className="fixed inset-0 z-[75] grid place-items-end bg-black/65 px-3 py-4 backdrop-blur-sm">
      <section
        className="w-full max-w-md rounded-[14px] border border-white/10 bg-[#10161d] p-4 shadow-2xl shadow-black/50"
        data-v3-guides-indicator="add-card-sheet"
      >
        <div className="mb-4 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full bg-white/[0.06]"
            aria-label="Close card editor"
          >
            x
          </button>
          <span>
            <h2 className="text-xl font-black">Edit Card</h2>
            <p className="mt-1 text-xs font-semibold capitalize text-white/42">
              {card.template} template
            </p>
          </span>
        </div>
        <div className="grid gap-3">
          <label className="grid gap-1.5">
            <span className="text-[9px] font-black uppercase tracking-[0.16em] text-white/28">
              Title
            </span>
            <input
              value={card.title}
              onChange={(event) => onChange({ title: event.target.value })}
              className="h-11 px-3 text-sm font-semibold"
            />
          </label>
          <label className="grid gap-1.5">
            <span className="text-[9px] font-black uppercase tracking-[0.16em] text-white/28">
              Notes
            </span>
            <textarea
              value={card.body}
              onChange={(event) => onChange({ body: event.target.value })}
              rows={5}
              className="resize-none px-3 py-2 text-sm font-semibold leading-5"
            />
          </label>
          <PickerField
            disabled={false}
            label="Template"
            value={card.template}
            options={cardTemplateOptions.map((option) => option.template)}
            onChange={(value) => onChange({ template: value as CardTemplate })}
          />
          <button
            type="button"
            onClick={onDelete}
            data-v3-guides-indicator="danger-action"
            className="h-11 rounded-[6px] text-sm font-black"
          >
            Delete Card
          </button>
          <PrimaryButton onClick={onClose}>Done</PrimaryButton>
        </div>
      </section>
    </div>
  )
}

function Tabs({
  activeTab,
  onTabChange,
}: {
  activeTab: GuideTab
  onTabChange: (tab: GuideTab) => void
}) {
  return (
    <div
      className="grid grid-cols-3 rounded-[8px] border border-white/[0.04] bg-white/[0.055] p-0.5"
      role="tablist"
      aria-label="Guide sections"
      data-tour-target="guides.tabs"
    >
      {(
        [
          { tab: 'library', label: 'Discover' },
          { tab: 'guides', label: 'My Guides' },
          { tab: 'saved', label: 'Saved' },
        ] as const
      ).map(({ tab, label }) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={activeTab === tab}
          data-feature-guide-target={`guides.tabs.${tab}`}
          onClick={() => onTabChange(tab)}
          className={[
            'h-9 rounded-[6px] text-xs font-black transition',
            activeTab === tab
              ? 'bg-[#101822] text-cyan-300 shadow-[inset_0_0_24px_rgba(34,211,238,0.06)]'
              : 'text-white/38 hover:text-white/70',
          ].join(' ')}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function MyGuidesTab({
  items,
  total,
  onCreate,
  onOpenDraft,
  onEditDraftDeck,
  folders,
  query,
  onQueryChange,
  sortMode,
  onSortChange,
  viewMode,
  onViewModeChange,
}: {
  folders: GuideFolders
  items: MyGuidesItem<GuideFile, Deck>[]
  // Unfiltered by search, for the section counter.
  total: number
  onCreate: () => void
  onOpenDraft: (guide: GuideFile) => void
  onEditDraftDeck: (deck: Deck) => void
  query: string
  onQueryChange: (query: string) => void
  sortMode: MyGuidesSortMode
  onSortChange: (mode: GuideSortMode) => void
  viewMode: GuideViewMode
  onViewModeChange: (mode: GuideViewMode) => void
}) {
  // Decks render with their existing row and routes; they read as guides.
  const [showFolders, setShowFolders] = useState(true)
  const [moving, setMoving] = useState<{ key: string; title: string } | null>(null)
  const empty = (
    <EmptyPanel
      title={query.trim() ? 'No matching guides' : 'No guides of your own yet'}
      text={query.trim() ? 'Try a different search.' : 'Create a guide with the + button. Every previous recipe appears here too.'}
    />
  )
  const listItems: FolderListItem[] = items.map((item) => {
    const title = item.kind === 'guide' ? item.guide.title : item.deck.title
    const node = viewMode === 'grid'
      ? item.kind === 'guide' ? (
        <GuideGridTile
          image={item.guide.image}
          title={item.guide.title}
          href={item.guide.draft ? undefined : `/guides/${item.guide.id}?preview=1&view=1`}
          onClick={item.guide.draft ? () => onOpenDraft(item.guide) : undefined}
        />
      ) : (
        <GuideGridTile
          image={item.deck.image}
          title={item.deck.title}
          href={item.deck.draft ? undefined : `/guides/decks/${item.deck.id}?preview=1`}
          onClick={item.deck.draft ? () => onEditDraftDeck(item.deck) : undefined}
        />
      )
      : item.kind === 'guide'
        ? <GuideFileCard guide={item.guide} onOpenDraft={onOpenDraft} />
        : <DeckRow deck={item.deck} onEditDraftDeck={onEditDraftDeck} />
    return { key: item.key, title, node }
  })
  return (
    <section className="grid gap-3">
      <GuideSearchSortBar
        placeholder="Search your guides..."
        query={query}
        onQueryChange={onQueryChange}
        sortMode={sortMode}
        onSortChange={onSortChange}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        showFolders={showFolders}
        onFoldersToggle={() => setShowFolders((open) => !open)}
      />
      <FolderLibraryCard
        title={`My Guide Library • ${total}`}
        items={listItems}
        folders={folders}
        showFolders={showFolders}
        searching={Boolean(query.trim())}
        viewMode={viewMode}
        onMove={(key, title) => setMoving({ key, title })}
        empty={empty}
        ariaLabel="My guides"
        sectionIndicator="guides-section-mine"
        featureGuideTarget="guides.tabs.guides"
        action={
          <button
            type="button"
            onClick={onCreate}
            className="rounded-full px-2 py-1 text-[10px] font-black text-cyan-300 transition hover:bg-cyan-300/10"
          >
            Add Guide +
          </button>
        }
      />
      {moving ? <MoveToFolderSheet itemKey={moving.key} title={moving.title} folders={folders} onClose={() => setMoving(null)} /> : null}
    </section>
  )
}

// The big library card on My Guides and Saved. In folders mode it lists the
// folders (each opens to its guides) then the guides in no folder; with
// folders off it is the plain list, like Projects' Units tab.
function FolderLibraryCard({
  title,
  items,
  folders,
  showFolders,
  searching,
  viewMode,
  onMove,
  empty,
  action,
  ariaLabel,
  sectionIndicator,
  featureGuideTarget,
}: {
  title: string
  items: FolderListItem[]
  folders: GuideFolders
  showFolders: boolean
  searching: boolean
  viewMode: GuideViewMode
  onMove: (key: string, title: string) => void
  empty: ReactNode
  action?: ReactNode
  ariaLabel: string
  sectionIndicator: string
  featureGuideTarget: string
}) {
  const renderItems = (group: FolderListItem[]) => {
    const wrapped = group.map((item) => (
      <FolderItem key={item.key} itemKey={item.key} title={item.title} folders={folders} onMove={onMove}>
        {item.node}
      </FolderItem>
    ))
    return viewMode === 'grid'
      ? <div data-v3-guides-indicator="guide-grid">{wrapped}</div>
      : <div className="grid grid-cols-[minmax(0,1fr)] gap-2">{wrapped}</div>
  }
  return (
    <section
      className="overflow-hidden rounded-[8px] border border-white/[0.06] bg-[#111821]"
      data-v3-guides-indicator="library-section"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <h2 className="text-[10px] font-black uppercase tracking-[0.24em] text-white/28">
          {title}
        </h2>
        <div className="flex items-center gap-1">
          {showFolders ? <NewFolderButton folders={folders} /> : null}
          {action}
        </div>
      </div>
      <div
        className="p-2"
        aria-label={ariaLabel}
        data-v3-guides-indicator={sectionIndicator}
        data-feature-guide-target={featureGuideTarget}
      >
        {showFolders ? (
          <FolderedGuideList items={items} folders={folders} searching={searching} renderItems={renderItems} empty={empty} />
        ) : items.length ? renderItems(items) : empty}
      </div>
    </section>
  )
}

function SavedTab({
  guideFiles,
  total,
  onOpenDraft,
  folders,
  query,
  onQueryChange,
  sortMode,
  onSortChange,
  viewMode,
  onViewModeChange,
}: {
  folders: GuideFolders
  guideFiles: GuideFile[]
  // Unfiltered by search, for the section counter.
  total: number
  onOpenDraft: (guide: GuideFile) => void
  query: string
  onQueryChange: (query: string) => void
  sortMode: GuideSortMode
  onSortChange: (mode: GuideSortMode) => void
  viewMode: GuideViewMode
  onViewModeChange: (mode: GuideViewMode) => void
}) {
  const [showFolders, setShowFolders] = useState(true)
  const [moving, setMoving] = useState<{ key: string; title: string } | null>(null)
  const listItems: FolderListItem[] = guideFiles.map((guide) => ({
    key: `guide:${guide.id}`,
    title: guide.title,
    node: viewMode === 'grid' ? (
      <GuideGridTile
        image={guide.image}
        title={guide.title}
        href={guide.draft ? undefined : `/guides/${guide.id}?preview=1&view=1`}
        onClick={guide.draft ? () => onOpenDraft(guide) : undefined}
      />
    ) : <GuideFileCard guide={guide} onOpenDraft={onOpenDraft} />,
  }))
  return (
    <section className="grid gap-3">
      <GuideSearchSortBar
        placeholder="Search saved guides..."
        query={query}
        onQueryChange={onQueryChange}
        sortMode={sortMode}
        onSortChange={onSortChange}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        showFolders={showFolders}
        onFoldersToggle={() => setShowFolders((open) => !open)}
      />
      <FolderLibraryCard
        title={`Saved Guides • ${total}`}
        items={listItems}
        folders={folders}
        showFolders={showFolders}
        searching={Boolean(query.trim())}
        viewMode={viewMode}
        onMove={(key, title) => setMoving({ key, title })}
        empty={
          <EmptyPanel
            title={query.trim() ? 'No matching saved guides' : 'No saved guides yet'}
            text={query.trim() ? 'Try a different search.' : 'Save a public guide from Discover and it will appear here.'}
          />
        }
        ariaLabel="Saved guides"
        sectionIndicator="guides-section-saved"
        featureGuideTarget="guides.tabs.saved"
      />
      {moving ? <MoveToFolderSheet itemKey={moving.key} title={moving.title} folders={folders} onClose={() => setMoving(null)} /> : null}
    </section>
  )
}

function LibraryTab({
  renderTags,
  guides,
  tagSections,
  tagGuideTags,
  tagLookup,
  tagFilters,
  onTagFiltersChange,
  onQueryChange,
  query,
  sortMode,
  onSortChange,
  viewMode,
  onViewModeChange,
  hasMore,
  onLoadMore,
}: {
  renderTags?: (close: () => void) => ReactNode
  guides: GuideFile[]
  tagSections: BrowseTagSection[]
  tagGuideTags: Set<string>[]
  tagLookup: Map<string, TagDirectoryEntry>
  tagFilters: string[]
  onTagFiltersChange: (tags: string[]) => void
  onQueryChange: (query: string) => void
  query: string
  sortMode: GuideSortMode
  onSortChange: (mode: GuideSortMode) => void
  viewMode: GuideViewMode
  onViewModeChange: (mode: GuideViewMode) => void
  hasMore: boolean
  onLoadMore: () => void
}) {
  return (
    <section className="grid gap-4">
      <GuideSearchSortBar
        placeholder="Search guides..."
        query={query}
        onQueryChange={onQueryChange}
        sortMode={sortMode}
        onSortChange={onSortChange}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        activeTagCount={tagFilters.length}
        tagsPanel={renderTags ?? (tagSections.length ? (close) => (
          <BrowseTagsPanel
            sections={tagSections}
            applied={tagFilters}
            guideTags={tagGuideTags}
            lookup={tagLookup}
            onApply={(tags) => {
              onTagFiltersChange(tags)
              close()
            }}
          />
        ) : undefined)}
      />
      {viewMode === 'grid' ? (
        <div data-v3-guides-indicator="guide-grid">
          {guides.length ? (
            guides.map((guide) => (
              <GuideGridTile
                key={guide.id}
                image={guide.image}
                title={guide.title}
                href={`/guides/${guide.id}?preview=1&view=1`}
              />
            ))
          ) : (
            <EmptyPanel title="No public guides found" text={tagFilters.length ? 'Try other tags, or clear the tag filters.' : 'Try another search.'} />
          )}
        </div>
      ) : (
        <LibrarySection title="Public Guides">
          {guides.length ? (
            guides.map((guide) => (
              <CompactGuideCard key={guide.id} guide={guide} />
            ))
          ) : (
            <EmptyPanel title="No public guides found" text={tagFilters.length ? 'Try other tags, or clear the tag filters.' : 'Try another search.'} />
          )}
        </LibrarySection>
      )}
      {hasMore ? (
        <button
          type="button"
          onClick={onLoadMore}
          data-v3-guides-indicator="library-load-more"
          className="rounded-[8px] py-3 text-xs font-black transition"
        >
          Load More
        </button>
      ) : null}
    </section>
  )
}

function GuideSearchSortBar({
  placeholder,
  query,
  onQueryChange,
  sortMode,
  onSortChange,
  viewMode,
  onViewModeChange,
  tagsPanel,
  activeTagCount = 0,
  sortOptions = guideSortOptions,
  showFolders,
  onFoldersToggle,
}: {
  placeholder: string
  query: string
  onQueryChange: (query: string) => void
  sortMode: GuideSortMode
  onSortChange: (mode: GuideSortMode) => void
  viewMode: GuideViewMode
  onViewModeChange: (mode: GuideViewMode) => void
  // Discover only: renders the Browse Tags panel; close() hides it.
  tagsPanel?: (close: () => void) => ReactNode
  activeTagCount?: number
  sortOptions?: { value: GuideSortMode; label: string }[]
  // My Guides and Saved: shows or hides the folders in the library card.
  showFolders?: boolean
  onFoldersToggle?: () => void
}) {
  const [isTagsOpen, setIsTagsOpen] = useState(false)
  const [isSortOpen, setIsSortOpen] = useState(false)
  const hasTags = Boolean(tagsPanel)

  return (
    <div data-v3-guides-indicator="search-sort-toolbar">
      <div
        className={
          hasTags || onFoldersToggle
            ? 'grid grid-cols-[minmax(0,1fr)_64px_64px] gap-2'
            : 'grid grid-cols-[minmax(0,1fr)_64px] gap-2'
        }
      >
        <label className="relative block">
          <span className="sr-only">{placeholder}</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={placeholder}
            className="h-12 w-full pl-10 pr-3 text-sm font-semibold outline-none"
          />
        </label>
        {hasTags ? (
          <button
            type="button"
            aria-expanded={isTagsOpen}
            onClick={() => {
              setIsSortOpen(false)
              setIsTagsOpen((open) => !open)
            }}
            data-active={activeTagCount ? 'true' : undefined}
            data-v3-guides-indicator="tags-toggle"
            className="flex h-12 flex-col items-center justify-center gap-0.5 text-[11px] font-black"
          >
            <FunnelIcon />
            {activeTagCount ? `Tags · ${activeTagCount}` : 'Tags'}
          </button>
        ) : null}
        {onFoldersToggle ? (
          <button
            type="button"
            aria-pressed={showFolders}
            data-active={showFolders ? 'true' : undefined}
            onClick={onFoldersToggle}
            title={showFolders ? 'Hide folders and list every guide' : 'Show folders'}
            className="flex h-12 flex-col items-center justify-center gap-0.5 text-[11px] font-black"
            data-v3-guides-indicator="folders-toggle"
          >
            <FoldersIcon />
            Folders
          </button>
        ) : null}
        <button
          type="button"
          aria-expanded={isSortOpen}
          onClick={() => {
            setIsTagsOpen(false)
            setIsSortOpen((open) => !open)
          }}
          className="flex h-12 flex-col items-center justify-center gap-0.5 text-[11px] font-black"
        >
          <SortIcon />
          Sort
        </button>
      </div>

      {isTagsOpen && tagsPanel ? tagsPanel(() => setIsTagsOpen(false)) : null}

      {isSortOpen ? (
        <div className="mt-2" data-v3-guides-indicator="sort-panel">
          <div data-v3-guides-indicator="sort-row">
            <label className="relative block">
              <span className="sr-only">Sort</span>
              <select
                value={sortMode}
                onChange={(event) => {
                  onSortChange(event.target.value as GuideSortMode)
                  setIsSortOpen(false)
                }}
                className="h-11 w-full appearance-none px-3 pr-8 text-sm font-black outline-none"
              >
                {sortOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                v
              </span>
            </label>
            <div data-v3-guides-indicator="view-toggle" role="group" aria-label="Guide view">
              <button
                type="button"
                aria-pressed={viewMode === 'card'}
                data-active={viewMode === 'card' ? 'true' : undefined}
                onClick={() => onViewModeChange('card')}
                className="grid h-11 w-11 place-items-center"
                aria-label="Card view"
              >
                <CardViewIcon />
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                data-active={viewMode === 'grid' ? 'true' : undefined}
                onClick={() => onViewModeChange('grid')}
                className="grid h-11 w-11 place-items-center"
                aria-label="Grid view"
              >
                <GridViewIcon />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function SearchIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`h-4 w-4 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function CardViewIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="4" y="3" width="16" height="8" rx="1.5" />
      <rect x="4" y="13" width="16" height="8" rx="1.5" />
    </svg>
  )
}

function GridViewIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  )
}

function GuideGridTile({
  href,
  image,
  title,
  onClick,
}: {
  href?: string
  image: string
  title: string
  onClick?: () => void
}) {
  const inner = (
    <>
      <span data-v3-guides-indicator="guide-grid-image">
        <span>
          <Image unoptimized src={image} alt="" fill sizes="33vw" className="object-cover" />
        </span>
      </span>
      <span data-v3-guides-indicator="guide-grid-name">{title}</span>
    </>
  )

  return (
    <div data-v3-guides-indicator="guide-grid-tile">
      {href ? (
        <Link prefetch={false} href={href} aria-label={title}>
          {inner}
        </Link>
      ) : (
        <button type="button" onClick={onClick} aria-label={title}>
          {inner}
        </button>
      )}
    </div>
  )
}

function EmptyPanel({ text, title }: { text: string; title: string }) {
  return (
    <div
      className="m-4 rounded-[8px] border border-dashed border-white/10 bg-black/18 p-5 text-center"
      data-v3-guides-indicator="empty-panel"
    >
      <p className="text-sm font-black text-white">{title}</p>
      <p className="mt-2 text-xs font-semibold leading-5 text-white/42">{text}</p>
    </div>
  )
}

function GuideFileCard({
  guide,
  onOpenDraft,
}: {
  guide: GuideFile
  onOpenDraft: (guide: GuideFile) => void
}) {
  // Same body as Discover cards, so titles get the card's serif style rather
  // than this page's small h2 section-label style, and saved guides show
  // their creator.
  const primary = (
    <GuideCardSummary
      guide={guide}
      href={guide.draft ? undefined : `/guides/${guide.id}?preview=1&view=1`}
      onClick={guide.draft ? () => onOpenDraft(guide) : undefined}
    />
  )

  return (
    <div
      className="relative overflow-hidden rounded-[12px] border border-white/[0.055] bg-[#111821] p-3 shadow-[0_8px_22px_rgba(0,0,0,0.18)] transition hover:border-cyan-300/45"
      data-v3-guides-indicator="guide-card"
      data-feature-guide-target="guides.tabs.guides"
    >
      {primary}
      {!guide.draft ? <div className="mt-2 flex min-w-0 items-center gap-2 border-t border-black/10 pt-2" data-v3-guides-indicator="list-card-actions"><ViewCardsLink href={`/guides/${guide.id}?preview=1&view=1`} title={guide.title} /><span className="h-6 w-px shrink-0 bg-black/12" aria-hidden="true" /><Link href={`/guides/${guide.id}?preview=1`} className="inline-flex min-h-9 items-center gap-1 px-1 text-xs font-bold"><InfoIcon /> Info</Link>{guide.isOwner ? <Link href={`/guides/${guide.id}?preview=1&edit=1`} data-v3-guides-indicator="guide-edit-link" className="inline-flex min-h-9 items-center gap-1 px-1 text-xs font-bold"><EditIcon /> Edit</Link> : null}{guide.deckId ? <><span className="ml-auto h-6 w-px shrink-0 bg-black/12" aria-hidden="true" /><GuideSocialActions recipeId={guide.deckId} likeCount={guide.likeCount} saveCount={guide.saveCount} viewerHasLiked={guide.viewerHasLiked} viewerHasSaved={guide.viewerHasSaved} assignContentType="guide" assignContentId={guide.id} assignTitle={guide.title} size="sm" /></> : null}</div> : (
        <button
          type="button"
          aria-label={`Edit ${guide.title}`}
          data-v3-guides-indicator="guide-edit-link"
          data-feature-guide-target="guides.guide_save"
          className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-[7px] border px-3 text-xs font-bold"
          onClick={() => onOpenDraft(guide)}
        >
          <EditIcon /> Edit Draft
        </button>
      )}
    </div>
  )
}

function DeckRow({
  deck,
  onEditDraftDeck,
}: {
  deck: Deck
  onEditDraftDeck?: (deck: Deck) => void
}) {
  const isDraftDeck = Boolean(deck.draft)
  const primaryClassName = 'grid w-full min-w-0 grid-cols-[76px_minmax(0,1fr)] gap-3 text-left transition hover:opacity-85'
  const primaryContent = (
    <>
      <span className="relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-[9px] bg-black">
        <Image unoptimized src={deck.image} alt="" fill sizes="76px" className="object-cover" />
        <span
          className="absolute inset-x-0 bottom-0 h-1"
          style={{ backgroundColor: deck.accent }}
        />
      </span>
      <span className="flex h-[76px] min-w-0 flex-col overflow-hidden">
        <span className="block break-words font-serif text-base font-black leading-tight text-white">
          {deck.title}
        </span>
        <span className="mt-1 line-clamp-3 block text-xs font-semibold leading-[1.3] text-white/36">
          {deck.description || `${deck.category} · ${deck.cards} cards · ${deck.paints} paints`}
        </span>
      </span>
    </>
  )

  return (
    <article
      className="overflow-hidden rounded-[12px] border p-3 shadow-sm"
      data-v3-guides-indicator="deck-row"
      data-feature-guide-target="guides.tabs.decks"
    >
      {isDraftDeck ? (
        <button
          type="button"
          className={primaryClassName}
          onClick={() => onEditDraftDeck?.(deck)}
        >
          {primaryContent}
        </button>
      ) : (
        <Link
          href={`/guides/decks/${deck.id}?preview=1`}
          className={primaryClassName}
        >
          {primaryContent}
        </Link>
      )}
      <div className="mt-2 flex min-w-0 items-center gap-2 border-t border-black/10 pt-2" data-v3-guides-indicator="list-card-actions">
      {!isDraftDeck ? <><ViewCardsLink href={`/guides/decks/${deck.id}?preview=1`} title={deck.title} /><span className="h-6 w-px shrink-0 bg-black/12" aria-hidden="true" /></> : null}
      {isDraftDeck ? (
        <button
          type="button"
          aria-label={`Edit ${deck.title}`}
          data-v3-guides-indicator="deck-edit-link"
          data-feature-guide-target="guides.deck_save"
          className="inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-xs font-bold transition"
          onClick={() => onEditDraftDeck?.(deck)}
        >
          <EditIcon /> Edit
        </button>
      ) : deck.isOwner ? (
        <Link
          href={`/guides/decks/${deck.id}?preview=1&edit=1`}
          aria-label={`Edit ${deck.title}`}
          data-v3-guides-indicator="deck-edit-link"
          data-feature-guide-target="guides.deck_save"
          className="inline-flex min-h-9 items-center gap-1 px-1 text-xs font-bold transition"
        >
          <EditIcon /> Edit
        </Link>
      ) : null}
      {!isDraftDeck ? <><span className="ml-auto h-6 w-px shrink-0 bg-black/12" aria-hidden="true" /><GuideSocialActions recipeId={deck.id} likeCount={deck.likeCount ?? 0} saveCount={deck.saveCount ?? 0} viewerHasLiked={deck.viewerHasLiked ?? false} viewerHasSaved={deck.viewerHasSaved ?? false} assignTitle={deck.title} size="sm" /></> : null}
      </div>
    </article>
  )
}

function ForgeDeckRow({ deck }: { deck: ForgeDeck }) {
  return (
    <div
      className="flex items-center gap-3 px-4 py-3"
      data-v3-guides-indicator="forge-deck-row"
    >
      <span className="text-white/22">::</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-black text-white">
          {deck.title}
        </span>
        <span className="mt-1 block text-[10px] font-semibold text-white/36">
          {deck.type} - {deck.cards.length} cards
        </span>
      </span>
      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[9px] font-black text-white/42">
        {deck.required ? 'Required' : 'Optional'}
      </span>
    </div>
  )
}

function SelectableMediaRow({
  image,
  meta,
  onClick,
  selected,
  title,
}: {
  image: string
  meta: string
  onClick: () => void
  selected: boolean
  title: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-v3-guides-indicator="selectable-media-row"
      className={[
        'grid grid-cols-[64px_1fr_auto] items-center gap-3 rounded-[10px] border bg-[#111821] p-3 text-left transition',
        selected ? 'border-cyan-300/55' : 'border-white/10',
      ].join(' ')}
    >
      <span className="relative h-16 overflow-hidden rounded-[8px] bg-black">
        <Image unoptimized src={image} alt="" fill sizes="64px" className="object-cover" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-black text-white">
          {title}
        </span>
        <span className="mt-1 block truncate text-xs font-semibold text-white/40">
          {meta}
        </span>
      </span>
      <span className="text-cyan-300">{selected ? <CheckIcon /> : '+'}</span>
    </button>
  )
}

function SearchInput({
  onChange,
  placeholder,
  value,
}: {
  onChange?: (value: string) => void
  placeholder: string
  value?: string
}) {
  return (
    <label
      className="relative block"
      data-v3-guides-indicator="search-input"
      data-feature-guide-target="guides.library_search"
    >
      <span className="sr-only">{placeholder}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/28"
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
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        placeholder={placeholder}
        className="h-12 w-full rounded-[8px] border border-white/10 bg-[#111821] pl-10 pr-3 text-sm font-semibold text-white outline-none transition placeholder:text-white/28 focus:border-cyan-300/70"
      />
    </label>
  )
}

function InfoPair({ label, value }: { label: string; value: string }) {
  return (
    <div
      className="rounded-[8px] border border-white/10 bg-white/[0.035] p-3"
      data-v3-guides-indicator="info-pair"
    >
      <p className="text-[9px] font-black uppercase tracking-[0.16em] text-white/28">
        {label}
      </p>
      <p className="mt-2 font-black text-white">{value}</p>
    </div>
  )
}

function InfoBox({ children }: { children: ReactNode }) {
  return (
    <div
      className="rounded-[10px] border border-cyan-300/18 bg-cyan-300/8 p-3 text-xs font-semibold leading-5 text-white/52"
      data-v3-guides-indicator="info-box"
    >
      {children}
    </div>
  )
}

function PrimaryButton({
  children,
  disabled = false,
  onClick,
}: {
  children: ReactNode
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-v3-guides-indicator="primary-button"
      className="tap-press h-12 rounded-[10px] bg-cyan-300 text-sm font-black text-black shadow-[0_0_24px_rgba(34,211,238,0.22)] transition hover:bg-cyan-200 disabled:cursor-wait disabled:opacity-60"
    >
      {children}
    </button>
  )
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m5 12 4 4L19 6" />
    </svg>
  )
}

function HeartIcon() {
  return (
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
      <path d="M20.8 4.6c-1.8-1.7-4.7-1.6-6.4.2L12 7.2 9.6 4.8C7.9 3 5 2.9 3.2 4.6c-2 1.9-2.1 5.1-.2 7.1L12 21l9-9.3c1.9-2 1.8-5.2-.2-7.1Z" />
    </svg>
  )
}

function EditIcon() {
  return (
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
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}

function InfoIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7h.01" />
    </svg>
  )
}
