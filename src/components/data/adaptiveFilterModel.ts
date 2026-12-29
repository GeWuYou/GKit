import type { ReactNode } from 'react'
import { CONTAINER_BREAKPOINTS } from '../../hooks/useContainerDensity.js'
import type { MenuAction } from '../ui/menuActions.js'

export type AdaptiveFilterTier = 'none' | 'inline' | 'compact-popover' | 'overflow-editor' | 'mobile-drawer'

export type AdaptiveFilterControl = 'select' | 'multi-select' | 'text' | 'custom'

export type AdaptiveFilterValue = string | readonly string[] | null

export interface AdaptiveFilterOption {
  readonly value: string
  readonly label: string
  readonly hint?: string
  readonly disabled?: boolean
}

export interface AdaptiveFilterFieldLike {
  readonly key: string
  readonly label?: string
  readonly control?: string
  readonly priority?: number
  readonly group?: string
  readonly estimatedWidth?: number
}

export interface AdaptiveFilterFieldRenderContext {
  readonly field: AdaptiveFilterField
  readonly value: AdaptiveFilterValue
  readonly onChange: (value: AdaptiveFilterValue) => void
  readonly inPanel: boolean
}

export interface AdaptiveFilterField extends AdaptiveFilterFieldLike {
  readonly key: string
  readonly label: string
  readonly control?: AdaptiveFilterControl
  readonly value: AdaptiveFilterValue
  readonly defaultValue?: AdaptiveFilterValue
  readonly options?: readonly AdaptiveFilterOption[]
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly priority?: number
  readonly group?: string
  readonly estimatedWidth?: number
  readonly isActive?: (value: AdaptiveFilterValue) => boolean
  readonly formatValue?: (value: AdaptiveFilterValue) => string
  readonly renderField?: (context: AdaptiveFilterFieldRenderContext) => ReactNode
}

export interface AdaptiveFilterLayoutInput<T extends AdaptiveFilterFieldLike> {
  readonly fields: readonly T[]
  /** Measured container width in px (<= 0 falls back to defaultWidth). */
  readonly containerWidth: number
  /** Fallback width used before ResizeObserver emits (default 1024). */
  readonly defaultWidth?: number
  /** Width reserved for leading/search/sorting/trailing controls in px. */
  readonly reservedWidth?: number
  /** Optional measured width per field key in px. */
  readonly fieldWidths?: Readonly<Record<string, number>>
  /** Gap between inline controls in px (default 12). */
  readonly gap?: number
  /** Width of the overflow trigger button in px (default 44). */
  readonly overflowTriggerWidth?: number
  /** Max inline fields cap (defaults to 3; 4 on spacious/wide >= 1280px). */
  readonly maxInline?: number
  /** Compact container width threshold in px (defaults to CONTAINER_BREAKPOINTS.s = 640). */
  readonly compactThreshold?: number
}

export interface AdaptiveFilterLayoutResult<T extends AdaptiveFilterFieldLike> {
  readonly tier: AdaptiveFilterTier
  readonly inlineFields: readonly T[]
  readonly overflowFields: readonly T[]
  readonly inlineKeys: ReadonlySet<string>
  readonly overflowKeys: ReadonlySet<string>
  readonly effectiveMaxInline: number
}

export interface FilterFieldGroup<T> {
  readonly group: string | null
  readonly fields: readonly T[]
}

const DEFAULT_GAP = 12
const DEFAULT_OVERFLOW_TRIGGER_WIDTH = 44
const MIN_DESKTOP_INLINE_BUDGET = 140

const CONTROL_WIDTH_ESTIMATES: Readonly<Record<string, number>> = {
  select: 176,
  'multi-select': 200,
  text: 200,
  custom: 200,
  range: 288,
  'date-range': 248,
}

export function estimateFilterFieldWidth(
  field: AdaptiveFilterFieldLike,
  measuredWidths?: Readonly<Record<string, number>>,
): number {
  const measured = measuredWidths?.[field.key]
  if (typeof measured === 'number' && Number.isFinite(measured) && measured > 0) {
    return measured
  }
  if (typeof field.estimatedWidth === 'number' && Number.isFinite(field.estimatedWidth) && field.estimatedWidth > 0) {
    return field.estimatedWidth
  }
  const control = field.control ?? 'select'
  return CONTROL_WIDTH_ESTIMATES[control] ?? CONTROL_WIDTH_ESTIMATES.select
}

