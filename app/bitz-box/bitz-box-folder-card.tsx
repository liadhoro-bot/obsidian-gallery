import Link from '@/app/components/navigation-feedback/navigation-link'
import styles from './bitz-box.module.css'

// The folder at the top of Projects. Not a project: it only appears once the
// painter has Quick Saved something, and never counts toward plan limits.
export default function BitzBoxFolderCard({ count, thumbnails }: { count: number; thumbnails: string[] }) {
  return (
    <Link href="/bitz-box" className={styles.folderCard} data-v3-projects-indicator="bitz-box">
      <span className={styles.folderCardStack} aria-hidden="true">
        {thumbnails.length ? (
          thumbnails.map((src, index) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" referrerPolicy="no-referrer" style={{ ['--i' as string]: index }} />
          ))
        ) : (
          <span className={styles.folderCardEmpty} />
        )}
      </span>
      <span className={styles.folderCardText}>
        <strong>The Bitz Box</strong>
        <small>
          {count} {count === 1 ? 'thing' : 'things'} to file · links, pictures, notes and paints
        </small>
      </span>
      <span className={styles.folderCardChevron} aria-hidden="true">›</span>
    </Link>
  )
}
