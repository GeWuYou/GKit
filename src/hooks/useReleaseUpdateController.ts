import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReleaseUpdateCheckStatus } from '../components/ui/AppReleaseUpdateDialog.js'
import {
  useVersionArrivalPoll,
  type UseVersionArrivalPollResult,
  type VersionPollResponse,
} from './useVersionArrivalPoll.js'

export interface ReleaseCheckResult {
  status?: ReleaseUpdateCheckStatus
  currentVersion?: string | null
  latestVersion?: string | null
  commit?: string | null
  manifestVerified?: boolean | null
  releaseNotes?: string | null
  releaseUrl?: string | null
  assetSha256?: string | null
  manualCommand?: string | null
  canApply?: boolean
}

export interface ReleaseApplyResult {
  targetVersion?: string | null
  /** Whether to start version-arrival polling after apply succeeds. Defaults to `true` when `pollVersion` is supplied. */
  awaitArrival?: boolean
}

export interface UseReleaseUpdateControllerOptions {
  /** Fetches release update metadata for the active channel. */
  check: (channel?: string) => Promise<ReleaseCheckResult>
  /** Optional handler applying the target version update (receives active channel as optional 2nd argument). */
  apply?: (targetVersion?: string | null, channel?: string) => Promise<ReleaseApplyResult | void>
  /** Optional version polling probe used after `apply` to detect service restart & arrival. */
  pollVersion?: (signal: AbortSignal) => Promise<VersionPollResponse>
  initialChannel?: string
  initialCurrentVersion?: string | null
  pollIntervalMs?: number
  pollTimeoutMs?: number
  normalizeVersion?: (version: string) => string
  onArrived?: (version: string) => void
  onTimeout?: () => void
  /** Custom reload callback; defaults to `window.location.reload()`. */
  onReload?: () => void
  /** Maps unknown errors from `check` / `apply` into localized user-facing text. */
  formatError?: (error: unknown) => string
}

export interface UseReleaseUpdateControllerResult {
  channel: string
  setChannel: (channel: string) => void
  currentVersion: string | null
  latestVersion: string | null
  commit: string | null
  status: ReleaseUpdateCheckStatus
  manifestVerified: boolean | null
  releaseNotes: string | null
  releaseUrl: string | null
  assetSha256: string | null
  manualCommand: string | null
  canApply: boolean
  checking: boolean
  applying: boolean
  checkError: string | null
  applyError: string | null
  lastCheckedAt: number | null
  arrival: UseVersionArrivalPollResult
  checkNow: (overrideChannel?: string) => Promise<ReleaseCheckResult | null>
  applyNow: () => Promise<boolean>
  reload: () => void
  reset: () => void
}

function defaultFormatError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message
  return 'Request failed'
}

/**
 * Product-neutral release update controller orchestrating `check`, `apply`,
 * `useVersionArrivalPoll`, and `reload` — designed to wire cleanly into `<AppReleaseUpdateDialog>`.
 */
