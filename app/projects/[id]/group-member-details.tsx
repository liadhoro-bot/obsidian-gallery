import Image from 'next/image'
import type { GroupProjectDetails } from '../../../lib/group-projects/server'
import styles from './project-detail-silver.module.css'

type Props = {
  details: GroupProjectDetails
  unitCount: number
}

// Details tab for a group project member: the host's project content, read-only.
export default function GroupMemberDetails({ details, unitCount }: Props) {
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
        </div>
      </section>

      {details.palette && details.palette.paints.length > 0 ? (
        <section className={styles.panel}>
          <p className={styles.eyebrow}>Palette{details.palette.name ? ` · ${details.palette.name}` : ''}</p>
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {details.palette.paints.map((paint, index) => (
              <li key={`${paint.name}-${index}`} className="flex items-center gap-2 text-sm">
                <span
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 rounded-full border border-white/20"
                  style={{ background: paint.hex ?? '#444' }}
                />
                <span className="truncate">{paint.name}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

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

      {details.images.length > 0 ? (
        <section className={styles.panel}>
          <p className={styles.eyebrow}>Gallery</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {details.images.map((image) => (
              <a
                key={image.id}
                href={image.url}
                target="_blank"
                rel="noreferrer"
                className="relative block aspect-square overflow-hidden rounded-[6px] bg-black"
              >
                <Image src={image.url} alt={image.alt ?? ''} fill sizes="140px" className="object-cover" />
              </a>
            ))}
          </div>
        </section>
      ) : null}
    </>
  )
}