export function sortFieldsByPriority<T extends AdaptiveFilterFieldLike>(fields: readonly T[]): readonly T[] {
  if (fields.length <= 1) return [...fields]
  return fields
    .map((field, index) => ({ field, index, priority: field.priority ?? 0 }))
    .sort((a, b) => b.priority - a.priority || a.index - b.index)
    .map((entry) => entry.field)
}

export function resolveEffectiveMaxInline(containerWidth: number, explicitMaxInline?: number): number {
  if (explicitMaxInline !== undefined) {
    return Math.max(0, Math.floor(explicitMaxInline))
  }
  return containerWidth >= CONTAINER_BREAKPOINTS.l ? 4 : 3
}

function buildLayoutResult<T extends AdaptiveFilterFieldLike>(
  tier: AdaptiveFilterTier,
  inlineFields: readonly T[],
  overflowFields: readonly T[],
  effectiveMaxInline: number,
): AdaptiveFilterLayoutResult<T> {
  return {
    tier,
    inlineFields,
    overflowFields,
    inlineKeys: new Set(inlineFields.map((field) => field.key)),
    overflowKeys: new Set(overflowFields.map((field) => field.key)),
    effectiveMaxInline,
  }
}

function fitsAllInline(widths: readonly number[], gap: number, available: number): boolean {
  const totalNeeded = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1)
  return totalNeeded <= available
}

function packInlineFields<T extends AdaptiveFilterFieldLike>(
  sorted: readonly T[],
  widths: readonly number[],
  effectiveMaxInline: number,
  gap: number,
  budgetWithTrigger: number,
): { inlineFields: T[]; overflowFields: T[] } {
  const inlineFields: T[] = []
  const overflowFields: T[] = []
  let used = 0

  for (let index = 0; index < sorted.length; index += 1) {
    const field = sorted[index]
    const width = widths[index]
    const nextUsed = inlineFields.length > 0 ? used + gap + width : width
    if (inlineFields.length < effectiveMaxInline && nextUsed <= budgetWithTrigger) {
      inlineFields.push(field)
      used = nextUsed
    } else {
      overflowFields.push(field)
    }
  }

  return { inlineFields, overflowFields }
}

function resolveMeasuredWidth(containerWidth: number, defaultWidth?: number): number {
  return Number.isFinite(containerWidth) && containerWidth > 0
    ? containerWidth
    : (defaultWidth ?? CONTAINER_BREAKPOINTS.m)
}

function resolveOverflowTier(overflowCount: number): AdaptiveFilterTier {
  if (overflowCount === 0) return 'inline'
  return overflowCount <= 3 ? 'compact-popover' : 'overflow-editor'
}

/**
 * Pure 4-tier progressive adaptive filter layout solver.
 *
 * - 0 fields -> `'none'`
 * - Compact container (`< 640px`) or zero-slot budget -> `'mobile-drawer'`
 * - All fields fit inline within cap & width -> `'inline'`
 * - 1..3 overflowed fields -> `'compact-popover'`
 * - >= 4 overflowed fields -> `'overflow-editor'`
 */
export function computeAdaptiveFilterLayout<T extends AdaptiveFilterFieldLike>(
  input: AdaptiveFilterLayoutInput<T>,
): AdaptiveFilterLayoutResult<T> {
  if (input.fields.length === 0) return buildLayoutResult('none', [], [], 0)

  const compactThreshold = input.compactThreshold ?? CONTAINER_BREAKPOINTS.s
  const gap = input.gap ?? DEFAULT_GAP
  const overflowTriggerWidth = input.overflowTriggerWidth ?? DEFAULT_OVERFLOW_TRIGGER_WIDTH
  const reservedWidth = Math.max(0, input.reservedWidth ?? 0)
  const measuredWidth = resolveMeasuredWidth(input.containerWidth, input.defaultWidth)

  const sorted = sortFieldsByPriority(input.fields)
  const effectiveMaxInline = resolveEffectiveMaxInline(measuredWidth, input.maxInline)

  if (effectiveMaxInline === 0) {
    return buildLayoutResult('mobile-drawer', [], sorted, effectiveMaxInline)
  }

  if (measuredWidth < compactThreshold) {
    if (sorted.length === 1) {
      return buildLayoutResult('inline', sorted, [], effectiveMaxInline)
    }
    return buildLayoutResult('mobile-drawer', [sorted[0]], sorted.slice(1), effectiveMaxInline)
  }

  const available = Math.max(0, measuredWidth - reservedWidth)
  const widths = sorted.map((field) => estimateFilterFieldWidth(field, input.fieldWidths))

  if (sorted.length <= effectiveMaxInline && fitsAllInline(widths, gap, available)) {
    return buildLayoutResult('inline', sorted, [], effectiveMaxInline)
  }

  const budgetWithTrigger = Math.max(0, available - overflowTriggerWidth - gap)
  const { inlineFields, overflowFields } = packInlineFields(sorted, widths, effectiveMaxInline, gap, budgetWithTrigger)

  if (inlineFields.length === 0) {
    if (available < MIN_DESKTOP_INLINE_BUDGET) {
      return buildLayoutResult('mobile-drawer', [], sorted, effectiveMaxInline)
    }
    inlineFields.push(sorted[0])
    overflowFields.splice(0, overflowFields.length, ...sorted.slice(1))
  }

  return buildLayoutResult(resolveOverflowTier(overflowFields.length), inlineFields, overflowFields, effectiveMaxInline)
}

