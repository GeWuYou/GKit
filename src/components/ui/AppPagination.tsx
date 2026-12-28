import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useContainerDensity } from '../../hooks/useContainerDensity.js'
import { cn, formatNumber } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi, type WorkbenchUiMessages } from '../../provider/WorkbenchUiProvider.js'
import { AppSelect } from './AppSelect.js'
import { Button } from './Button.js'
import { Input } from './Controls.js'

export interface AppPaginationProps {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  /** Called when page size changes; callers own resetting page to 1 atomically. */
  onPageSizeChange?: (pageSize: number) => void
  pageSizes?: readonly number[]
  disabled?: boolean
  showEmpty?: boolean
  /** Visual container style: `'bar'` (table/card footer with top border) or `'standalone'`. Defaults to `'bar'`. */
  variant?: 'bar' | 'standalone'
  /** Hide prev/page/next controls when `totalPages <= 1` while keeping total and page size selector. Defaults to `true`. */
  hidePagerOnSinglePage?: boolean
  /** Show the total count status text on the start edge. Defaults to `true`. */
  showTotal?: boolean
  /** Show the page-size selector when `onPageSizeChange` is provided. Defaults to `true`. */
  showSizePicker?: boolean
  /** Show quick page-jump input on desktop and compact direct-jump input on narrow layouts. Defaults to `true`. */
  showQuickJumper?: boolean
  /** Force compact prev + page-jump + next controls regardless of container width. */
  simple?: boolean
  labels?: Partial<WorkbenchUiMessages['pagination']>
  className?: string
}

export type PageToken = number | 'ellipsis-left' | 'ellipsis-right'

export function buildPaginationTokens(currentPage: number, totalPages: number): PageToken[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }

  const tokens: PageToken[] = [1]
  const start = Math.max(2, currentPage - 1)
  const end = Math.min(totalPages - 1, currentPage + 1)

  if (start > 2) {
    tokens.push(start === 3 ? 2 : 'ellipsis-left')
  }
  for (let p = start; p <= end; p += 1) {
    tokens.push(p)
  }
  if (end < totalPages - 1) {
    tokens.push(end === totalPages - 2 ? totalPages - 1 : 'ellipsis-right')
  }
  tokens.push(totalPages)

  return tokens
}

