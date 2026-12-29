import { useEffect, useState } from 'react'

export interface UseLoadingRowsOptions {
  /** Fallback row count before any rows have loaded. Defaults to `5`. */
  initial?: number
  /** Minimum skeleton row count. Defaults to `3`. */
  min?: number
  /** Maximum skeleton row count. Defaults to `10`. */
  max?: number
}

function clampRows(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)))
}

/**
 * Remembers the last non-zero table row count clamped to `[min, max]` so skeleton loaders
 * match expected page height and prevent layout shifts during pagination or refetch.
 */
export function useLoadingRows(rowCount: number, options: UseLoadingRowsOptions = {}): number {
  const min = Math.max(1, options.min ?? 3)
  const max = Math.max(min, options.max ?? 10)
  const initial = clampRows(options.initial ?? 5, min, max)

  const [lastCount, setLastCount] = useState<number>(() => (rowCount > 0 ? clampRows(rowCount, min, max) : initial))

  useEffect(() => {
    if (rowCount > 0) {
      setLastCount(clampRows(rowCount, min, max))
    }
  }, [rowCount, min, max])

  return lastCount
}
