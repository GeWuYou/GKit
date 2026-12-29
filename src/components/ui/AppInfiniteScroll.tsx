import { useEffect, useRef, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from './Button.js'

export interface AppInfiniteScrollProps {
  /** Whether additional pages remain to be fetched. Defaults to `true`. */
  hasMore?: boolean
  /** True while the next page is loading. Defaults to `false`. */
  loading?: boolean
  /** True when the last fetch failed; displays the retry fallback. Defaults to `false`. */
  error?: boolean
  /** `IntersectionObserver` rootMargin. Defaults to `'0px 0px 25% 0px'`. */
  rootMargin?: string
  /** Triggered when the sentinel intersects the viewport. */
  onLoad: () => void
  /** Custom failure recovery UI (e.g. retry button) shown when `error` is true. */
  fallback?: ReactNode
  loadingLabel?: string
  sentinelLabel?: string
  className?: string
}

/**
 * `IntersectionObserver`-driven infinite scroll sentinel with automatic pause during
 * loading/error states and one-click retry fallback recovery.
 */
export function AppInfiniteScroll({
  hasMore = true,
  loading = false,
  error = false,
  rootMargin = '0px 0px 25% 0px',
  onLoad,
  fallback,
  loadingLabel,
  sentinelLabel,
  className,
}: AppInfiniteScrollProps) {
  const { messages } = useWorkbenchUi()
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const onLoadRef = useRef(onLoad)
  onLoadRef.current = onLoad

  const observerEnabled = hasMore && !loading && !error

  useEffect(() => {
    const el = sentinelRef.current
    if (!observerEnabled || !el || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadRef.current()
        }
      },
      { rootMargin },
    )
    observer.observe(el)

    return () => observer.disconnect()
  }, [observerEnabled, rootMargin])

  if (!hasMore) return null

  return (
    <div className={cn('grid justify-items-center gap-3 min-w-0 py-2', className)}>
      {loading ? (
        <div
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-2 text-xs text-[var(--app-fg-muted)]"
        >
          <Loader2 className="h-4 w-4 animate-spin text-[var(--app-primary)]" aria-hidden="true" />
          <span>{loadingLabel ?? messages.common.loading}</span>
        </div>
      ) : error ? (
        <div role="alert">
          {fallback ?? (
            <Button type="button" variant="outline" size="sm" onClick={onLoad}>
              {messages.common.retry}
            </Button>
          )}
        </div>
      ) : null}

      {observerEnabled && (
        <div
          ref={sentinelRef}
          data-infinite-scroll-sentinel=""
          role="status"
          aria-label={sentinelLabel ?? messages.common.loading}
          className="min-h-1 w-full"
        />
      )}
    </div>
  )
}
