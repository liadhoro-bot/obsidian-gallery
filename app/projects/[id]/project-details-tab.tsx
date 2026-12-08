import ProjectPaletteCard from './project-palette-card'
import ProjectGalleryCardLazy from './project-gallery-card-lazy'
import type {
  ProjectImage,
  ProjectNote,
  ProjectRow,
  ProjectTheme,
  SerializableError,
} from './types'
import type { GalleryUploadResult } from '../../../utils/images/gallery-upload'
import styles from './project-detail-silver.module.css'
import AssignedContentCard from '../../guides/shared/assigned-content-card'
import ReferencesList from '../../bitz-box/references-list'
import type { EntityLink } from '../../bitz-box/bitz-types'
import ProjectNotesCard from './project-notes-card'

type Props = {
  project: ProjectRow | null
  projectTheme: ProjectTheme | null
  projectId: string
  projectUnitCount: number
  projectTotalSessionSeconds: number
  projectImages: ProjectImage[]
  projectNotes: ProjectNote[]
  projectReferences: EntityLink[]
  projectImagesError: SerializableError | null
  uploadProjectImageAction: (formData: FormData) => Promise<GalleryUploadResult | void>
  setFeaturedProjectImageAction: (formData: FormData) => Promise<void>
  deleteProjectImageAction: (formData: FormData) => Promise<void>
  reorderProjectImagesAction: (projectId: string, orderedAssetIds: string[]) => Promise<void>
  /** Extra rows inside the Project Data card (a group project's host and members). */
  dataSlot?: React.ReactNode
}

function formatSessionDuration(seconds: number) {
  if (!seconds) return '0h 00m'

  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)

  return `${hours}h ${minutes.toString().padStart(2, '0')}m`
}

export default function ProjectDetailsTab({
  project,
  projectTheme,
  projectId,
  projectUnitCount,
  projectTotalSessionSeconds,
  projectImages,
  projectNotes,
  projectReferences,
  projectImagesError,
  uploadProjectImageAction,
  setFeaturedProjectImageAction,
  deleteProjectImageAction,
  reorderProjectImagesAction,
  dataSlot,
}: Props) {
  return (
    <div className={styles.detailsStack}>
      <section className={styles.panel}>
        <p className={styles.eyebrow}>
          Description
        </p>
        <p className="mt-3 whitespace-pre-line text-sm leading-6">
          {project?.description || 'No description'}
        </p>
      </section>

      <section className={styles.panel}>
        <p className={styles.eyebrow}>
          Project Data
        </p>
        <div className={styles.metricGrid}>
          <div className={styles.metric}>
            <p>
              Units
            </p>
            <p className="mt-2 truncate">
              {projectUnitCount}
            </p>
          </div>

          <div className={styles.metric}>
            <p>
              Time Spent
            </p>
            <p className="mt-2 truncate">
              {formatSessionDuration(projectTotalSessionSeconds)}
            </p>
          </div>
        </div>
        {dataSlot}
      </section>

      <ProjectPaletteCard theme={projectTheme} projectId={projectId} />

      <AssignedContentCard targetType="project" targetId={projectId} />

      <ProjectNotesCard key={projectNotes.map((note) => note.id).join(',')} projectId={projectId} notes={projectNotes} />

      <section className={styles.panel} data-project-indicator="project-references">
        <p className={styles.eyebrow}>References</p>
        <div className="mt-3">
          <ReferencesList target={{ type: 'project', id: projectId }} links={projectReferences} />
        </div>
      </section>

      <ProjectGalleryCardLazy
        project={project}
        projectId={projectId}
        projectImages={projectImages}
        projectImagesError={projectImagesError}
        uploadProjectImageAction={uploadProjectImageAction}
        setFeaturedProjectImageAction={setFeaturedProjectImageAction}
        deleteProjectImageAction={deleteProjectImageAction}
        reorderProjectImagesAction={reorderProjectImagesAction}
      />
    </div>
  )
}
