import { useState, type ReactNode } from 'react'
import { cn } from '../../lib/cn.js'

export type AppAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'
export type AppAvatarStatus = 'online' | 'busy' | 'away' | 'offline'

export interface AppAvatarProps {
  src?: string | null
  alt?: string
  /** Initials string or custom fallback node shown when `src` is absent or fails to load. */
  fallback?: ReactNode
  size?: AppAvatarSize
  shape?: 'circle' | 'rounded'
  status?: AppAvatarStatus
  statusLabel?: string
  className?: string
  'data-testid'?: string
}

const SIZE_CLASS: Record<AppAvatarSize, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
}

const STATUS_DOT_CLASS: Record<AppAvatarStatus, string> = {
  online: 'bg-[var(--app-success)]',
  busy: 'bg-[var(--app-danger)]',
  away: 'bg-[var(--app-warning)]',
  offline: 'bg-[var(--app-fg-faint)]',
}

function deriveInitials(label?: string): string {
  if (!label) return '?'
  const parts = label.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()
}

/**
 * Product-neutral user/agent avatar primitive with graceful image fallback and optional status dot.
 */
export function AppAvatar({
  src,
  alt = '',
  fallback,
  size = 'md',
  shape = 'circle',
  status,
  statusLabel,
  className,
  'data-testid': testId,
}: AppAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = Boolean(src) && failedSrc !== src

  return (
    <span
      data-testid={testId}
      className={cn(
        'relative inline-flex shrink-0 select-none items-center justify-center border border-[var(--app-border)] bg-[var(--app-surface-muted)] font-mono font-semibold text-[var(--app-fg)]',
        SIZE_CLASS[size],
        shape === 'circle' ? 'rounded-full' : 'rounded-xl',
        className,
      )}
    >
      {showImage ? (
        <img
          src={src!}
          alt={alt}
          onError={() => setFailedSrc(src ?? null)}
          className={cn('h-full w-full object-cover', shape === 'circle' ? 'rounded-full' : 'rounded-[inherit]')}
        />
      ) : (
        <span aria-hidden={Boolean(alt)} className="truncate px-0.5 leading-none">
          {fallback ?? deriveInitials(alt)}
        </span>
      )}
      {status && (
        <span
          role={statusLabel ? 'status' : undefined}
          aria-label={statusLabel}
          data-avatar-status={status}
          className={cn(
            'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--app-surface)]',
            STATUS_DOT_CLASS[status],
          )}
        />
      )}
    </span>
  )
}
