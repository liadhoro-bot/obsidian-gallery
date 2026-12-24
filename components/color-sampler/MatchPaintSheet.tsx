'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import { OgDialog, OgDialogAction } from '@/src/components/v3'
import ColorSamplerCanvas from '@/components/color-sampler/ColorSamplerCanvas'
import { useColorSampler } from '@/components/color-sampler/useColorSampler'
import { buildPaintsColorMatchHref } from '@/components/color-sampler/color-match-navigation'
import type { ColorSamplerSource, SampledImageColor } from '@/components/color-sampler/types'
import { capturePostHog } from '@/utils/analytics/client'
import quickSave from '@/app/dashboard/quick-save.module.css'
import styles from './match-paint-sheet.module.css'

// The V3 paint-matching eyedropper: pick a color from a picture, then see the
// closest paints on the Paints page. Used by gallery photos and the Bitz Box.
// It sits below full-screen viewers, so hide the viewer while it's open.
export default function MatchPaintSheet({
  src,
  alt,
  source,
  backLabel,
  onClose,
  onMatched,
}: {
  src: string
  alt?: string
  source: ColorSamplerSource
  backLabel: string
  onClose: () => void
  /** Runs as the Paints page starts opening, to close whatever opened the sheet. */
  onMatched?: () => void
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const imageSource = useMemo(() => ({ src, alt }), [src, alt])
  const { workingImage, status, error, setError } = useColorSampler({
    imageSource,
    imageSourceType: source,
    open: true,
  })
  const [sample, setSample] = useState<SampledImageColor | null>(null)

  useEffect(() => {
    void capturePostHog('color_sampler_opened', { source, input_method: 'existing_image' })
  }, [source])

  function match() {
    if (!sample) return
    void capturePostHog('color_sampler_match_requested', {
      source,
      sampled_hex: sample.hex,
      sample_radius: sample.sampleRadius,
      image_width: workingImage?.width,
      image_height: workingImage?.height,
    })
    onMatched?.()
    startTransition(() => router.push(buildPaintsColorMatchHref(sample.hex)))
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
            {backLabel}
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
            void capturePostHog('color_sampler_failed', { source })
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
          Couldn’t read this picture. Try another one.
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
