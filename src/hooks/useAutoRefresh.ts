import { useEffect, useRef } from 'react'

export interface UseAutoRefreshOptions {
  /** Whether periodic refresh is active. */
  enabled: boolean
  /** Polling interval in milliseconds. Must be > 0 to schedule refreshes. */
  intervalMs: number
  /** Pause polling while the document tab is hidden. Defaults to `true`. */
  pauseWhenHidden?: boolean
  /** Callback invoked on each interval tick. Async callbacks are guarded against overlap. */
  onRefresh: () => void | Promise<void>
}

/**
 * Visibility-aware periodic auto-refresh hook with overlap protection and clean timer teardown.
 */
export function useAutoRefresh({
  enabled,
  intervalMs,
  pauseWhenHidden = true,
  onRefresh,
}: UseAutoRefreshOptions): void {
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh

  const inFlightRef = useRef(false)

  useEffect(() => {
    if (!enabled || !Number.isFinite(intervalMs) || intervalMs <= 0) {
      return
    }

    let timerId: ReturnType<typeof setInterval> | null = null

    const clearTimer = () => {
      if (timerId !== null) {
        clearInterval(timerId)
        timerId = null
      }
    }

    const trigger = () => {
      if (inFlightRef.current) return
      if (pauseWhenHidden && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return
      }
      inFlightRef.current = true
      let result: void | Promise<void>
      try {
        result = onRefreshRef.current()
      } catch {
        inFlightRef.current = false
        return
      }
      if (result && typeof (result as PromiseLike<void>).then === 'function') {
        Promise.resolve(result)
          .catch(() => {
            // Consumer owns error reporting for refresh failures
          })
          .finally(() => {
            inFlightRef.current = false
          })
      } else {
        inFlightRef.current = false
      }
    }

    const startTimer = () => {
      if (timerId !== null) return
      if (pauseWhenHidden && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return
      }
      timerId = setInterval(trigger, intervalMs)
    }

    startTimer()

    const handleVisibilityChange = () => {
      if (!pauseWhenHidden || typeof document === 'undefined') return
      if (document.visibilityState === 'hidden') {
        clearTimer()
      } else {
        startTimer()
      }
    }

    if (pauseWhenHidden && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }

    return () => {
      clearTimer()
      if (pauseWhenHidden && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    }
  }, [enabled, intervalMs, pauseWhenHidden])
}
