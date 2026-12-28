import type { ReactNode } from 'react'
import { AlertTriangle, Check, CheckCircle2, Loader2, RotateCcw } from 'lucide-react'
import { cn } from '../../lib/cn.js'

export type StageProgressStatus = 'running' | 'succeeded' | 'warning' | 'failed'

export interface StageProgressStep {
  key: string
  label: string
}

export interface AppStageProgressProps {
  title: string
  badge?: ReactNode
  status: StageProgressStatus
  steps: readonly StageProgressStep[]
  activeStepKey?: string | null
  failedStepKey?: string | null
  completedStepKeys?: readonly string[]
  description?: ReactNode
  details?: ReactNode
  footer?: ReactNode
  className?: string
}

const CONTAINER_TONE_CLASS: Record<StageProgressStatus, string> = {
  running: 'border-[var(--app-primary-border)] bg-[var(--app-primary-soft)]/70',
  succeeded: 'border-[var(--app-success-border)] bg-[var(--app-success-soft)]/70',
  warning: 'border-[var(--app-warning-border)] bg-[var(--app-warning-soft)]/75',
  failed: 'border-[var(--app-danger-border)] bg-[var(--app-danger-soft)]/75',
}

type StepVisualState = 'done' | 'active' | 'warning' | 'failed' | 'pending'

const STEP_TONE_CLASS: Record<StepVisualState, string> = {
  done: 'border-[var(--app-success-border)] bg-[var(--app-success-soft)] text-[var(--app-success)]',
  active: 'border-[var(--app-primary-border)] bg-[var(--app-surface)] text-[var(--app-primary-text)]',
  warning: 'border-[var(--app-warning-border)] bg-[var(--app-warning-soft)] text-[var(--app-warning)]',
  failed: 'border-[var(--app-danger-border)] bg-[var(--app-danger-soft)] text-[var(--app-danger)]',
  pending: 'border-[var(--app-border)] bg-[var(--app-surface)]/70 text-[var(--app-fg-faint)]',
}

/**
 * Multi-stage operation progress card shared by self-update dialogs and long-running tasks.
 */
export function AppStageProgress({
  title,
  badge,
  status,
  steps,
  activeStepKey,
  failedStepKey,
  completedStepKeys,
  description,
  details,
  footer,
  className,
}: AppStageProgressProps) {
  const isSucceeded = status === 'succeeded'
  const activeIdx = activeStepKey ? steps.findIndex((s) => s.key === activeStepKey) : -1
  const failedIdx = failedStepKey ? steps.findIndex((s) => s.key === failedStepKey) : -1
  const gridColsClass =
    steps.length >= 4 ? 'grid-cols-1 sm:grid-cols-2' : steps.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'

  return (
    <div
      data-status={status}
      className={cn('space-y-3 rounded-xl border p-4', CONTAINER_TONE_CLASS[status], className)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-[var(--app-fg)]">
          {isSucceeded ? (
            <CheckCircle2 className="h-4 w-4 text-[var(--app-success)]" aria-hidden="true" />
          ) : status === 'warning' ? (
            <RotateCcw className="h-4 w-4 text-[var(--app-warning)]" aria-hidden="true" />
          ) : status === 'failed' ? (
            <AlertTriangle className="h-4 w-4 text-[var(--app-danger)]" aria-hidden="true" />
          ) : (
            <Loader2 className="h-4 w-4 animate-spin text-[var(--app-primary)]" aria-hidden="true" />
          )}
          <span>{title}</span>
        </span>
        {badge !== undefined && badge !== null && (
          <span className="font-mono text-xs text-[var(--app-fg-muted)] tabular-nums">{badge}</span>
        )}
      </div>

      <div className={cn('grid gap-2', gridColsClass)}>
        {steps.map((step, idx) => {
          const failedStep = (status === 'failed' || status === 'warning') && failedIdx >= 0 && idx === failedIdx
          const done =
            !failedStep &&
            (isSucceeded ||
              Boolean(completedStepKeys?.includes(step.key)) ||
              (activeIdx >= 0 && idx < activeIdx) ||
              (failedIdx >= 0 && idx < failedIdx))
          const active = !failedStep && !done && !isSucceeded && status === 'running' && activeIdx === idx
          const stepState: StepVisualState = failedStep
            ? status === 'warning'
              ? 'warning'
              : 'failed'
            : done
              ? 'done'
              : active
                ? 'active'
                : 'pending'

          return (
            <div
              key={step.key}
              data-step-state={stepState}
              className={cn(
                'flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium',
                STEP_TONE_CLASS[stepState],
              )}
            >
              {stepState === 'done' ? (
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : stepState === 'warning' ? (
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : stepState === 'failed' ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
              )}
              <span className="truncate">{step.label}</span>
            </div>
          )
        })}
      </div>

      {description && <p className="break-words text-xs text-[var(--app-fg-muted)]">{description}</p>}
      {details}
      {footer}
    </div>
  )
}
