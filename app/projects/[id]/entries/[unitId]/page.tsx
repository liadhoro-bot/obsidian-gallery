import Image from 'next/image'
import { notFound, redirect } from 'next/navigation'
import BackButton from '../../../../components/back-button'
import { createClient, getSessionUser } from '../../../../../utils/supabase/server'
import { getGroupEntryDetail, getGroupProjectAccess } from '../../../../../lib/group-projects/server'
import styles from '../../project-detail-silver.module.css'

type EntryPageProps = {
  params: Promise<{ id: string; unitId: string }>
}

// Read-only view of another member's unit in a group project: photos, stage
// progress and paints. Notes stay private to the painter.
export default async function GroupEntryPage({ params }: EntryPageProps) {
  const { id, unitId } = await params
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/projects/${id}/entries/${unitId}?preview=1`)}&preview=1`)
  }

  const access = await getGroupProjectAccess(id, user.id)
  if (!access) notFound()

  const entry = await getGroupEntryDetail(access, user.id, unitId)
  if (!entry) notFound()
  if (entry.unit.isMine) redirect(`/units/${unitId}?preview=1`)

  const { unit, images, stages, paints } = entry
  const cover = images[0] ?? null
  const gallery = images.slice(1)

  return (
    <main className={styles.projectDetailSilver}>
      <div className={styles.projectDetailClient}>
        <div className={styles.projectHero}>
          {cover ? (
            <Image src={cover.url} alt={cover.alt || unit.name} fill sizes="(max-width: 768px) 100vw, 420px" priority className="object-cover" />
          ) : (
            <div className={styles.projectHeroFallback} />
          )}
          <div className={styles.projectHeroOverlay} />
          <div className={styles.heroControls}>
            <BackButton fallbackHref={`/projects/${id}?tab=units&preview=1`} className={styles.headerControl} />
          </div>
          <div className={styles.heroTitle}>
            <p className={styles.eyebrow}>Unit by {unit.ownerName}</p>
            <h1>{unit.name}</h1>
          </div>
        </div>

        <div className={`${styles.detailsStack} mt-4`}>
          <section className={styles.panel}>
            <p className={styles.eyebrow}>Progress</p>
            <p className="mt-3 text-[11px] font-semibold text-[color:var(--og-brass-500)]">
              PROGRESS: {unit.progressPercent}%
            </p>
            <div className={`${styles.progressTrack} mt-1.5`}>
              <div className={styles.progressFill} style={{ width: `${unit.progressPercent}%` }} />
            </div>
            {stages.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {stages.map((stage) => (
                  <li key={stage.key} className="flex items-center gap-2 text-sm">
                    <span aria-hidden="true">{stage.done ? '✓' : '○'}</span>
                    <span className={stage.done ? '' : 'text-white/60'}>{stage.label}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {entry.modelCount ? (
              <p className="mt-4 text-sm text-white/70">
                {entry.modelCount} {entry.modelCount === 1 ? 'model' : 'models'}
              </p>
            ) : null}
          </section>

          {paints.length > 0 ? (
            <section className={styles.panel}>
              <p className={styles.eyebrow}>Paints used</p>
              <ul className="mt-3 grid grid-cols-2 gap-2">
                {paints.map((paint, index) => (
                  <li key={`${paint.brand}-${paint.name}-${index}`} className="flex items-center gap-2 text-sm">
                    <span
                      aria-hidden="true"
                      className="h-5 w-5 shrink-0 rounded-full border border-white/20"
                      style={{ background: paint.hex ?? '#444' }}
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{paint.name}</span>
                      {paint.brand ? <span className="block truncate text-xs text-white/50">{paint.brand}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {gallery.length > 0 ? (
            <section className={styles.panel}>
              <p className={styles.eyebrow}>Photos</p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {gallery.map((image) => (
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
        </div>
      </div>
    </main>
  )
}
