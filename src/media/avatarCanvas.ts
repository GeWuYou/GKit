export type AvatarCropShape = 'circle' | 'square'

export interface AvatarCropImageSize {
  readonly width: number
  readonly height: number
}

export interface AvatarCropTransform {
  readonly zoom: number
  readonly offsetX: number
  readonly offsetY: number
}

export interface AvatarCropSourceRect {
  readonly sx: number
  readonly sy: number
  readonly sw: number
  readonly sh: number
}

export interface RenderCroppedAvatarOptions {
  /** Square output dimension in pixels. Defaults to `512`. */
  readonly outputSize?: number
  /** Output MIME type. Defaults to `'image/png'`. */
  readonly mimeType?: string
  /** Encoder quality in `[0, 1]` for lossy formats such as `image/webp` or `image/jpeg`. Defaults to `0.92`. */
  readonly quality?: number
  /** When true, clips the exported canvas pixels to an inscribed circle. Defaults to `false`. */
  readonly clipCircle?: boolean
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min === 0 ? 0 : min
  const result = Math.min(max, Math.max(min, value))
  return result === 0 ? 0 : result
}

/**
 * Computes the base cover scale so the image fills the entire square crop viewport
 * without leaving transparent or blank borders (`fill-area` invariant).
 */
export function computeAvatarCoverScale(imageSize: AvatarCropImageSize, viewportSize: number): number {
  if (imageSize.width <= 0 || imageSize.height <= 0 || viewportSize <= 0) {
    return 1
  }
  return Math.max(viewportSize / imageSize.width, viewportSize / imageSize.height)
}

/**
 * Clamps zoom and pan offsets so the cropped image strictly covers the viewport stencil
 * with zero uncovered margin (`fill-area` invariant).
 */
export function clampAvatarCropTransform(
  transform: AvatarCropTransform,
  imageSize: AvatarCropImageSize,
  viewportSize: number,
  minZoom = 1,
  maxZoom = 4,
): AvatarCropTransform {
  const safeMin = Math.max(1, minZoom)
  const safeMax = Math.max(safeMin, maxZoom)
  const zoom = clamp(transform.zoom, safeMin, safeMax)

  if (imageSize.width <= 0 || imageSize.height <= 0 || viewportSize <= 0) {
    return { zoom, offsetX: 0, offsetY: 0 }
  }

  const scale = computeAvatarCoverScale(imageSize, viewportSize) * zoom
  const renderedWidth = imageSize.width * scale
  const renderedHeight = imageSize.height * scale
  const maxOffsetX = Math.max(0, (renderedWidth - viewportSize) / 2)
  const maxOffsetY = Math.max(0, (renderedHeight - viewportSize) / 2)

  return {
    zoom,
    offsetX: clamp(transform.offsetX, -maxOffsetX, maxOffsetX),
    offsetY: clamp(transform.offsetY, -maxOffsetY, maxOffsetY),
  }
}

/**
 * Maps the visible square viewport stencil back to natural source-image coordinates.
 */
export function computeAvatarSourceRect(
  transform: AvatarCropTransform,
  imageSize: AvatarCropImageSize,
  viewportSize: number,
  minZoom = 1,
  maxZoom = 4,
): AvatarCropSourceRect {
  if (imageSize.width <= 0 || imageSize.height <= 0 || viewportSize <= 0) {
    return { sx: 0, sy: 0, sw: 0, sh: 0 }
  }

  const clamped = clampAvatarCropTransform(transform, imageSize, viewportSize, minZoom, maxZoom)
  const scale = computeAvatarCoverScale(imageSize, viewportSize) * clamped.zoom
  const renderedWidth = imageSize.width * scale
  const renderedHeight = imageSize.height * scale

  const imageLeft = (viewportSize - renderedWidth) / 2 + clamped.offsetX
  const imageTop = (viewportSize - renderedHeight) / 2 + clamped.offsetY

  const sx = clamp(-imageLeft / scale, 0, imageSize.width)
  const sy = clamp(-imageTop / scale, 0, imageSize.height)
  const sw = clamp(viewportSize / scale, 0, imageSize.width - sx)
  const sh = clamp(viewportSize / scale, 0, imageSize.height - sy)

  return { sx, sy, sw, sh }
}

/**
 * Renders the cropped source region of an HTMLImageElement onto an offscreen canvas
 * and resolves the encoded `Blob`.
 */
export async function renderCroppedAvatarBlob(
  image: CanvasImageSource,
  sourceRect: AvatarCropSourceRect,
  options: RenderCroppedAvatarOptions = {},
): Promise<Blob> {
  const outputSize = Math.max(1, Math.round(options.outputSize ?? 512))
  const mimeType = options.mimeType ?? 'image/png'
  const quality = options.quality ?? 0.92
  const clipCircle = options.clipCircle ?? false

  const canvas = document.createElement('canvas')
  canvas.width = outputSize
  canvas.height = outputSize

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for avatar export')
  }

  ctx.clearRect(0, 0, outputSize, outputSize)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  if (clipCircle) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(outputSize / 2, outputSize / 2, outputSize / 2, 0, Math.PI * 2)
    ctx.closePath()
    ctx.clip()
  }

  ctx.drawImage(image, sourceRect.sx, sourceRect.sy, sourceRect.sw, sourceRect.sh, 0, 0, outputSize, outputSize)

  if (clipCircle) {
    ctx.restore()
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode cropped avatar blob'))
          return
        }
        resolve(blob)
      },
      mimeType,
      quality,
    )
  })
}
