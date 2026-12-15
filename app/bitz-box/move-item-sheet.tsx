'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { OgDialog, OgDialogAction } from '@/src/components/v3'
import { addBitToGuide, loadMoveTargets, loadMyGuides, moveItem, type GuideFolderOption, type GuideOption } from './actions'
import type { BitzItem, BitzKind, BitzTarget, MoveTargets } from './bitz-types'
import { parseVideoLink } from '@/lib/video-links'
import styles from './move-item-sheet.module.css'

const kindLabel: Record<BitzKind, string> = {
  picture: 'picture',
  note: 'note',
  paints: 'paint list',
  link: 'link',
}

type Tab = BitzTarget['type'] | 'guide'

export type AddedToGuide = { guideId: string; guideTitle: string; guideCount: number; cardName: string; isNew: boolean }

// What the item becomes once it lands, so filing is never a guess.
function becomesText(kind: BitzKind, type: BitzTarget['type'], inspiration: boolean) {
  if (kind === 'picture') return inspiration ? 'Goes to its Gallery · Inspiration / Art.' : 'Goes to its Gallery · Progress / Snapshots.'
  if (kind === 'note') return type === 'unit' ? 'Goes to its Painting Notes.' : 'Goes to the project’s Notes.'
  if (kind === 'paints') return type === 'unit' ? 'Joins the unit’s palette (or becomes it).' : 'Joins the project palette (or becomes it).'
  return 'Goes to its References.'
}

// What the bit becomes inside a guide.
function guideCardText(item: BitzItem) {
  if (item.kind === 'note') return 'Becomes a Step card at the end of the guide.'
  if (item.kind === 'paints') return 'Becomes a Paints card at the end of the guide.'
  if (item.kind === 'picture') return 'Becomes a Big Image card at the end of the guide.'
  const video = parseVideoLink(item.url)
  if (video?.provider === 'instagram' && item.linkKind !== 'video') return 'A video becomes a Video card, a photo a Big Image card with the link in its notes.'
  if (video) return 'Becomes a Video card at the end of the guide.'
  return item.thumbnailUrl
    ? 'Becomes a Big Image card with the link in its notes.'
    : 'Becomes a Step card with the link in its notes.'
}

function suggestedTitle(item: BitzItem) {
  if (item.kind === 'paints') return item.name
  if (item.kind === 'link') return item.title ?? ''
  if (item.kind === 'picture') return item.caption ?? ''
  const first = item.body.trim().split('\n')[0] ?? ''
  return first.length <= 60 ? first : ''
}

// Cache across opens within a page view; the lists rarely change mid-visit.
let targetsCache: MoveTargets | null = null
let guidesCache: { guides: GuideOption[]; folders: GuideFolderOption[] } | null = null

