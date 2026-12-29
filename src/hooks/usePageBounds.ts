import { useEffect, useRef } from 'react'

export interface PageBoundsPagination {
  readonly page: number
  readonly pageSize: number
  readonly total: number
}

export interface UsePageBoundsOptions {
  page: number
  pageSize: number
  pagination: PageBoundsPagination | undefined
  onPageChange: (page: number) => void
}

/**
 * Reconciles a fresh server pagination result against the current `page` and `pageSize`
 * without clamping against stale data from an earlier query.
 */
export function usePageBounds({ page, pageSize, pagination, onPageChange }: UsePageBoundsOptions): void {
  const onPageChangeRef = useRef(onPageChange)

  useEffect(() => {
    onPageChangeRef.current = onPageChange
  }, [onPageChange])

  useEffect(() => {
    if (!pagination) return
    if (pagination.page !== page || pagination.pageSize !== pageSize) return

    const safeSize = Math.max(1, pagination.pageSize)
    const last = Math.max(1, Math.ceil(pagination.total / safeSize))
    if (page > last) {
      onPageChangeRef.current(last)
    }
  }, [page, pageSize, pagination])
}