export function groupFilterFields<T extends { readonly group?: string }>(
  fields: readonly T[],
): readonly FilterFieldGroup<T>[] {
  const groups: { group: string | null; fields: T[] }[] = []
  const byName = new Map<string | null, { group: string | null; fields: T[] }>()
  for (const field of fields) {
    const key = field.group?.trim() || null
    let bucket = byName.get(key)
    if (!bucket) {
      bucket = { group: key, fields: [] }
      byName.set(key, bucket)
      groups.push(bucket)
    }
    bucket.fields.push(field)
  }
  return groups
}

export function filterFieldsByQuery<
  T extends { readonly key: string; readonly label: string; readonly group?: string },
>(fields: readonly T[], query: string): readonly T[] {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return fields
  return fields.filter(
    (field) =>
      field.label.toLocaleLowerCase().includes(needle) ||
      field.key.toLocaleLowerCase().includes(needle) ||
      (field.group?.toLocaleLowerCase().includes(needle) ?? false),
  )
}

export function getAdaptiveFilterResetValue(field: AdaptiveFilterField): AdaptiveFilterValue {
  if (field.defaultValue !== undefined) return field.defaultValue
  return field.control === 'multi-select' ? [] : ''
}

export function areAdaptiveFilterValuesEqual(left: AdaptiveFilterValue, right: AdaptiveFilterValue): boolean {
  if (left === right) return true
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, idx) => item === right[idx])
  }
  return false
}

export function isAdaptiveFilterActive(field: AdaptiveFilterField, value: AdaptiveFilterValue): boolean {
  if (field.isActive) return field.isActive(value)
  const reset = getAdaptiveFilterResetValue(field)
  if (areAdaptiveFilterValuesEqual(value, reset)) return false
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  return false
}

export function formatAdaptiveFilterValue(field: AdaptiveFilterField, value: AdaptiveFilterValue): string {
  if (field.formatValue) return field.formatValue(value)
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') {
    const matched = field.options?.find((opt) => opt.value === value)
    return matched ? matched.label : value
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => field.options?.find((opt) => opt.value === item)?.label ?? item)
      .filter(Boolean)
      .join(', ')
  }
  return ''
}

export function filterAdaptiveOptions(
  options: readonly AdaptiveFilterOption[] | undefined,
  query: string,
  selectedValues: ReadonlySet<string>,
): readonly AdaptiveFilterOption[] {
  const list = options ?? []
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return list
  return list.filter(
    (opt) =>
      selectedValues.has(opt.value) ||
      opt.label.toLocaleLowerCase().includes(needle) ||
      opt.value.toLocaleLowerCase().includes(needle),
  )
}

export function buildAdaptiveFilterResetPatch(
  fields: readonly AdaptiveFilterField[],
): Record<string, AdaptiveFilterValue> {
  const patch: Record<string, AdaptiveFilterValue> = {}
  for (const field of fields) {
    if (!field.disabled && isAdaptiveFilterActive(field, field.value)) {
      patch[field.key] = getAdaptiveFilterResetValue(field)
    }
  }
  return patch
}

