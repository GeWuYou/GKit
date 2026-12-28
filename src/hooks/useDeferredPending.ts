import { useEffect, useRef, useState } from 'react'

export const DEFAULT_PENDING_DELAY_MS = 250
export const DEFAULT_PENDING_MIN_VISIBLE_MS = 500

export interface DeferredPendingOptions {
  /** Minimum pending duration (ms) before showing the loading indicator. Defaults to 250. */
  delayMs?: number
  /** Minimum visible duration (ms) once shown to prevent loading flicker. Defaults to 500. */
  minVisibleMs?: number
}

/**
 * Anti-flash pending state hook: suppresses pending states shorter than `delayMs`
 * and holds the visible state for at least `minVisibleMs` once shown.
 */
export function useDeferredPending(pending: boolean, options: DeferredPendingOptions = {}): boolean {
  const delayMs = Math.max(0, options.delayMs ?? DEFAULT_PENDING_DELAY_MS)
  const minVisibleMs = Math.max(0, options.minVisibleMs ?? DEFAULT_PENDING_MIN_VISIBLE_MS)

  const [visible, setVisible] = useState<boolean>(() => pending && delayMs === 0)
  const visibleRef = useRef<boolean>(visible)
  const shownAtRef = useRef<number | null>(pending && delayMs === 0 ? Date.now() : null)
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimers = () => {
    if (showTimerRef.current !== null) {
      clearTimeout(showTimerRef.current)
      showTimerRef.current = null
    }
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }

  useEffect(() => {
    clearTimers()

    if (pending) {
      if (visibleRef.current) return

      if (delayMs === 0) {
        visibleRef.current = true
        shownAtRef.current = Date.now()
        setVisible(true)
        return
      }

      showTimerRef.current = setTimeout(() => {
        showTimerRef.current = null
        visibleRef.current = true
        shownAtRef.current = Date.now()
        setVisible(true)
      }, delayMs)
      return
    }

    if (!visibleRef.current) return

    const elapsed = shownAtRef.current === null ? minVisibleMs : Date.now() - shownAtRef.current
    const remaining = minVisibleMs - elapsed

    if (remaining <= 0) {
      visibleRef.current = false
      shownAtRef.current = null
      setVisible(false)
      return
    }

    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null
      visibleRef.current = false
      shownAtRef.current = null
      setVisible(false)
    }, remaining)
  }, [pending, delayMs, minVisibleMs])

  useEffect(() => clearTimers, [])

  return visible
}
