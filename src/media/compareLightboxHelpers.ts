export type MediaCompareMode = 'side-by-side' | 'split' | 'onion-skin' | 'pixel-diff' | 'flicker'
export type MediaCompareKind = 'image' | 'audio' | 'video'

export interface MediaCompareAsset {
  id?: string
  name: string
  subtitle?: string
  kind?: MediaCompareKind
  mimeType?: string
  afterUrl?: string
  beforeUrl?: string
  beforeLabel?: string
  afterLabel?: string
  fps?: number
}

export interface MediaComparePin {
  id: string
  /** Normalized horizontal coordinate in `[0, 1]` relative to the media stage width. */
  x: number
  /** Normalized vertical coordinate in `[0, 1]` relative to the media stage height. */
  y: number
  label?: string
  active?: boolean
  onClick?: (pin: MediaComparePin) => void
}

export interface MediaComparePinCoords {
  x: number
  y: number
}

export const DEFAULT_COMPARE_MODES: readonly MediaCompareMode[] = [
  'side-by-side',
  'split',
  'onion-skin',
  'pixel-diff',
  'flicker',
]

export function detectMediaKind(asset: MediaCompareAsset | null): MediaCompareKind {
  if (!asset) return 'image'
  if (asset.kind) return asset.kind
  const mime = asset.mimeType?.toLowerCase() ?? ''
  const url = asset.afterUrl ?? asset.beforeUrl ?? ''
  if (mime.startsWith('audio/') || /\.(?:wav|ogg|mp3|flac|m4a|aac|opus)(?:$|\?)/i.test(url)) return 'audio'
  if (mime.startsWith('video/') || /\.(?:mp4|webm|mov|mkv)(?:$|\?)/i.test(url)) return 'video'
  return 'image'
}

export function drawPixelDiffHeatmap(
  canvas: HTMLCanvasElement,
  imgA: HTMLImageElement,
  imgB: HTMLImageElement,
): boolean {
  const width = Math.max(imgA.naturalWidth, imgB.naturalWidth)
  const height = Math.max(imgA.naturalHeight, imgB.naturalHeight)
  if (width <= 0 || height <= 0) return false
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const makeScratch = (img: HTMLImageElement) => {
    const c = document.createElement('canvas')
    c.width = width
    c.height = height
    const cCtx = c.getContext('2d')
    cCtx?.drawImage(img, 0, 0)
    return cCtx?.getImageData(0, 0, width, height).data ?? null
  }
  const dataA = makeScratch(imgA)
  const dataB = makeScratch(imgB)
  if (!ctx || !dataA || !dataB) return false
  const out = ctx.createImageData(width, height)
  for (let i = 0; i < dataA.length; i += 4) {
    const delta =
      Math.abs(dataA[i]! - dataB[i]!) +
      Math.abs(dataA[i + 1]! - dataB[i + 1]!) +
      Math.abs(dataA[i + 2]! - dataB[i + 2]!) +
      Math.abs(dataA[i + 3]! - dataB[i + 3]!)
    out.data.set(
      delta > 6
        ? [240, Math.max(0, 220 - Math.min(220, delta)), 60, 235]
        : [dataB[i]!, dataB[i + 1]!, dataB[i + 2]!, Math.round(dataB[i + 3]! * 0.25)],
      i,
    )
  }
  ctx.putImageData(out, 0, 0)
  return true
}