export function AppPagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizes = [10, 20, 50],
  disabled = false,
  showEmpty = false,
  variant = 'bar',
  hidePagerOnSinglePage = true,
  showTotal = true,
  showSizePicker = true,
  showQuickJumper = true,
  simple = false,
  labels,
  className,
}: AppPaginationProps) {
  const { locale, messages } = useWorkbenchUi()
  const t = { ...messages.pagination, ...labels }
  const navRef = useRef<HTMLElement | null>(null)
  const density = useContainerDensity(navRef, 'comfortable')

  const safePageSize = Math.max(1, pageSize)
  const totalPages = Math.max(1, Math.ceil(total / safePageSize))
  const currentPage = Math.min(Math.max(1, page), totalPages)

  const [jumpValue, setJumpValue] = useState('')
  const [compactValue, setCompactValue] = useState(() => String(currentPage))

  useEffect(() => {
    setCompactValue(String(currentPage))
  }, [currentPage])

  if (!showEmpty && total === 0) return null

  const showSizeSelector = showSizePicker && Boolean(onPageSizeChange) && pageSizes.length > 0
  const showPager = !(hidePagerOnSinglePage && totalPages <= 1)
  if (!showTotal && !showSizeSelector && !showPager) return null

  const tokens = buildPaginationTokens(currentPage, totalPages)
  const isCompact = density === 'compact' || simple

  const pageSizeOptions = pageSizes.map((size) => ({
    value: String(size),
    label: formatUiMessage(t.perPage, { size }),
  }))

  function handlePageSizeChange(raw: string) {
    const nextSize = Number.parseInt(raw, 10)
    if (!Number.isFinite(nextSize) || nextSize <= 0 || nextSize === safePageSize) return
    onPageSizeChange?.(nextSize)
  }

  function handleJumpKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const parsed = Number.parseInt(jumpValue.trim(), 10)
    if (!Number.isFinite(parsed)) {
      setJumpValue('')
      return
    }
    const clamped = Math.min(Math.max(1, parsed), totalPages)
    setJumpValue('')
    if (clamped !== currentPage) {
      onPageChange(clamped)
    }
  }

  function commitCompactJump() {
    const parsed = Number.parseInt(compactValue.trim(), 10)
    if (!Number.isFinite(parsed)) {
      setCompactValue(String(currentPage))
      return
    }
    const clamped = Math.min(Math.max(1, parsed), totalPages)
    setCompactValue(String(clamped))
    if (clamped !== currentPage) {
      onPageChange(clamped)
    }
  }

  function handleCompactKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    commitCompactJump()
  }

  return (
    <nav
      ref={navRef}
      aria-label={t.navLabel}
      data-density={density}
      className={cn(
        variant === 'bar' ? 'px-4 sm:px-5 py-3 border-t border-[var(--app-border)]' : 'py-2',
        'flex flex-wrap items-center justify-between gap-2.5 text-xs text-[var(--app-fg-muted)] min-w-0',
        className,
      )}
    >
      {showTotal && (
        <div role="status" className="tabular-nums font-medium text-[var(--app-fg-muted)] whitespace-nowrap">
          {formatUiMessage(t.total, { total: formatNumber(total, locale) })}
        </div>
      )}

      {(showSizeSelector || showPager) && (
        <div className="ml-auto flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 shrink-0">
          {showSizeSelector && (
            <AppSelect
              layout="inline"
              value={String(safePageSize)}
              onValueChange={handlePageSizeChange}
              options={pageSizeOptions}
              disabled={disabled}
              ariaLabel={t.pageSizeLabel}
              className="h-9 text-xs shrink-0"
            />
          )}

          {showPager && isCompact && (
            <div className="inline-flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9"
                disabled={disabled || currentPage <= 1}
                aria-label={t.prev}
                onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              {showQuickJumper ? (
                <div className="inline-flex items-center gap-1">
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={compactValue}
                    onChange={(e) => setCompactValue(e.target.value.replace(/[^0-9]/g, ''))}
                    onKeyDown={handleCompactKeyDown}
                    onBlur={commitCompactJump}
                    disabled={disabled}
                    aria-label={t.jumpInputLabel}
                    className="h-9 w-12 px-1.5 text-center text-xs tabular-nums"
                  />
                  <span className="text-xs font-medium tabular-nums text-[var(--app-fg-muted)] whitespace-nowrap">
                    / {totalPages}
                  </span>
                </div>
              ) : (
                <span className="px-2 text-xs font-medium tabular-nums text-[var(--app-fg)] whitespace-nowrap">
                  {currentPage} / {totalPages}
                </span>
              )}
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9"
                disabled={disabled || currentPage >= totalPages}
                aria-label={t.next}
                onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}

          {showPager && !isCompact && (
            <>
              {/* CSS responsive fallback (< sm) before ResizeObserver reports narrow width */}
              <div className="inline-flex sm:hidden items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-9 w-9"
                  disabled={disabled || currentPage <= 1}
                  aria-label={t.prev}
                  onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="px-1.5 text-xs font-medium tabular-nums text-[var(--app-fg)] whitespace-nowrap">
                  {currentPage} / {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-9 w-9"
                  disabled={disabled || currentPage >= totalPages}
                  aria-label={t.next}
                  onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              {/* Desktop controls (>= sm): page buttons + optional quick jump */}
              <div className="hidden sm:inline-flex items-center gap-2">
                <div className="inline-flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9"
                    disabled={disabled || currentPage <= 1}
                    aria-label={t.prev}
                    onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>

                  {tokens.map((token) =>
                    typeof token === 'number' ? (
                      <Button
                        key={token}
                        type="button"
                        variant={token === currentPage ? 'default' : 'outline'}
                        size="sm"
                        className="h-9 min-w-9 px-2.5 tabular-nums"
                        disabled={disabled}
                        aria-current={token === currentPage ? 'page' : undefined}
                        aria-label={formatUiMessage(t.pageLabel, { page: token })}
                        onClick={() => {
                          if (token !== currentPage) onPageChange(token)
                        }}
                      >
                        {token}
                      </Button>
                    ) : (
                      <span
                        key={token}
                        aria-hidden="true"
                        className="inline-flex h-9 w-7 items-center justify-center text-[var(--app-fg-faint)] select-none"
                      >
                        …
                      </span>
                    ),
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9"
                    disabled={disabled || currentPage >= totalPages}
                    aria-label={t.next}
                    onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>

                {showQuickJumper && totalPages > 1 && (
                  <div className="hidden md:inline-flex items-center gap-1.5">
                    <span className="whitespace-nowrap">{t.jumpTo}</span>
                    <Input
                      type="text"
                      inputMode="numeric"
                      value={jumpValue}
                      onChange={(e) => setJumpValue(e.target.value.replace(/[^0-9]/g, ''))}
                      onKeyDown={handleJumpKeyDown}
                      placeholder={String(currentPage)}
                      disabled={disabled}
                      aria-label={t.jumpInputLabel}
                      className="h-9 w-14 px-2 text-center text-xs tabular-nums"
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </nav>
  )
}
