'use client'

import Image from 'next/image'
import dynamic from 'next/dynamic'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import { useState, useTransition } from 'react'
import BackButton from '../../components/back-button'
import { findVisibleFeatureGuideIndex } from '../../components/feature-guide-navigation'
import V3PerfIndicator from '../../components/v3-perf-indicator'
import ProjectDetailTabs from './project-detail-tabs'
import ProjectDetailsTab from './project-details-tab'
import ProjectUnitsTab from './project-units-tab'
import GroupUnitsTab from './group-units-tab'
import GroupProjectMenu from './group-project-menu'
import GroupDataRow from './group-data-row'
import GroupMemberDetails from './group-member-details'
import type {
  GroupProjectDetails,
  GroupProjectUnit,
  GroupRole,
  GroupStatus,
} from '../../../lib/group-projects/server'
import DeleteProjectCard from './delete-project-card'
import FeatureOnDashboardButton from '../../components/feature-on-dashboard-button'
import { setProjectFeatured } from './actions'
import type {
  ProjectImage,
  ProjectNote,
  ProjectRow,
  ProjectTheme,
  ProjectUnit,
  SerializableError,
  UnitImage,
  UnitStage,
} from './types'
import type { GalleryUploadResult } from '../../../utils/images/gallery-upload'
import type { EntityLink } from '../../bitz-box/bitz-types'
import type { FeatureGuideEntry } from '../../components/feature-guide-types'
import styles from './project-detail-silver.module.css'

const FeatureGuideTour = dynamic(() => import('../../components/feature-guide-tour'), {
  ssr: false,
})

type Props = {
  activeTab: ProjectDetailTab
  project: ProjectRow | null
  projectTheme: ProjectTheme | null
  projectError: SerializableError | null
  projectId: string
  featuredProjectImage: ProjectImage | null
  isProjectFeatured: boolean
  projectImages: ProjectImage[]
  projectNotes: ProjectNote[]
  projectReferences: EntityLink[]
  projectUnitCount: number
  projectTotalSessionSeconds: number
  units: ProjectUnit[]
  unitsError: SerializableError | null
  allStagesError: SerializableError | null
  allUnitImagesError: SerializableError | null
  projectImagesError: SerializableError | null
  stagesByUnitId: Record<string, UnitStage[]>
  imagesByUnitId: Record<string, UnitImage[]>
  addUnitAction: (formData: FormData) => Promise<void>
  updateProjectHeaderAction: (formData: FormData) => Promise<void>
  setFeaturedUnitAction: (formData: FormData) => Promise<void>
  uploadProjectImageAction: (formData: FormData) => Promise<GalleryUploadResult | void>
  setFeaturedProjectImageAction: (formData: FormData) => Promise<void>
  deleteProjectImageAction: (formData: FormData) => Promise<void>
  reorderProjectImagesAction: (projectId: string, orderedAssetIds: string[]) => Promise<void>
  deleteProjectAction: (formData: FormData) => Promise<void>
  featureGuides?: FeatureGuideEntry[]
  group?: GroupProjectView | null
}

export type GroupProjectView = {
  role: GroupRole
  status: GroupStatus
  hostName: string
  memberCount: number
  inviteToken: string | null
  units: GroupProjectUnit[]
  justJoined: boolean
  /** Set for members only: the host's content, shown read-only. */
  memberDetails: GroupProjectDetails | null
}

export type ProjectDetailTab = 'details' | 'units'

