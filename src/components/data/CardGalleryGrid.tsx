import { useState, type ComponentType, type ReactNode } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppSlider } from '../ui/AppSlider.js'
import { EmptyState, Skeleton } from '../ui/Controls.js'

export interface CardGalleryGridProps<T> {
  items: readonly T[]
  getItemKey: (item: T, index: number) => string
  renderItem: (item: T, index: number) => ReactNode
  loading?: boolean
  /** Number of skeleton tiles rendered while `loading` is true. Defaults to `6`. */
  skeletonCount?: number
  skeletonHeightClassName?: string
  /** Controlled minimum tile width in pixels. */
  tileWidth?: number
  /** Initial tile width in pixels when uncontrolled. Defaults to `240`. */
  defaultTileWidth?: number
  /** Lower bound of the optional thumbnail size slider. Defaults to `160`. */
  minTileWidth?: number
  /** Upper bound of the optional thumbnail size slider. Defaults to `420`. */
  maxTileWidth?: number
  tileWidthStep?: number
  onTileWidthChange?: (width: number) => void
  /** Display the built-in thumbnail size `<AppSlider>` control. Defaults to `false`. */
  showSizeSlider?: boolean
  sizeSliderAriaLabel?: string
  /** Optional slots rendered in the gallery toolbar bar alongside the size slider. */
  toolbarLeading?: ReactNode
  toolbarTrailing?: ReactNode
  emptyIcon?: ComponentType<{ className?: string }>
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: ReactNode
  gapClassName?: string
  className?: string
  gridClassName?: string
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(min, max), Math.max(Math.min(min, max), val))
}

/**
 * Responsive card/tile gallery grid with optional `<AppSlider>` thumbnail density control,
 * standardized `<Skeleton />` loading tiles, and `<EmptyState />` fallback.
 */
export function CardGalleryGrid<T>({
  items,
  getItemKey,
  renderItem,
  loading = false,
  skeletonCount = 6,
  skeletonHeightClassName = 'h-48',
  tileWidth: controlledTileWidth,
  defaultTileWidth = 240,
  minTileWidth = 160,
  maxTileWidth = 420,
  tileWidthStep = 16,
  onTileWidthChange,
  showSizeSlider = false,
  sizeSliderAriaLabel = 'Tile size',
  toolbarLeading,
  toolbarTrailing,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  emptyAction,
  gapClassName = 'gap-3',
  className,
  gridClassName,
}: CardGalleryGridProps<T>) {
  const { messages } = useWorkbenchUi()
  const [uncontrolledWidth, setUncontrolledWidth] = useState(() => clamp(defaultTileWidth, minTileWidth, maxTileWidth))

  const currentWidth = clamp(controlledTileWidth ?? uncontrolledWidth, minTileWidth, maxTileWidth)

  const handleWidthChange = (next: number) => {
    const clamped = clamp(Math.round(next), minTileWidth, maxTileWidth)
    if (controlledTileWidth === undefined) {
      setUncontrolledWidth(clamped)
    }
    onTileWidthChange?.(clamped)
  }

  const showToolbar = Boolean(toolbarLeading || toolbarTrailing || showSizeSlider)

  return (
    <div data-slot="card-gallery-grid" className={cn('min-w-0 space-y-3', className)}>
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">{toolbarLeading}</div>

          <div className="flex flex-wrap items-center gap-3">
            {showSizeSlider && (
              <div className="flex items-center gap-2">
                <ZoomOut className="h-3.5 w-3.5 shrink-0 text-[var(--app-fg-faint)]" aria-hidden="true" />
                <AppSlider
                  value={currentWidth}
                  min={minTileWidth}
                  max={maxTileWidth}
                  step={tileWidthStep}
                  ariaLabel={sizeSliderAriaLabel}
                  onValueChange={handleWidthChange}
                  className="w-28 sm:w-36"
                />
                <ZoomIn className="h-3.5 w-3.5 shrink-0 text-[var(--app-fg-faint)]" aria-hidden="true" />
              </div>
            )}
            {toolbarTrailing}
          </div>
        </div>
      )}

      {loading ? (
        <div
          data-slot="gallery-loading"
          style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${currentWidth}px), 1fr))` }}
          className={cn('grid', gapClassName, gridClassName)}
        >
          {Array.from({ length: Math.max(1, skeletonCount) }).map((_, idx) => (
            <Skeleton key={idx} className={cn('w-full rounded-xl', skeletonHeightClassName)} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle ?? messages.common.noResults}
          description={emptyDescription}
          action={emptyAction}
        />
      ) : (
        <div
          data-slot="gallery-grid"
          data-tile-width={currentWidth}
          style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${currentWidth}px), 1fr))` }}
          className={cn('grid', gapClassName, gridClassName)}
        >
          {items.map((item, idx) => (
            <div key={getItemKey(item, idx)} className="min-w-0">
              {renderItem(item, idx)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
