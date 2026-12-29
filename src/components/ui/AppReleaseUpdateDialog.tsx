import type { ReactNode } from 'react'
import { AlertTriangle, ArrowUpCircle, Loader2, RefreshCw, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppCodeBlock } from './AppCodeBlock.js'
import { AppIdentifier } from './AppIdentifier.js'
import { AppReleaseNotes } from './AppReleaseNotes.js'
import { AppSelect, type SelectOption } from './AppSelect.js'
import { AppStageProgress, type AppStageProgressProps } from './AppStageProgress.js'
import { AppStatCard } from './AppStatCard.js'
import { Badge, type BadgeProps } from './Badge.js'
import { Button } from './Button.js'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './Dialog.js'

export type ReleaseUpdateCheckStatus = 'available' | 'up-to-date' | 'cached' | 'check-failed' | 'unknown'

export interface AppReleaseUpdateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  description?: string
  currentVersion?: string | null
  latestVersion?: string | null
  commit?: string | null
  /** Active channel id (e.g. `'stable'`, `'beta'`). */
  channel?: string
  /** Optional selectable channel options; when provided with `onChannelChange`, renders an `<AppSelect>` in the channel card. */
  channels?: readonly SelectOption[]
  onChannelChange?: (channel: string) => void
  status?: ReleaseUpdateCheckStatus
  checking?: boolean
  manifestVerified?: boolean | null
  lastCheckedLabel?: ReactNode
  checkError?: string | null
  releaseNotes?: string | null
  releaseUrl?: string | null
  releaseNotesMaxLines?: number
  /** Optional SHA-256 checksum rendered through `<AppIdentifier>`. */
  assetSha256?: string | null
  /** Optional manual CLI update command fallback rendered through `<AppCodeBlock>`. */
  manualCommand?: string | null
  /** Force showing the manual CLI block even when `canApply` is true. Defaults to `false`. */
  showManualFallback?: boolean
  /** Whether one-click update is available for this environment. */
  canApply?: boolean
  applying?: boolean
  applyDisabled?: boolean
  applyLabel?: string
  /** Optional multi-stage update progress card props rendered via `<AppStageProgress>`. */
  progress?: AppStageProgressProps | null
  /** Optional callback to trigger a release check. */
  onCheckNow?: () => void
  /** Optional callback to trigger applying the update. */
  onApplyNow?: () => void
  /** Optional slot for consumer-specific options (e.g. cleanup checkboxes or busy-queue warnings). */
  extraContent?: ReactNode
  dismissible?: boolean
  className?: string
}

function shortCommit(commit?: string | null): string {
  if (!commit) return '—'
  const trimmed = commit.trim()
  if (!trimmed || trimmed.toLowerCase() === 'unknown') return '—'
  return trimmed.length > 10 ? trimmed.slice(0, 8) : trimmed
}

/**
 * Product-neutral, callback-driven release update dialog featuring a 4-card version summary
 * (with optional channel selector), status & manifest verification badges, `<AppStageProgress>`,
 * safe `<AppReleaseNotes>`, SHA-256 `<AppIdentifier>`, and manual CLI `<AppCodeBlock>` fallback.
 */
