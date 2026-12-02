'use client'

import { useRef, useTransition } from 'react'
import { downscaleImageFile } from '../../utils/images/downscale-image'
import { MAX_GALLERY_IMAGE_BYTES } from '../../utils/images/gallery-upload'
import { setLinkCover } from './actions'

// Facebook and Instagram hide their preview picture behind a login, so a saved
// link can get the painter's own cover (usually a screenshot of the post).
export default function LinkCoverButton({
  linkId,
  hasCover,
  className,
  onChanged,
  onError,
}: {
  linkId: string
  hasCover: boolean
  className?: string
  onChanged: (thumbnailUrl: string) => void
  onError: (message: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, startPending] = useTransition()

  function upload(file: File) {
    startPending(async () => {
      let prepared = file
      if (file.size > MAX_GALLERY_IMAGE_BYTES * 0.9 || file.type === 'image/png') {
        prepared = await downscaleImageFile(file).catch(() => file)
      }
      if (prepared.size > MAX_GALLERY_IMAGE_BYTES) {
        onError('That picture is too large. Try one under 4MB.')
        return
      }
      const formData = new FormData()
      formData.set('id', linkId)
      formData.set('cover', prepared)
      const result = await setLinkCover(formData)
      if (!result.ok) onError(result.error)
      else onChanged(result.thumbnailUrl)
    })
  }

  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={() => inputRef.current?.click()}>
        {pending ? 'Uploading…' : hasCover ? 'Change cover' : 'Add cover'}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) upload(file)
        }}
      />
    </>
  )
}
