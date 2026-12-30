import { useEffect, useState, type ImgHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../lib/cn.js'
import { Skeleton } from '../components/ui/Controls.js'

export interface AppMediaFrameProps extends Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  'src' | 'alt' | 'children' | 'className'
> {
  /** Image URL; when empty/null renders `fallback` inside the reserved aspect box. */
  src: string | null | undefined
  /** Required accessible alternative text. */
  alt: string
  /** CSS `aspect-ratio` preserving layout space before load (zero CLS). Defaults to `'16 / 9'`. */
  aspectRatio?: string
  /** Object-fit mode for the rendered `<img>`. Defaults to `'cover'`. */
  fit?: 'cover' | 'contain'
  /** Optional custom placeholder rendered while the image loads (defaults to `<Skeleton />`). */
  placeholder?: ReactNode
  /** Optional fallback content rendered when `src` is absent or fails to load. */
  fallback?: ReactNode
  /** Outer frame className. */
  className?: string
  /** Inner `<img>` className. */
  imgClassName?: string
  testId?: string
}

/**
 * Zero-CLS media frame that reserves an explicit `aspect-ratio`, displays a `<Skeleton />`
 * placeholder until image paint, fades in smoothly (honoring `prefers-reduced-motion`),
 * and degrades cleanly to `fallback` on error or missing source.
 */
export function AppMediaFrame({
  src,
  alt,
  aspectRatio = '16 / 9',
  fit = 'cover',
  placeholder,
  fallback,
  className,
  imgClassName,
  loading = 'lazy',
  decoding = 'async',
  onLoad,
  onError,
  testId,
  ...imgProps
}: AppMediaFrameProps) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(src ? 'loading' : 'error')

  useEffect(() => {
    setStatus(src ? 'loading' : 'error')
  }, [src])

  const showFallback = !src || status === 'error'

  return (
    <div
      data-testid={testId}
      data-media-status={showFallback ? 'fallback' : status}
      style={{ aspectRatio }}
      className={cn(
        'relative w-full overflow-hidden rounded-[var(--app-radius-surface)] border border-[var(--app-border)] bg-[var(--app-surface-muted)]',
        className,
      )}
    >
      {!showFallback && status === 'loading' && (
        <div className="absolute inset-0">{placeholder ?? <Skeleton className="h-full w-full rounded-none" />}</div>
      )}

      {showFallback ? (
        <div className="flex h-full w-full items-center justify-center p-3 text-xs text-[var(--app-fg-muted)]">
          {fallback ?? <span>{alt}</span>}
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          loading={loading}
          decoding={decoding}
          onLoad={(event) => {
            setStatus('loaded')
            onLoad?.(event)
          }}
          onError={(event) => {
            setStatus('error')
            onError?.(event)
          }}
          style={{ transitionDuration: 'var(--app-motion-ui)' }}
          className={cn(
            'h-full w-full transition-opacity motion-reduce:transition-none',
            fit === 'contain' ? 'object-contain' : 'object-cover',
            status === 'loaded' ? 'opacity-100' : 'opacity-0',
            imgClassName,
          )}
          {...imgProps}
        />
      )}
    </div>
  )
}