export default function MoveItemSheet({
  open,
  kind,
  itemId,
  bit,
  mode = 'file',
  current,
  isProgressPicture = false,
  onClose,
  onMoved,
  onAddedToGuide,
}: {
  open: boolean
  kind: BitzKind
  itemId: string
  // The whole Bitz Box item: when given, a Guides tab joins Units and Projects.
  bit?: BitzItem
  // "file" from the Bitz Box, "move" from a unit or project.
  mode?: 'file' | 'move'
  current?: BitzTarget | null
  isProgressPicture?: boolean
  onClose: () => void
  onMoved?: (targetName: string) => void
  onAddedToGuide?: (result: AddedToGuide) => void
}) {
  const [targets, setTargets] = useState<MoveTargets | null>(targetsCache)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('unit')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<BitzTarget | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isMoving, startMoving] = useTransition()

  // Guides tab
  const withGuides = Boolean(bit) && mode === 'file'
  const [guideData, setGuideData] = useState(guidesCache)
  const [guideError, setGuideError] = useState<string | null>(null)
  const [checked, setChecked] = useState<Set<string>>(() => new Set())
  const [openFolders, setOpenFolders] = useState<Set<string>>(() => new Set())
  const [newGuide, setNewGuide] = useState(false)
  const [newTitle, setNewTitle] = useState(() => (bit ? suggestedTitle(bit) : ''))

  useEffect(() => {
    if (!open || targetsCache) return
    let cancelled = false
    void loadMoveTargets().then((result) => {
      if (cancelled) return
      if (result.ok) {
        targetsCache = result.targets
        setTargets(result.targets)
      } else setLoadError(result.error)
    })
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!open || !withGuides || tab !== 'guide') return
    let cancelled = false
    void loadMyGuides().then((result) => {
      if (cancelled) return
      if (result.ok) {
        guidesCache = { guides: result.guides, folders: result.folders }
        setGuideData(guidesCache)
        if (!result.guides.length) setNewGuide(true)
      } else if (!guidesCache) setGuideError(result.error)
    })
    return () => {
      cancelled = true
    }
  }, [open, tab, withGuides])

  const rows = useMemo(() => {
    if (!targets || tab === 'guide') return []
    const needle = query.trim().toLowerCase()
    const list =
      tab === 'unit'
        ? targets.units.map((unit) => ({ id: unit.id, name: unit.name, imageUrl: unit.imageUrl, sub: unit.projectName }))
        : targets.projects.map((project) => ({ id: project.id, name: project.name, imageUrl: project.imageUrl, sub: null as string | null }))
    return list
      .filter((row) => !(current && current.type === tab && current.id === row.id))
      .filter((row) => !needle || row.name.toLowerCase().includes(needle) || row.sub?.toLowerCase().includes(needle))
      .slice(0, 60)
  }, [current, query, tab, targets])

  // Guides grouped by folder; a search opens every folder with a match.
  const guideGroups = useMemo(() => {
    if (!guideData) return null
    const needle = query.trim().toLowerCase()
    const matching = guideData.guides.filter((guide) => !needle || guide.title.toLowerCase().includes(needle))
    const folderIds = new Set(guideData.folders.map((folder) => folder.id))
    const folders = guideData.folders
      .map((folder) => ({ ...folder, guides: matching.filter((guide) => guide.folderId === folder.id) }))
      .filter((folder) => folder.guides.length > 0)
    const loose = matching.filter((guide) => !guide.folderId || !folderIds.has(guide.folderId))
    return { folders, loose, searching: Boolean(needle) }
  }, [guideData, query])

  const selectedName = useMemo(() => {
    if (!selected || !targets) return null
    const list = selected.type === 'unit' ? targets.units : targets.projects
    return list.find((row) => row.id === selected.id)?.name ?? null
  }, [selected, targets])

  const checkedTitle = checked.size === 1 ? guideData?.guides.find((guide) => checked.has(guide.id))?.title ?? null : null

  function toggleGuide(id: string) {
    setChecked((currentSet) => {
      const next = new Set(currentSet)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleFolder(id: string) {
    setOpenFolders((currentSet) => {
      const next = new Set(currentSet)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function submit() {
    setError(null)
    if (tab === 'guide') {
      if (!bit) return
      const target = newGuide ? { newTitle } : { guideIds: [...checked] }
      if (newGuide ? !newTitle.trim() : !checked.size) return
      startMoving(async () => {
        const result = await addBitToGuide(bit.kind, bit.id, target)
        if (!result.ok) {
          setError(result.error)
          return
        }
        guidesCache = null
        onAddedToGuide?.({ ...result, isNew: newGuide })
        onClose()
      })
      return
    }
    if (!selected) return
    startMoving(async () => {
      const result = await moveItem(kind, itemId, selected)
      if (!result.ok) {
        setError(result.error)
        return
      }
      onMoved?.(result.targetName)
      onClose()
    })
  }

  const verb = mode === 'file' ? 'File' : 'Move'
  const tabs: Tab[] = withGuides ? ['unit', 'project', 'guide'] : ['unit', 'project']

  let actionLabel: string
  let ready: boolean
  if (tab === 'guide') {
    ready = newGuide ? Boolean(newTitle.trim()) : checked.size > 0
    actionLabel = isMoving
      ? 'Adding…'
      : newGuide
        ? 'Start the guide'
        : checked.size > 1
          ? `Add to ${checked.size} guides`
          : checkedTitle
            ? `Add to ${checkedTitle}`
            : 'Pick a guide'
  } else {
    ready = Boolean(selected)
    actionLabel = isMoving ? `${verb === 'File' ? 'Filing' : 'Moving'}…` : selectedName ? `${verb} to ${selectedName}` : `Pick a ${tab}`
  }

  function guideRow(guide: GuideOption) {
    const active = checked.has(guide.id)
    return (
      <li key={guide.id}>
        <button type="button" role="checkbox" aria-checked={active} className={styles.row} data-active={active} onClick={() => toggleGuide(guide.id)}>
          <span className={styles.thumb} aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {guide.imageUrl ? <img src={guide.imageUrl} alt="" loading="lazy" /> : guide.title.slice(0, 1)}
          </span>
          <span className={styles.rowText}>
            <strong>{guide.title}</strong>
          </span>
          <span className={styles.check} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12 5 5 9-10" />
            </svg>
          </span>
        </button>
      </li>
    )
  }

  function guidesPanel() {
    if (newGuide) {
      return (
        <>
          <input
            className={styles.search}
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            maxLength={120}
            placeholder="Name the new guide"
            aria-label="Guide name"
            autoFocus
          />
          {guideData?.guides.length ? (
            <button type="button" className={styles.textButton} onClick={() => setNewGuide(false)}>
              ‹ Back to my guides
            </button>
          ) : null}
        </>
      )
    }
    return (
      <>
        <div className={styles.searchRow}>
          <input
            type="search"
            className={styles.search}
            placeholder="Search your guides…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search"
          />
          <button type="button" className={styles.newButton} onClick={() => setNewGuide(true)}>
            + New guide
          </button>
        </div>
        {guideError ? <p className={styles.error}>{guideError}</p> : null}
        {!guideGroups && !guideError ? <p className={styles.muted}>Loading…</p> : null}
        {guideGroups ? (
          guideGroups.folders.length || guideGroups.loose.length ? (
            <ul className={styles.list}>
              {guideGroups.folders.map((folder) => {
                const expanded = guideGroups.searching || openFolders.has(folder.id)
                const picked = folder.guides.filter((guide) => checked.has(guide.id)).length
                return (
                  <li key={folder.id} className={styles.folder}>
                    <button type="button" className={styles.folderHead} aria-expanded={expanded} onClick={() => toggleFolder(folder.id)}>
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                      </svg>
                      <strong>{folder.name}</strong>
                      <small>{picked ? `${picked} of ${folder.guides.length}` : folder.guides.length}</small>
                      <svg className={styles.chevron} viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m9 5 7 7-7 7" />
                      </svg>
                    </button>
                    {expanded ? <ul className={styles.folderList}>{folder.guides.map(guideRow)}</ul> : null}
                  </li>
                )
              })}
              {guideGroups.loose.map(guideRow)}
            </ul>
          ) : (
            <p className={styles.muted}>{query ? 'Nothing matches that.' : 'No guides yet. Start a new one.'}</p>
          )
        ) : null}
      </>
    )
  }

  return (
    <OgDialog
      open={open}
      onClose={onClose}
      title={mode === 'file' ? `File this ${kindLabel[kind]}` : `Move this ${kindLabel[kind]}`}
      subtitle={
        mode === 'file'
          ? withGuides
            ? 'It moves out of The Bitz Box into a unit, a project or your guides.'
            : 'It moves out of The Bitz Box and becomes part of the unit or project.'
          : 'It leaves this page and moves to the one you pick.'
      }
      className={styles.dialog}
      actions={
        <OgDialogAction type="button" onClick={submit} disabled={!ready || isMoving}>
          {actionLabel}
        </OgDialogAction>
      }
    >
      <div className={styles.tabs} role="tablist" aria-label="Where to" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            data-active={tab === value}
            className={styles.tab}
            onClick={() => {
              setTab(value)
              setSelected(null)
              setQuery('')
              setError(null)
            }}
          >
            {value === 'unit' ? 'Units' : value === 'project' ? 'Projects' : 'Guides'}
          </button>
        ))}
      </div>

      {tab === 'guide' ? (
        guidesPanel()
      ) : (
        <>
          <input
            type="search"
            className={styles.search}
            placeholder={tab === 'unit' ? 'Search your units…' : 'Search your projects…'}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search"
          />

          {loadError ? <p className={styles.error}>{loadError}</p> : null}
          {!targets && !loadError ? <p className={styles.muted}>Loading…</p> : null}

          {targets ? (
            rows.length ? (
              <ul className={styles.list}>
                {rows.map((row) => {
                  const active = selected?.type === tab && selected.id === row.id
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        className={styles.row}
                        data-active={active}
                        aria-pressed={active}
                        onClick={() => setSelected({ type: tab as BitzTarget['type'], id: row.id })}
                      >
                        <span className={styles.thumb} aria-hidden="true">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {row.imageUrl ? <img src={row.imageUrl} alt="" loading="lazy" /> : row.name.slice(0, 1)}
                        </span>
                        <span className={styles.rowText}>
                          <strong>{row.name}</strong>
                          {row.sub ? <small>{row.sub}</small> : null}
                        </span>
                        <span className={styles.radio} aria-hidden="true" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className={styles.muted}>{query ? 'Nothing matches that.' : tab === 'unit' ? 'No units yet.' : 'No projects yet.'}</p>
            )
          ) : null}
        </>
      )}

      {tab === 'guide' && bit && (newGuide || checked.size) ? <p className={styles.becomes}>{guideCardText(bit)}</p> : null}
      {tab !== 'guide' && selected ? <p className={styles.becomes}>{becomesText(kind, selected.type, !isProgressPicture)}</p> : null}
      {error ? <p className={styles.error}>{error}</p> : null}
    </OgDialog>
  )
}
