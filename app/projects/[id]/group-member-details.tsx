'use client'

import Image from 'next/image'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import AssignedContentCard from '../../guides/shared/assigned-content-card'
import type { GroupProjectDetails } from '../../../lib/group-projects/server'
import styles from './project-detail-silver.module.css'

type Props = {
  projectId: string
  details: GroupProjectDetails
  unitCount: number
  yourUnitCount: number
  dataSlot?: React.ReactNode
}

type GalleryImage = GroupProjectDetails['images'][number]

// Details tab for a group project member: the host's project content, read-only,
// in the same order as a regular project.
export default function GroupMemberDetails({ projectId, details, unitCount, yourUnitCount, dataSlot }: Props) {
  const [viewing, setViewing] = useState<GalleryImage | null>(null)
  const halves = [
    {
      key: 'inspiration',
      title: 'Inspiration / Art',
      subtitle: 'reference art and scheme ideas from the host',
      empty: 'No inspiration yet.',
      images: details.images.filter((image) => !image.progress),
    },
    {
      key: 'progress',
      title: 'Progress / Snapshots',
      subtitle: 'work-in-progress and finished shots from the host',
      empty: 'No progress photos yet.',
      images: details.images.filter((image) => image.progress),
    },
  ]

  return (
    <>
      <section className={styles.panel}>
        <p className={styles.eyebrow}>Description</p>
        <p className="mt-3 whitespace-pre-line text-sm leading-6">
          {details.project.description || 'No description'}
        </p>
      </section>

      <section className={styles.panel}>
        <p className={styles.eyebrow}>Project Data</p>
        <div className={styles.metricGrid}>
          <div className={styles.metric}>
            <p>Units</p>
            <p className="mt-2 truncate">{unitCount}</p>
          </div>
          <div className={styles.metric}>
            <p>Your Units</p>
            <p className="mt-2 truncate">{yourUnitCount}</p>
          </div>
        </div>
        {dataSlot}
      </section>

      {details.palette && details.palette.paints.length > 0 ? (
        <section className={styles.panel}>
          <p className={styles.eyebrow}>Palette{details.palette.name ? ` · ${details.palette.name}` : ''}</p>
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {details.palette.paints.map((paint, index) => (
              <li key={`${paint.name}-${index}`} className="flex items-center gap-2 text-sm">
                <span
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 rounded-full border border-black/20"
                  style={{ background: paint.hex ?? '#444' }}
                />
                <span className="truncate">{paint.name}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <AssignedContentCard targetType="project" targetId={projectId} readOnly />

      {details.notes.length > 0 ? (
        <section className={styles.panel}>
          <p className={styles.eyebrow}>Notes from the host</p>
          <ul className="mt-3 space-y-3">
            {details.notes.map((note) => (
              <li key={note.id} className="whitespace-pre-line rounded-[6px] border border-black/10 bg-black/[0.04] p-3 text-sm leading-6">
                {note.body}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {halves.map((half) => (
        <section key={half.key} className={styles.panel}>
          <p className={styles.eyebrow}>{half.title}</p>
          <p className="mt-1 text-xs opacity-70">{half.subtitle}</p>
          {half.images.length > 0 ? (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {half.images.map((image) => (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => setViewing(image)}
                  aria-label="View picture"
                  className="relative block aspect-square overflow-hidden rounded-[6px] bg-black"
                >
                  <Image src={image.url} alt={image.alt ?? ''} fill sizes="140px" className="object-cover" />
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm opacity-70">{half.empty}</p>
          )}
        </section>
      ))}

      {viewing && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Picture"
              className="fixed inset-0 z-[1100] grid place-items-center bg-black/90 p-4"
              onClick={() => setViewing(null)}
            >
              <div className="relative h-[80dvh] w-full max-w-3xl">
                <Image src={viewing.url} alt={viewing.alt ?? ''} fill sizes="100vw" className="object-contain" />
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setViewing(null)}
                className={`${styles.iconControl} absolute right-4 top-4`}
              >
                <span>×</span>
              </button>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