export function buildAdaptiveFilterDiffPatch(
  fields: readonly AdaptiveFilterField[],
  draft: Readonly<Record<string, AdaptiveFilterValue>>,
): Record<string, AdaptiveFilterValue> {
  const patch: Record<string, AdaptiveFilterValue> = {}
  for (const field of fields) {
    const next = draft[field.key]
    if (!field.disabled && next !== undefined && !areAdaptiveFilterValuesEqual(field.value, next)) {
      patch[field.key] = next
    }
  }
  return patch
}

export function resolveVisibleActionGroupCount(
  totalGroups: number,
  density: 'compact' | 'comfortable' | 'spacious',
): number {
  const capacity = density === 'compact' ? 0 : density === 'spacious' ? 3 : 2
  if (capacity === 0) return 0
  return totalGroups <= capacity ? totalGroups : Math.max(0, capacity - 1)
}

export interface AdaptiveFilterActionItem {
  readonly key: string
  readonly label: string
  readonly icon?: ReactNode
  readonly selected?: boolean
  readonly disabled?: boolean
  readonly destructive?: boolean
  readonly onSelect?: () => void
}

export interface AdaptiveFilterActionGroup {
  readonly key: string
  readonly label?: string
  readonly actions: readonly AdaptiveFilterActionItem[]
}

export interface AdaptiveQuickFilterOption {
  readonly id: string
  readonly label: string
}

export interface AppAdaptiveFilterToolbarProps {
  label: string
  fields: readonly AdaptiveFilterField[]
  onFieldChange?: (key: string, value: AdaptiveFilterValue) => void
  onCommit?: (changes: Readonly<Record<string, AdaptiveFilterValue>>) => void
  onResetAll?: () => void
  searchValue?: string
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
  searchAriaLabel?: string
  searchPending?: boolean
  maxInline?: number
  showInlineChips?: boolean
  actionGroups?: readonly AdaptiveFilterActionGroup[]
  onSelectAction?: (key: string) => void
  quickFilters?: readonly AdaptiveQuickFilterOption[]
  activeQuickFilter?: string
  onQuickFilterChange?: (id: string) => void
  quickFilterAriaLabel?: string
  leading?: ReactNode
  sorting?: ReactNode
  trailing?: ReactNode
  className?: string
}

export function mapActionGroupsToMenuActions(
  groups: readonly AdaptiveFilterActionGroup[],
  onSelectAction?: (key: string) => void,
): MenuAction[] {
  return groups.flatMap((group, gIdx) =>
    group.actions.map((action, aIdx) => ({
      key: action.key,
      group: { key: group.key, order: gIdx * 10 },
      order: aIdx,
      label: action.label,
      icon: action.icon,
      disabled: action.disabled,
      destructive: action.destructive,
      onSelect: () => {
        action.onSelect?.()
        onSelectAction?.(action.key)
      },
    })),
  )
}

export function buildAdaptiveFilterResetDraft(
  fields: readonly AdaptiveFilterField[],
  currentDraft: Readonly<Record<string, AdaptiveFilterValue>>,
): Record<string, AdaptiveFilterValue> {
  return Object.fromEntries(
    fields.map((field) => [
      field.key,
      field.disabled ? (currentDraft[field.key] ?? field.value) : getAdaptiveFilterResetValue(field),
    ]),
  )
}

export function buildAppliedAdaptiveFilterChips(params: {
  fields: readonly AdaptiveFilterField[]
  overflowKeys: ReadonlySet<string>
  tier: AdaptiveFilterTier
  showInlineChips: boolean
  onRemoveField: (key: string, resetValue: AdaptiveFilterValue) => void
  onEditField: (key: string) => void
}): { key: string; label: string; value: string; onRemove: () => void; onEdit?: () => void }[] {
  const { fields, overflowKeys, tier, showInlineChips, onRemoveField, onEditField } = params
  return fields.flatMap((field) => {
    if (!isAdaptiveFilterActive(field, field.value)) return []
    const isOverflow = overflowKeys.has(field.key)
    if (!showInlineChips && !isOverflow) return []
    const canEdit = isOverflow || tier === 'mobile-drawer'
    return [
      {
        key: field.key,
        label: field.label,
        value: formatAdaptiveFilterValue(field, field.value),
        onRemove: () => onRemoveField(field.key, getAdaptiveFilterResetValue(field)),
        ...(canEdit ? { onEdit: () => onEditField(field.key) } : {}),
      },
    ]
  })
}
