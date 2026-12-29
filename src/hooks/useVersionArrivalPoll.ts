import { useEffect, useRef, useState } from 'react'

export type VersionArrivalStatus = 'idle' | 'polling' | 'reconnecting' | 'arrived' | 'timed-out'

export interface VersionPollResponse {
  ok: boolean
  version?: string
}

export interface UseVersionArrivalPollOptions {
  /** Whether version-arrival polling is currently active. */
  active: boolean
  /** Target version string to wait for (compared after `normalizeVersion`). */
  targetVersion?: string | null
  /** Fetcher invoked on each poll attempt with an `AbortSignal` cancelled on cleanup/timeout. */
  fetchVersion: (signal: AbortSignal) => Promise<VersionPollResponse>
  /** Delay between serialized poll attempts in ms. Defaults to `1500`. */
  intervalMs?: number
  /** Maximum total polling window in ms before transitioning to `'timed-out'`. Defaults to `120000`. */
  timeoutMs?: number
  /** Normalizer applied to both `targetVersion` and fetched `version`. Defaults to trimming and stripping leading `v`. */
  normalizeVersion?: (version: string) => string
  /** Called once when the target version is observed. */
  onArrived?: (version: string) => void
  /** Called once when polling exceeds `timeoutMs`. */
  onTimeout?: () => void
}

export interface UseVersionArrivalPollResult {
  status: VersionArrivalStatus
  reconnecting: boolean
  arrived: boolean
  timedOut: boolean
  attempts: number
  lastVersion: string | null
}

function defaultNormalizeVersion(version: string): string {
  return version.trim().replace(/^v/i, '')
}

/**
 * Serialized, `AbortController`-backed polling hook that waits for a restarting service
 * to come back online running `targetVersion`.
 */
export function useVersionArrivalPoll({
  active,
  targetVersion,
  fetchVersion,
  intervalMs = 1500,
  timeoutMs = 120_000,
  normalizeVersion = defaultNormalizeVersion,
  onArrived,
  onTimeout,
}: UseVersionArrivalPollOptions): UseVersionArrivalPollResult {
  const [status, setStatus] = useState<VersionArrivalStatus>('idle')
  const [attempts, setAttempts] = useState(0)
  const [lastVersion, setLastVersion] = useState<string | null>(null)

  const fetchRef = useRef(fetchVersion)
  fetchRef.current = fetchVersion
  const normalizeRef = useRef(normalizeVersion)
  normalizeRef.current = normalizeVersion
  const onArrivedRef = useRef(onArrived)
  onArrivedRef.current = onArrived
  const onTimeoutRef = useRef(onTimeout)
  onTimeoutRef.current = onTimeout

  useEffect(() => {
    if (!active) {
      setStatus('idle')
      setAttempts(0)
      setLastVersion(null)
      return
    }

    let cancelled = false
    let finished = false
    let pollTimer: ReturnType<typeof setTimeout> | null = null
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null
    let activeController: AbortController | null = null

    const normalizedTarget = targetVersion ? normalizeRef.current(targetVersion) : ''
    const safeInterval = Math.max(50, intervalMs)
    const safeTimeout = Math.max(safeInterval, timeoutMs)

    setStatus('polling')
    setAttempts(0)
    setLastVersion(null)

    const stopAll = () => {
      if (pollTimer !== null) {
        clearTimeout(pollTimer)
        pollTimer = null
      }
      if (timeoutTimer !== null) {
        clearTimeout(timeoutTimer)
        timeoutTimer = null
      }
      if (activeController) {
        activeController.abort()
        activeController = null
      }
    }

    const triggerTimeout = () => {
      if (cancelled || finished) return
      finished = true
      stopAll()
      setStatus('timed-out')
      onTimeoutRef.current?.()
    }

    timeoutTimer = setTimeout(triggerTimeout, safeTimeout)

    const runAttempt = async () => {
      if (cancelled || finished) return
      const controller = new AbortController()
      activeController = controller
      setAttempts((prev) => prev + 1)

      try {
        const result = await fetchRef.current(controller.signal)
        if (cancelled || finished || controller.signal.aborted) return

        if (result.ok) {
          const reportedVersion = result.version ?? ''
          if (reportedVersion) {
            setLastVersion(reportedVersion)
          }
          const normalizedCurrent = normalizeRef.current(reportedVersion)
          if (normalizedTarget && normalizedCurrent === normalizedTarget) {
            finished = true
            stopAll()
            setStatus('arrived')
            onArrivedRef.current?.(reportedVersion)
            return
          }
          setStatus('polling')
        } else {
          setStatus('reconnecting')
        }
      } catch {
        if (cancelled || finished || controller.signal.aborted) return
        setStatus('reconnecting')
      } finally {
        if (activeController === controller) {
          activeController = null
        }
        if (!cancelled && !finished) {
          pollTimer = setTimeout(() => {
            void runAttempt()
          }, safeInterval)
        }
      }
    }

    void runAttempt()

    return () => {
      cancelled = true
      stopAll()
    }
  }, [active, targetVersion, intervalMs, timeoutMs])

  return {
    status,
    reconnecting: status === 'reconnecting',
    arrived: status === 'arrived',
    timedOut: status === 'timed-out',
    attempts,
    lastVersion,
  }
}
