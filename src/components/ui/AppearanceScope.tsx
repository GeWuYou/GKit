import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn.js'
import type { DensityMode, ResolvedTheme, SurfaceMode } from '../../theme/bootstrap.js'
import type { PersonalizationSurfaceDepth } from '../../theme/personalization.js'

const SURFACE_DEPTH_SHADOW: Record<PersonalizationSurfaceDepth, string> = {
  flat: 'none',
  soft: 'var(--app-shadow-card)',
  elevated: 'var(--app-shadow-floating)',
}

export interface AppearanceScopeProps extends HTMLAttributes<HTMLDivElement> {
  theme?: ResolvedTheme
  accent?: string
  surface?: SurfaceMode
  density?: DensityMode
  surfaceDepth?: PersonalizationSurfaceDepth
  children?: ReactNode
}

/**
 * Scoped appearance container that overrides GKit theme, accent, calibrated neutral surface,
 * surface depth, or density tokens on an isolated subtree without mutating `:root`.
 */
export function AppearanceScope({
  theme,
  accent,
  surface,
  density,
  surfaceDepth,
  className,
  style,
  children,
  ...props
}: AppearanceScopeProps) {
  const mergedStyle: CSSProperties | undefined = surfaceDepth
    ? ({ '--app-shadow-value': SURFACE_DEPTH_SHADOW[surfaceDepth], ...style } as CSSProperties)
    : style

  return (
    <div
      data-appearance-scope=""
      data-theme={theme}
      data-accent={accent}
      data-surface={surface && surface !== 'default' ? surface : undefined}
      data-density={density && density !== 'comfortable' ? density : undefined}
      data-surface-depth={surfaceDepth}
      style={mergedStyle}
      className={cn(theme === 'dark' && 'dark', 'text-[var(--app-fg)]', className)}
      {...props}
    >
      {children}
    </div>
  )
}
