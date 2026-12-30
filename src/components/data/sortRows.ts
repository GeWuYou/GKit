import type { AppDataTableSort } from './DataTableHeader.js'

export type SortableValue = string | number | boolean | Date | null | undefined

function isMissingSortValue(value: SortableValue): value is null | undefined {
  if (value === null || value === undefined) return true
  if (typeof value === 'number' && Number.isNaN(value)) return true
  if (value instanceof Date && Number.isNaN(value.getTime())) return true
  return false
}

function comparePresentValues(
  left: Exclude<SortableValue, null | undefined>,
  right: Exclude<SortableValue, null | undefined>,
): number {
  if (typeof left === 'number' && typeof right === 'number') {
    return left === right ? 0 : left < right ? -1 : 1
  }
  if (left instanceof Date && right instanceof Date) {
    const lt = left.getTime()
    const rt = right.getTime()
    return lt === rt ? 0 : lt < rt ? -1 : 1
  }
  if (typeof left === 'boolean' && typeof right === 'boolean') {
    return left === right ? 0 : left ? 1 : -1
  }
  if (typeof left === 'string' && typeof right === 'string') {
    return left.localeCompare(right)
  }
  const leftNum = left instanceof Date ? left.getTime() : typeof left === 'boolean' ? Number(left) : left
  const rightNum = right instanceof Date ? right.getTime() : typeof right === 'boolean' ? Number(right) : right
  if (typeof leftNum === 'number' && typeof rightNum === 'number') {
    return leftNum === rightNum ? 0 : leftNum < rightNum ? -1 : 1
  }
  return String(left).localeCompare(String(right))
}

/**
 * Pure, stable client-side row sorter keyed by `AppDataTableSort`.
 * `null`, `undefined`, `NaN`, and invalid `Date` values always sort to the bottom
 * in both `'asc'` and `'desc'` directions; equal values preserve relative order.
 */
export function sortRowsByAccessor<T>(
  rows: readonly T[],
  sort: AppDataTableSort | null | undefined,
  accessors: Record<string, (row: T) => SortableValue>,
): T[] {
  if (!sort) return [...rows]
  const accessor = accessors[sort.key]
  if (!accessor) return [...rows]

  const direction = sort.direction === 'desc' ? -1 : 1
  return rows
    .map((row, index) => ({ row, index, value: accessor(row) }))
    .sort((a, b) => {
      if (isMissingSortValue(a.value)) {
        return isMissingSortValue(b.value) ? a.index - b.index : 1
      }
      if (isMissingSortValue(b.value)) return -1
      const cmp = comparePresentValues(a.value, b.value)
      return cmp !== 0 ? cmp * direction : a.index - b.index
    })
    .map((entry) => entry.row)
}
