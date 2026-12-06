'use client'

import Image from 'next/image'
import { useState, useTransition } from 'react'
import PrefetchLink from '../../components/prefetch-link'
import UnitListView from '../../../components/units/unit-list-view'
import UnitTile from '../../../components/units/unit-tile'
import ProjectAddUnitTab from './project-add-unit-tab'
import { hideGroupEntryAction } from './group-actions'
import type { GroupProjectUnit, GroupRole, GroupStatus } from '../../../lib/group-projects/server'
import styles from './project-detail-silver.module.css'

type Props = {
  units: GroupProjectUnit[]
  projectId: string
  role: GroupRole
  status: GroupStatus
  justJoined: boolean
  addUnitAction: (formData: FormData) => Promise<void>
}

// Units tab of a group project: one list, the viewer's own units first (full
// controls, open the normal unit page), then everyone else's (read-only).
export default function GroupUnitsTab({
  units,
  projectId,
  role,
  status,
  justJoined,
  addUnitAction,
}: Props) {
  const canAdd = status === 'open'
  const myUnits = units.filter((unit) => unit.isMine)
  const [showAddUnit, setShowAddUnit] = useState(canAdd && justJoined && myUnits.length === 0)
  const [isPending, startTransition] = useTransition()
  const [hiddenIds, setHiddenIds] = useState<string[]>([])

  const visible = units.filter((unit) => !hiddenIds.includes(unit.id))
  const mine = visible.filter((unit) => unit.isMine)
  const others = visible.filter((unit) => !unit.isMine)

  function hide(unit: GroupProjectUnit) {
    if (!window.confirm(`Remove "${unit.name}" from this project? It stays in ${unit.ownerName}'s account.`)) return
    setHiddenIds((current) => [...current, unit.id])
    startTransition(async () => {
      try {
        await hideGroupEntryAction(projectId, unit.id)
      } catch {
        setHiddenIds((current) => current.filter((id) => id !== unit.id))
      }
    })
  }

  const headerExtras = (
    <>
      {justJoined ? (
        <p className="mb-4 rounded-[8px] border border-[color:var(--og-brass-500)]/40 bg-[color:var(--og-brass-500)]/10 p-3 text-sm">
          You joined the project. Add your unit below; everyone in the project will see it.
        </p>
      ) : null}

      {!canAdd ? (
        <p className="mb-4 text-sm text-[color:var(--og-text-secondary)]">
          {status === 'closed'
            ? 'This project is closed to new units. You can still work on the ones you added.'
            : 'This project is archived.'}
        </p>
      ) : null}

      {showAddUnit ? (
        <ProjectAddUnitTab
          projectId={projectId}
          addUnitAction={addUnitAction}
          onClose={() => setShowAddUnit(false)}
        />
      ) : null}

      {visible.length === 0 && !showAddUnit ? (
        <p className="mt-4 text-[color:var(--og-text-secondary)]">No units yet.</p>
      ) : null}
    </>
  )

  const hrefFor = (unit: GroupProjectUnit) =>
    unit.isMine ? `/units/${unit.id}?preview=1` : `/projects/${projectId}/entries/${unit.id}?preview=1`
  const removeFor = (unit: GroupProjectUnit) =>
    role === 'host' && !unit.isMine && !isPending ? () => hide(unit) : undefined

  // Your units first, then everyone else's, in either layout.
  function renderSections(renderGroup: (group: GroupProjectUnit[]) => React.ReactNode) {
    return (
      <div className="space-y-3">
        {mine.length > 0 && others.length > 0 ? <p className={styles.eyebrow}>Your units</p> : null}
        {mine.length > 0 ? renderGroup(mine) : null}
        {others.length > 0 ? <p className={`${styles.eyebrow} pt-2`}>Everyone&apos;s units</p> : null}
        {others.length > 0 ? renderGroup(others) : null}
      </div>
    )
  }

  return (
    <section className={`${styles.unitViewSection} mt-3`} data-feature-guide-target="projects.detail.units">
      <UnitListView
        units={visible.map((unit) => ({ id: unit.id, name: unit.name, imageUrl: unit.imageUrl }))}
        surface="group_project_units"
        emptyMessage="No units yet."
        renderCards={() =>
          renderSections((group) =>
            group.map((unit) => (
              <UnitRow key={unit.id} unit={unit} href={hrefFor(unit)} onRemove={removeFor(unit)} />
            ))
          )
        }
        renderTiles={() =>
          renderSections((group) => (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {group.map((unit) => {
                const onRemove = removeFor(unit)
                return (
                  <UnitTile
                    key={unit.id}
                    unit={{
                      id: unit.id,
                      name: unit.name,
                      imageUrl: unit.imageUrl,
                      href: hrefFor(unit),
                      subtitle: unit.isMine ? 'You' : unit.ownerName,
                      action: onRemove ? (
                        <button
                          type="button"
                          onClick={onRemove}
                          className="rounded-full border border-white/15 bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white/80"
                        >
                          Remove
                        </button>
                      ) : undefined,
                    }}
                  />
                )
              })}
            </div>
          ))
        }
        header={(toggle) => (
          <>
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="text-xl">Project Units</h2>
              <div className="flex shrink-0 items-center gap-2">
                {visible.length > 0 ? toggle : null}
                {canAdd ? (
                  <button
                    type="button"
                    onClick={() => setShowAddUnit((current) => !current)}
                    className={`${styles.iconControl} tap-press tap-target shrink-0`}
                    aria-label={showAddUnit ? 'Close add unit form' : 'Add unit'}
                    title={showAddUnit ? 'Close' : 'Add unit'}
                  >
                    <span>{showAddUnit ? '×' : '+'}</span>
                  </button>
                ) : null}
              </div>
            </div>
            {headerExtras}
          </>
        )}
      />
    </section>
  )
}

function UnitRow({
  unit,
  href,
  onRemove,
}: {
  unit: GroupProjectUnit
  href: string
  onRemove?: () => void
}) {
  return (
    <div className="relative">
      <PrefetchLink
        href={href}
        className={`${styles.unitRowCard} flex transition active:scale-[0.98] active:opacity-70`}
      >
        <div className="relative min-h-[110px] w-[30%]">
          {unit.imageUrl ? (
            <>
              <Image src={unit.imageUrl} alt={unit.name} fill sizes="120px" className="object-cover" />
              <div className={styles.unitImageOverlay} />
            </>
          ) : (
            <div className={styles.projectHeroFallback} />
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold text-[color:var(--og-text-primary)]">{unit.name}</p>
            <p className="mt-1 flex items-center gap-2 text-xs opacity-70">
              {unit.ownerAvatarUrl ? (
                <Image
                  src={unit.ownerAvatarUrl}
                  alt=""
                  width={18}
                  height={18}
                  className="h-[18px] w-[18px] rounded-full object-cover"
                />
              ) : null}
              <span className="truncate">{unit.isMine ? 'You' : unit.ownerName}</span>
            </p>
          </div>

          <div className="mt-3">
            <p className="text-[11px] font-semibold text-[color:var(--og-brass-500)]">
              PROGRESS: {unit.progressPercent}%
            </p>
            <div className={`${styles.progressTrack} mt-1.5`}>
              <div className={styles.progressFill} style={{ width: `${unit.progressPercent}%` }} />
            </div>
          </div>
        </div>
      </PrefetchLink>

      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          className="absolute left-2 top-2 rounded-full border border-white/15 bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white/80"
        >
          Remove
        </button>
      ) : null}
    </div>
  )
}
