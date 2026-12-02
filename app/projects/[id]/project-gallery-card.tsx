'use client'

import dynamic from 'next/dynamic'
import { useMemo, useState } from 'react'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import MoveButton from '../../bitz-box/move-button'
import { isProgressImage } from '../../bitz-box/bitz-types'
import WorkbenchGallery from '../../components/gallery/workbench-gallery'
import type { ProjectImage, ProjectRow, SerializableError } from './types'
import type { GalleryUploadResult } from '../../../utils/images/gallery-upload'

export type ProjectGalleryCardProps = {
  project: ProjectRow | null
  projectId: string
  projectImages: ProjectImage[]
  projectImagesError: SerializableError | null
  uploadProjectImageAction: (formData: FormData) => Promise<GalleryUploadResult | void>
  setFeaturedProjectImageAction: (formData: FormData) => Promise<void>
  deleteProjectImageAction: (formData: FormData) => Promise<void>
  reorderProjectImagesAction: (projectId: string, orderedAssetIds: string[]) => Promise<void>
}

const MoveItemSheet = dynamic(() => import('../../bitz-box/move-item-sheet'), { ssr: false })

type ProjectGalleryImage = ProjectImage & {
  isFeatured: boolean
  isOptimistic?: boolean
}

function toGalleryImage(image: ProjectImage): ProjectGalleryImage {
  return { ...image, isFeatured: image.is_featured === true }
}

export default function ProjectGalleryCard({
  project,
  projectId,
  projectImages,
  projectImagesError,
  uploadProjectImageAction,
  setFeaturedProjectImageAction,
  deleteProjectImageAction,
  reorderProjectImagesAction,
}: ProjectGalleryCardProps) {
  const projectName = project?.name || 'Project'
  // Stable identity: the gallery re-adopts `images` whenever it changes.
  const images = useMemo(() => projectImages.map(toGalleryImage), [projectImages])
  const [moving, setMoving] = useState<ProjectGalleryImage | null>(null)
  const router = useRouter()

  if (projectImagesError) {
    return (
      <pre className="whitespace-pre-wrap rounded bg-red-100 p-4 text-sm text-black">
        {JSON.stringify(projectImagesError, null, 2)}
      </pre>
    )
  }

  const halves = [
    {
      kind: 'inspiration' as const,
      title: 'Inspiration / Art',
      subtitle: 'reference art, scheme ideas and the hero image',
      empty: 'No inspiration yet.',
      images: images.filter((image) => !isProgressImage(image)),
    },
    {
      kind: 'progress' as const,
      title: 'Progress / Snapshots',
      subtitle: 'work-in-progress and finished shots',
      empty: 'No progress photos yet.',
      images: images.filter((image) => isProgressImage(image)),
    },
  ]

  return (
    <>
      {halves.map((half) => (
        <WorkbenchGallery<ProjectGalleryImage>
          key={half.kind}
          images={half.images}
          title={half.title}
          subtitle={half.subtitle}
          emptyText={half.empty}
          samplerSourceType="project_gallery"
          getSrc={(image) => image.image_url}
          getAlt={(image) => image.alt_text || projectName}
          isPending={(image) => Boolean(image.isOptimistic)}
          createOptimisticImage={(_file, previewUrl) => ({
            id: `optimistic-${crypto.randomUUID()}`,
            image_url: previewUrl,
            alt_text: projectName,
            is_featured: false,
            isFeatured: false,
            isOptimistic: true,
          })}
          uploadImages={async (files, source) => {
            const formData = new FormData()
            formData.set('projectId', projectId)
            formData.set('uploadSource', source)
            formData.set('galleryKind', half.kind)
            files.forEach((file) => formData.append('image', file))

            const result = await uploadProjectImageAction(formData)

            return {
              uploaded: (result?.uploadedImages ?? []).map((image) =>
                toGalleryImage({ ...image, entity_id: projectId })
              ),
              error: result?.failed.length
                ? `Could not upload ${result.failed
                    .map((failure) => `${failure.fileName}: ${failure.reason}`)
                    .join('; ')}`
                : null,
            }
          }}
          setFeaturedImage={async (imageId) => {
            const formData = new FormData()
            formData.set('assetId', imageId)
            formData.set('projectId', projectId)
            await setFeaturedProjectImageAction(formData)
          }}
          deleteImages={async (imageIds) => {
            const formData = new FormData()
            formData.set('projectId', projectId)
            imageIds.forEach((imageId) => formData.append('assetId', imageId))
            await deleteProjectImageAction(formData)
          }}
          reorderImages={(imageIds) => reorderProjectImagesAction(projectId, imageIds)}
          lightboxActions={(image, close) => (
            <MoveButton
              onClick={() => {
                close()
                setMoving(image)
              }}
            />
          )}
        />
      ))}
      {moving ? (
        <MoveItemSheet
          open
          mode="move"
          kind="picture"
          itemId={moving.id}
          current={{ type: 'project', id: projectId }}
          isProgressPicture={isProgressImage(moving)}
          onClose={() => setMoving(null)}
          onMoved={() => router.refresh()}
        />
      ) : null}
    </>
  )
}
