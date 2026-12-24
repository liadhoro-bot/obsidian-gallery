'use client'

import { useEffect, useMemo, useState } from 'react'
import { OgDialog, OgDialogAction } from '@/src/components/v3'
import ColorSamplerCanvas from '@/components/color-sampler/ColorSamplerCanvas'
import { useColorSampler } from '@/components/color-sampler/useColorSampler'
import type { SampledImageColor } from '@/components/color-sampler/types'
import { capturePostHog } from '@/utils/analytics/client'
import quickSave from '../dashboard/quick-save.module.css'
import styles from './bitz-color-sampler.module.css'

// The paint-matching eyedropper in the Bitz Box's own design. Sampling logic is
// shared with the gallery sampler; only the sheet around it is different.
export default function BitzColorSampler({
  src,
  alt,
  onClose,
  onMatch,
}: {
  src: string
  alt?: string
  onClose: () => void
  onMatch: (hex: string) => void
}) {
  const imageSource = useMemo(() => ({ src, alt }), [src, alt])
  const { workingImage, status, error, setError } = useColorSampler({
    imageSource,
    imageSourceType: 'bitz_box',
    open: true,
  })
  const [sample, setSample] = useState<SampledImageColor | null>(null)

  useEffect(() => {
    void capturePostHog('color_sampler_opened', { source: 'bitz_box', input_method: 'existing_image' })
  }, [])

  function match() {
    if (!sample) return
    void capturePostHog('color_sampler_match_requested', {
      source: 'bitz_box',
      sampled_hex: sample.hex,
      sample_radius: sample.sampleRadius,
      image_width: workingImage?.width,
      image_height: workingImage?.height,
    })
    onMatch(sample.hex)
  }

  return (
    <OgDialog
      open
      onClose={onClose}
      title="Match paint"
      subtitle="Tap or drag over the picture to pick a color."
      className={`${quickSave.dialog} ${styles.dialog}`}
      actions={
        <>
          <OgDialogAction variant="primary" onClick={match} disabled={!sample}>
            Find matching paints
          </OgDialogAction>
          <button type="button" className={quickSave.textLink} onClick={onClose}>
            Back to the bit
          </button>
        </>
      }
    >
      {workingImage ? (
        <ColorSamplerCanvas
          image={workingImage}
          frameClassName={styles.frame}
          canvasClassName={styles.canvas}
          onSampleChange={(next) => {
            setError(null)
            setSample(next)
          }}
          onError={(message) => {
            setError(message)
            void capturePostHog('color_sampler_failed', { source: 'bitz_box' })
          }}
        />
      ) : (
        <div className={styles.frame} data-empty>
          <p className={styles.status} aria-live="polite">
            {status === 'error' ? null : 'Getting the picture ready…'}
          </p>
        </div>
      )}
      {error ? (
        <p className={quickSave.error} role="alert">
          Couldn’t read this picture. Open it on the site instead, or save the picture itself to The Bitz Box.
        </p>
      ) : null}
      <div className={styles.sample}>
        <span className={styles.swatch} style={sample ? { background: sample.hex } : undefined} aria-hidden="true" />
        <span className={styles.sampleText}>
          <span className={styles.sampleLabel}>Picked color</span>
          <span className={styles.hex}>{sample ? sample.hex.toUpperCase() : 'None yet'}</span>
        </span>
      </div>
    </OgDialog>
  )
}
