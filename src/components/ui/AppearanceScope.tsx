import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import type { DensityMode, ResolvedTheme, SurfaceMode } from '../../theme/bootstrap.js'

export interface AppearanceScopeProps extends HTMLAttributes<HTMLDivElement> {
  theme?: ResolvedTheme
  accent?: string
  surface?: SurfaceMode
  density?: DensityMode
  children?: ReactNode
}

/**
 * Scoped appearance container that overrides GKit theme, accent, calibrated neutral surface,
 * or density tokens on an isolated subtree without mutating `:root`.
 */
export function AppearanceScope({
  theme,
  accent,
  surface,
  density,
  className,
  children,
  ...props
}: AppearanceScopeProps) {
  return (
    <div
      data-appearance-scope=""
      data-theme={theme}
      data-accent={accent}
      data-surface={surface && surface !== 'default' ? surface : undefined}
      data-density={density && density !== 'comfortable' ? density : undefined}
      className={cn(theme === 'dark' && 'dark', 'text-[var(--app-fg)]', className)}
      {...props}
    >
      {children}
    </div>
  )
}
