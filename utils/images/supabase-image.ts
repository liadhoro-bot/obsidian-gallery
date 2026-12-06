type SupabaseImageTransformOptions = {
  width?: number
  height?: number
  quality?: number
  resize?: 'cover' | 'contain' | 'fill'
}

const SUPABASE_PUBLIC_OBJECT_SEGMENT = '/storage/v1/object/public/'
const SUPABASE_RENDER_IMAGE_SEGMENT = '/storage/v1/render/image/public/'

// The bucket path of a Supabase public object, from either its plain object
// URL or an already-transformed render URL (whose width/height/quality
// params are dropped).
function supabasePublicPath(parsedUrl: URL) {
  for (const segment of [SUPABASE_PUBLIC_OBJECT_SEGMENT, SUPABASE_RENDER_IMAGE_SEGMENT]) {
    const index = parsedUrl.pathname.indexOf(segment)
    if (index !== -1) return parsedUrl.pathname.slice(index + segment.length) || null
  }
  return null
}

// Undo a render (thumbnail) transform: a stored or displayed render URL
// becomes the untransformed original object URL. Anything else is returned
// unchanged. Saving a thumbnail URL as an image's source would otherwise pin
// every later view - covers included - to that small, lossy rendition.
export function getOriginalSupabaseImageUrl(imageUrl: string): string
export function getOriginalSupabaseImageUrl(imageUrl: string | null | undefined): string | null
export function getOriginalSupabaseImageUrl(imageUrl: string | null | undefined) {
  if (!imageUrl) return null
  let parsedUrl: URL
  try {
    parsedUrl = new URL(imageUrl)
  } catch {
    return imageUrl
  }
  if (!parsedUrl.pathname.includes(SUPABASE_RENDER_IMAGE_SEGMENT)) return imageUrl
  const publicPath = supabasePublicPath(parsedUrl)
  if (!publicPath) return imageUrl
  return new URL(`${SUPABASE_PUBLIC_OBJECT_SEGMENT}${publicPath}`, parsedUrl.origin).toString()
}

export function getSupabaseImageUrl(
  imageUrl: string | null | undefined,
  {
    width,
    height,
    quality,
    resize,
  }: SupabaseImageTransformOptions = {}
) {
  if (!imageUrl) {
    return null
  }

  let parsedUrl: URL

  try {
    parsedUrl = new URL(imageUrl)
  } catch {
    return imageUrl
  }

  const publicPath = supabasePublicPath(parsedUrl)

  if (!publicPath) {
    return imageUrl
  }

  const transformedUrl = new URL(
    `/storage/v1/render/image/public/${publicPath}`,
    parsedUrl.origin
  )

  if (width && width > 0) {
    transformedUrl.searchParams.set('width', String(Math.round(width)))
  }

  if (height && height > 0) {
    transformedUrl.searchParams.set('height', String(Math.round(height)))
  }

  if (quality && quality > 0) {
    transformedUrl.searchParams.set('quality', String(Math.round(quality)))
  }

  if (resize) {
    transformedUrl.searchParams.set('resize', resize)
  }

  return transformedUrl.toString()
}