export default function ProjectDetailClient({
  activeTab,
  project,
  projectTheme,
  projectError,
  projectId,
  featuredProjectImage,
  isProjectFeatured,
  projectImages,
  projectNotes,
  projectReferences,
  projectUnitCount,
  projectTotalSessionSeconds,
  units,
  unitsError,
  projectImagesError,
  stagesByUnitId,
  imagesByUnitId,
  addUnitAction,
  updateProjectHeaderAction,
  uploadProjectImageAction,
  setFeaturedProjectImageAction,
  deleteProjectImageAction,
  reorderProjectImagesAction,
  deleteProjectAction,
  featureGuides = [],
  group = null,
}: Props) {
  const isGroupMember = group?.role === 'member'
  const router = useRouter()
  const [isEditingHeader, setIsEditingHeader] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [activeGuideIndex, setActiveGuideIndex] = useState<number | null>(null)
  const projectName = project?.name || 'Untitled Project'
  const activeGuide =
    activeGuideIndex === null ? null : featureGuides[activeGuideIndex] ?? null

  function handleUpdateHeader(formData: FormData) {
    startTransition(async () => {
      await updateProjectHeaderAction(formData)
      setIsEditingHeader(false)
      router.refresh()
    })
  }

  return (
    <div className={styles.projectDetailClient}>
      <V3PerfIndicator surface="project-detail" detail={activeTab} />
      <div className={styles.projectHero}>
        {featuredProjectImage ? (
          <Image
            src={featuredProjectImage.image_url}
            alt={featuredProjectImage.alt_text || projectName}
            fill
            sizes="(max-width: 768px) 100vw, 420px"
            priority
            fetchPriority="high"
            className="object-cover"
          />
        ) : (
          <div className={styles.projectHeroFallback} />
        )}

        <div className={styles.projectHeroOverlay} />

        <div className={styles.heroControls}>
          <BackButton fallbackHref="/projects" className={styles.headerControl} />

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-expanded={activeGuide !== null}
              aria-label="Show project explanation"
              data-feature-guide-launcher-button="true"
              onClick={() => {
                if (featureGuides.length) {
                  setActiveGuideIndex(
                    findVisibleFeatureGuideIndex(featureGuides, null, 1) ?? 0
                  )
                }
              }}
              className={styles.secondaryButton}
            >
              <span>?</span>
            </button>

            {group ? (
              <GroupProjectMenu
                projectId={projectId}
                role={group.role}
                status={group.status}
                inviteToken={group.inviteToken}
              />
            ) : null}

            {isGroupMember ? null : (
              <button
                type="button"
                onClick={() => setIsEditingHeader((current) => !current)}
                className={styles.secondaryButton}
              >
                <span>{isEditingHeader ? 'Close' : 'Edit'}</span>
              </button>
            )}
          </div>
        </div>

        <div className={`${styles.heroTitle} flex items-end justify-between gap-3`}>
          <div className="min-w-0">
            <p className={styles.eyebrow}>
              {group ? 'Group Project' : 'Project Detail'}
            </p>
            <h1 data-feature-guide-target="projects.detail.page">
              {projectName}
            </h1>
          </div>
          {project && !isGroupMember ? (
            <FeatureOnDashboardButton
              entityLabel="project"
              isFeatured={isProjectFeatured}
              onToggle={(nextFeatured) => setProjectFeatured(projectId, nextFeatured)}
            />
          ) : null}
        </div>
      </div>

      {isEditingHeader && !isGroupMember ? (
        <section className={`${styles.editPanel} mt-4`}>
          <form action={handleUpdateHeader}>
            <input type="hidden" name="projectId" value={projectId} />

            <div className="space-y-3">
              <div className={styles.formField}>
                <label className="mb-1 block">
                  Name
                </label>
                <input
                  name="name"
                  defaultValue={projectName}
                  required
                  className="px-3 py-2"
                />
              </div>

              <div className={styles.formField}>
                <label className="mb-1 block">
                  Description
                </label>
                <textarea
                  name="description"
                  defaultValue={project?.description || ''}
                  rows={3}
                  className="px-3 py-2"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={isPending}
                  className={`${styles.primaryButton} inline-flex items-center justify-center gap-2 px-4 py-2 font-bold disabled:cursor-not-allowed disabled:opacity-70`}
                >
                  {isPending ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  ) : null}
                  <span>{isPending ? 'Saving...' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsEditingHeader(false)}
                  className={`${styles.secondaryAction} px-4 py-2 font-bold`}
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>

          <div className="mt-4 border-t border-[color:var(--og-border-subtle)] pt-4">
            <DeleteProjectCard
              projectId={projectId}
              deleteProjectAction={deleteProjectAction}
            />
          </div>
        </section>
      ) : null}

      <ProjectDetailTabs activeTab={activeTab} projectId={projectId} />

      {projectError ? (
        <pre className="mt-5 whitespace-pre-wrap rounded bg-red-100 p-4 text-sm text-black">
          {JSON.stringify(projectError, null, 2)}
        </pre>
      ) : null}

      {activeTab === 'details' && group?.memberDetails ? (
        <div className={styles.detailsStack}>
          <GroupMemberDetails
            projectId={projectId}
            details={group.memberDetails}
            unitCount={projectUnitCount}
            yourUnitCount={group.units.filter((unit) => unit.isMine).length}
            dataSlot={
              <GroupDataRow
                role={group.role}
                hostName={group.hostName}
                memberCount={group.memberCount}
                status={group.status}
              />
            }
          />
        </div>
      ) : null}

      {activeTab === 'details' && !group?.memberDetails ? (
        <ProjectDetailsTab
          dataSlot={
            group ? (
              <GroupDataRow
                role={group.role}
                hostName={group.hostName}
                memberCount={group.memberCount}
                status={group.status}
              />
            ) : null
          }
          project={project}
          projectTheme={projectTheme}
          projectId={projectId}
          projectUnitCount={projectUnitCount}
          projectTotalSessionSeconds={projectTotalSessionSeconds}
          projectImages={projectImages}
          projectNotes={projectNotes}
          projectReferences={projectReferences}
          projectImagesError={projectImagesError}
          uploadProjectImageAction={uploadProjectImageAction}
          setFeaturedProjectImageAction={setFeaturedProjectImageAction}
          deleteProjectImageAction={deleteProjectImageAction}
          reorderProjectImagesAction={reorderProjectImagesAction}
        />
      ) : null}

      {activeTab === 'units' && group ? (
        <GroupUnitsTab
          units={group.units}
          projectId={projectId}
          role={group.role}
          status={group.status}
          justJoined={group.justJoined}
          addUnitAction={addUnitAction}
        />
      ) : null}

      {activeTab === 'units' && !group ? (
        <ProjectUnitsTab
          units={units}
          unitsError={unitsError}
          stagesByUnitId={stagesByUnitId}
          imagesByUnitId={imagesByUnitId}
          projectId={projectId}
          addUnitAction={addUnitAction}
        />
      ) : null}

      {activeGuide ? (
        <FeatureGuideTour
          activeIndex={activeGuideIndex ?? 0}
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
    </div>
  )
}