export function useReleaseUpdateController(
  options: UseReleaseUpdateControllerOptions,
): UseReleaseUpdateControllerResult {
  const {
    check,
    apply,
    pollVersion,
    initialChannel = 'stable',
    initialCurrentVersion = null,
    pollIntervalMs,
    pollTimeoutMs,
    normalizeVersion,
    onArrived,
    onTimeout,
    onReload,
    formatError = defaultFormatError,
  } = options

  const [channel, setChannel] = useState(initialChannel)
  const [currentVersion, setCurrentVersion] = useState<string | null>(initialCurrentVersion)
  const [latestVersion, setLatestVersion] = useState<string | null>(null)
  const [commit, setCommit] = useState<string | null>(null)
  const [status, setStatus] = useState<ReleaseUpdateCheckStatus>('unknown')
  const [manifestVerified, setManifestVerified] = useState<boolean | null>(null)
  const [releaseNotes, setReleaseNotes] = useState<string | null>(null)
  const [releaseUrl, setReleaseUrl] = useState<string | null>(null)
  const [assetSha256, setAssetSha256] = useState<string | null>(null)
  const [manualCommand, setManualCommand] = useState<string | null>(null)
  const [canApply, setCanApply] = useState(Boolean(apply))
  const [checking, setChecking] = useState(false)
  const [applying, setApplying] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null)
  const [pollingTarget, setPollingTarget] = useState<string | null>(null)

  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const checkRef = useRef(check)
  checkRef.current = check
  const applyRef = useRef(apply)
  applyRef.current = apply
  const pollVersionRef = useRef(pollVersion)
  pollVersionRef.current = pollVersion
  const formatErrorRef = useRef(formatError)
  formatErrorRef.current = formatError
  const onReloadRef = useRef(onReload)
  onReloadRef.current = onReload
  const channelRef = useRef(channel)
  channelRef.current = channel
  const latestVersionRef = useRef(latestVersion)
  latestVersionRef.current = latestVersion

  const fetchVersion = useCallback(async (signal: AbortSignal): Promise<VersionPollResponse> => {
    if (!pollVersionRef.current) return { ok: false }
    return pollVersionRef.current(signal)
  }, [])

  const arrival = useVersionArrivalPoll({
    active: Boolean(pollingTarget && pollVersion),
    targetVersion: pollingTarget,
    fetchVersion,
    intervalMs: pollIntervalMs,
    timeoutMs: pollTimeoutMs,
    normalizeVersion,
    onArrived: (version) => {
      if (mountedRef.current) {
        setCurrentVersion(version)
        setStatus('up-to-date')
      }
      onArrived?.(version)
    },
    onTimeout,
  })

  const checkNow = useCallback(async (overrideChannel?: string): Promise<ReleaseCheckResult | null> => {
    const activeChannel = overrideChannel ?? channelRef.current
    if (overrideChannel !== undefined) setChannel(overrideChannel)
    setChecking(true)
    setCheckError(null)
    try {
      const result = await checkRef.current(activeChannel)
      if (!mountedRef.current) return null
      if (result.currentVersion !== undefined) setCurrentVersion(result.currentVersion)
      if (result.latestVersion !== undefined) setLatestVersion(result.latestVersion)
      if (result.commit !== undefined) setCommit(result.commit)
      if (result.status !== undefined) setStatus(result.status)
      if (result.manifestVerified !== undefined) setManifestVerified(result.manifestVerified)
      if (result.releaseNotes !== undefined) setReleaseNotes(result.releaseNotes)
      if (result.releaseUrl !== undefined) setReleaseUrl(result.releaseUrl)
      if (result.assetSha256 !== undefined) setAssetSha256(result.assetSha256)
      if (result.manualCommand !== undefined) setManualCommand(result.manualCommand)
      if (result.canApply !== undefined) setCanApply(result.canApply)
      else setCanApply(Boolean(applyRef.current))
      setLastCheckedAt(Date.now())
      return result
    } catch (error) {
      if (!mountedRef.current) return null
      setStatus('check-failed')
      setCheckError(formatErrorRef.current(error))
      return null
    } finally {
      if (mountedRef.current) setChecking(false)
    }
  }, [])

  const applyNow = useCallback(async (): Promise<boolean> => {
    if (!applyRef.current) return false
    setApplying(true)
    setApplyError(null)
    try {
      const result = await applyRef.current(latestVersionRef.current, channelRef.current)
      if (!mountedRef.current) return false
      const target = result?.targetVersion ?? latestVersionRef.current
      const shouldAwait = result?.awaitArrival ?? Boolean(pollVersionRef.current)
      if (shouldAwait && target && pollVersionRef.current) {
        setPollingTarget(target)
      }
      return true
    } catch (error) {
      if (!mountedRef.current) return false
      setApplyError(formatErrorRef.current(error))
      return false
    } finally {
      if (mountedRef.current) setApplying(false)
    }
  }, [])

  const reload = useCallback(() => {
    if (onReloadRef.current) {
      onReloadRef.current()
      return
    }
    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      window.location.reload()
    }
  }, [])

  const reset = useCallback(() => {
    setPollingTarget(null)
    setCheckError(null)
    setApplyError(null)
    setApplying(false)
    setChecking(false)
  }, [])

  return {
    channel,
    setChannel,
    currentVersion,
    latestVersion,
    commit,
    status,
    manifestVerified,
    releaseNotes,
    releaseUrl,
    assetSha256,
    manualCommand,
    canApply,
    checking,
    applying,
    checkError,
    applyError,
    lastCheckedAt,
    arrival,
    checkNow,
    applyNow,
    reload,
    reset,
  }
}