export function AppReleaseUpdateDialog({
  open,
  onOpenChange,
  title,
  description,
  currentVersion,
  latestVersion,
  commit,
  channel,
  channels,
  onChannelChange,
  status = 'unknown',
  checking = false,
  manifestVerified,
  lastCheckedLabel,
  checkError,
  releaseNotes,
  releaseUrl,
  releaseNotesMaxLines = 12,
  assetSha256,
  manualCommand,
  showManualFallback = false,
  canApply = false,
  applying = false,
  applyDisabled = false,
  applyLabel,
  progress,
  onCheckNow,
  onApplyNow,
  extraContent,
  dismissible = true,
  className,
}: AppReleaseUpdateDialogProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.releaseUpdate

  const isAvailable = status === 'available'
  const isRunning = Boolean(applying || progress?.status === 'running')

  const statusBadgeMeta: { variant: BadgeProps['variant']; label: string; dot?: boolean; pulse?: boolean } = (() => {
    if (checking) return { variant: 'neutral', label: t.checking }
    switch (status) {
      case 'available':
        return {
          variant: 'primary',
          label: latestVersion ? `${t.statusAvailable}: ${latestVersion}` : t.statusAvailable,
          dot: true,
          pulse: true,
        }
      case 'up-to-date':
        return { variant: 'success', label: t.statusUpToDate, dot: true }
      case 'cached':
        return { variant: 'info', label: t.statusCached, dot: true }
      case 'check-failed':
        return { variant: 'danger', label: t.statusCheckFailed, dot: true }
      default:
        return { variant: 'neutral', label: t.statusUnknown }
    }
  })()

  const resolvedChannelLabel = channel === 'beta' ? t.beta : channel === 'stable' ? t.stable : channel || t.stable

  const showChannelSelect = Boolean(channels && channels.length > 0 && onChannelChange)
  const shouldShowManual = Boolean(manualCommand) && (showManualFallback || (!canApply && !isRunning))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        scrollable={false}
        stickyLayout
        size="xl"
        dismissible={dismissible && !isRunning}
        className={className}
      >
        <DialogHeader sticky>
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--app-primary-border)] bg-[var(--app-primary-soft)] text-[var(--app-primary-text)]"
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <DialogTitle>{title ?? t.title}</DialogTitle>
              <DialogDescription className="mt-0.5 text-xs">{description ?? t.description}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogBody>
          <div className="space-y-4">
            {/* 4-card version summary */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <AppStatCard label={t.currentVersion} value={currentVersion || '—'} mono />
              <AppStatCard
                label={t.latestVersion}
                value={latestVersion || '—'}
                mono
                valueEmphasis={isAvailable && latestVersion ? 'gold-shimmer' : 'default'}
              />
              <AppStatCard label={t.commit} value={shortCommit(commit)} mono />
              {showChannelSelect && channels && onChannelChange ? (
                <div className="min-w-0 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/75 p-3">
                  <div className="truncate text-xs text-[var(--app-fg-muted)]">{t.channel}</div>
                  <div className="mt-1">
                    <AppSelect
                      layout="inline"
                      value={channel ?? channels[0]?.value ?? ''}
                      onValueChange={onChannelChange}
                      options={channels}
                      disabled={checking || isRunning}
                      ariaLabel={t.channel}
                      className="h-7 px-2 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <AppStatCard label={t.channel} value={resolvedChannelLabel} />
              )}
            </div>

            {/* Status & manifest verification strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={statusBadgeMeta.variant} dot={statusBadgeMeta.dot} pulse={statusBadgeMeta.pulse}>
                  {statusBadgeMeta.label}
                </Badge>
                {typeof manifestVerified === 'boolean' && (
                  <Badge variant={manifestVerified ? 'success' : 'warning'}>
                    {manifestVerified ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.manifestVerified}</span>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.manifestUnverified}</span>
                      </>
                    )}
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {lastCheckedLabel && <span className="text-xs text-[var(--app-fg-faint)]">{lastCheckedLabel}</span>}
                {onCheckNow && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={checking || isRunning}
                    onClick={onCheckNow}
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', checking && 'animate-spin')} aria-hidden="true" />
                    <span>{checking ? t.checking : t.checkNow}</span>
                  </Button>
                )}
              </div>
            </div>

            {checkError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[var(--app-warning-border)] bg-[var(--app-warning-soft)] px-4 py-3 text-xs text-[var(--app-warning)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">{checkError}</span>
              </div>
            )}

            {progress && <AppStageProgress {...progress} />}

            {assetSha256 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/45 px-3.5 py-2.5 text-xs">
                <span className="font-medium text-[var(--app-fg-muted)]">{t.assetSha256}</span>
                <AppIdentifier value={assetSha256} label={t.assetSha256} head={12} tail={10} />
              </div>
            )}

            <AppReleaseNotes notes={releaseNotes} releaseUrl={releaseUrl} maxLines={releaseNotesMaxLines} />

            {extraContent}

            {shouldShowManual && manualCommand && (
              <div className="space-y-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/50 p-3.5">
                <div className="text-xs font-semibold text-[var(--app-fg)]">{t.manualTitle}</div>
                <p className="text-xs text-[var(--app-fg-muted)]">{t.manualDesc}</p>
                <AppCodeBlock code={manualCommand} scrollable />
              </div>
            )}
          </div>
        </DialogBody>

        <DialogFooter sticky>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isRunning && !dismissible}
          >
            {messages.common.close}
          </Button>
          {canApply && onApplyNow && (
            <Button type="button" onClick={onApplyNow} disabled={applyDisabled || applying || checking}>
              {applying ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{applyLabel ?? (applying ? t.applying : t.applyNow)}</span>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
