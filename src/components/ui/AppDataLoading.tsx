import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'

export interface AppDataLoadingProps {
  /** Optional visible loading label rendered beside/below the spinner. */
  label?: string
  /** Center vertically inside the remaining space of a bounded flex column. */
  fill?: boolean
  className?: string
}

/**
 * Centered spinner block with `role="status"` and polite screen-reader announcement.
 */
export function AppDataLoading({ label, fill = false, className }: AppDataLoadingProps) {
  const { messages } = useWorkbenchUi()

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-2 text-[var(--app-fg-muted)]',
        fill ? 'flex-1 min-h-0 py-0' : 'py-8',
        className,
      )}
    >
      <Loader2 className="h-5 w-5 animate-spin text-[var(--app-primary)]" aria-hidden="true" />
      {label ? (
        <span className="text-xs font-medium text-[var(--app-fg-muted)]">{label}</span>
      ) : (
        <span className="sr-only">{messages.common.loading}</span>
      )}
    </div>
  )
}
