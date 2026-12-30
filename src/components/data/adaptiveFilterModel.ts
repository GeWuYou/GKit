import type { ReactNode } from 'react'
import { CONTAINER_BREAKPOINTS } from '../../hooks/useContainerDensity.js'
import type { DateRangePreset, DateRangeValue } from '../ui/AppDateRangePicker.js'
import {
  formatDateTimeRangeLabel,
  type DateTimeRangePreset,
  type DateTimeRangeTimezoneMode,
  type DateTimeRangeValue,
} from '../ui/AppDateTimeRangePicker.js'
import type { MenuAction } from '../ui/menuActions.js'

export type AdaptiveFilterTier = 'none' | 'inline' | 'compact-popover' | 'overflow-editor' | 'mobile-drawer'

export type AdaptiveFilterControl = 'select' | 'multi-select' | 'text' | 'date-range' | 'datetime-range' | 'custom'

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
  readonly dateTimePresets?: readonly DateTimeRangePreset[]
  readonly defaultTimezoneMode?: DateTimeRangeTimezoneMode
  readonly allowTimezoneToggle?: boolean
  readonly showSeconds?: boolean
  readonly datePresets?: readonly DateRangePreset[]
  readonly minDate?: string
  readonly maxDate?: string
  readonly timeZone?: string
}

export interface AdaptiveFilterLayoutInput<T extends AdaptiveFilterFieldLike> {
  readonly fields: readonly T[]
  readonly containerWidth: number
  readonly defaultWidth?: number
  readonly reservedWidth?: number
  readonly fieldWidths?: Readonly<Record<string, number>>
  readonly gap?: number
  readonly overflowTriggerWidth?: number
  readonly maxInline?: number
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
  'datetime-range': 288,
}

export function serializeDateTimeRangeFilterValue(range: DateTimeRangeValue): string {
  if (!range.start && !range.end) return ''
  return `${range.start ?? ''}..${range.end ?? ''}${range.mode ? `|${range.mode}` : ''}`
}

export function parseDateTimeRangeFilterValue(
  value: AdaptiveFilterValue,
  defaultMode?: DateTimeRangeTimezoneMode,
): DateTimeRangeValue {
  if (typeof value !== 'string' || !value.trim()) return { start: null, end: null, mode: defaultMode }
  const trimmed = value.trim()
  const pipeIdx = trimmed.lastIndexOf('|')
  const suffix = pipeIdx >= 0 ? trimmed.slice(pipeIdx + 1).trim() : ''
  const hasMode = suffix === 'utc' || suffix === 'local'
  const [startRaw = '', endRaw = ''] = (hasMode ? trimmed.slice(0, pipeIdx) : trimmed).split('..')
  return { start: startRaw.trim() || null, end: endRaw.trim() || null, mode: hasMode ? suffix : defaultMode }
}

export function serializeDateRangeFilterValue(range: DateRangeValue): string {
  return !range.start && !range.end ? '' : `${range.start ?? ''}..${range.end ?? ''}`
}

export function parseDateRangeFilterValue(value: AdaptiveFilterValue): DateRangeValue {
  if (typeof value !== 'string' || !value.trim()) return { start: null, end: null }
  const [startRaw = '', endRaw = ''] = value.trim().split('..')
  return { start: startRaw.trim() || null, end: endRaw.trim() || null }
}

export function estimateFilterFieldWidth(
  field: AdaptiveFilterFieldLike,
  measuredWidths?: Readonly<Record<string, number>>,
): number {
  const measured = measuredWidths?.[field.key]
  if (typeof measured === 'number' && Number.isFinite(measured) && measured > 0) return measured
  if (typeof field.estimatedWidth === 'number' && Number.isFinite(field.estimatedWidth) && field.estimatedWidth > 0) {
    return field.estimatedWidth
  }
  return CONTROL_WIDTH_ESTIMATES[field.control ?? 'select'] ?? CONTROL_WIDTH_ESTIMATES.select
}

export function sortFieldsByPriority<T extends AdaptiveFilterFieldLike>(fields: readonly T[]): readonly T[] {
  if (fields.length <= 1) return [...fields]
  return fields
    .map((field, index) => ({ field, index, priority: field.priority ?? 0 }))
    .sort((a, b) => b.priority - a.priority || a.index - b.index)
    .map((entry) => entry.field)
}

export function resolveEffectiveMaxInline(containerWidth: number, explicitMaxInline?: number): number {
  return explicitMaxInline !== undefined
    ? Math.max(0, Math.floor(explicitMaxInline))
    : containerWidth >= CONTAINER_BREAKPOINTS.l
      ? 4
      : 3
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
    inlineKeys: new Set(inlineFields.map((f) => f.key)),
    overflowKeys: new Set(overflowFields.map((f) => f.key)),
    effectiveMaxInline,
  }
}

function fitsAllInline(widths: readonly number[], gap: number, available: number): boolean {
  return widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1) <= available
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
  for (let i = 0; i < sorted.length; i += 1) {
    const nextUsed = inlineFields.length > 0 ? used + gap + widths[i] : widths[i]
    if (inlineFields.length < effectiveMaxInline && nextUsed <= budgetWithTrigger) {
      inlineFields.push(sorted[i])
      used = nextUsed
    } else {
      overflowFields.push(sorted[i])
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
  return overflowCount === 0 ? 'inline' : overflowCount <= 3 ? 'compact-popover' : 'overflow-editor'
}

/** Pure 4-tier progressive adaptive filter layout solver (`none` / `inline` / `compact-popover` / `overflow-editor` / `mobile-drawer`). */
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
  if (effectiveMaxInline === 0) return buildLayoutResult('mobile-drawer', [], sorted, effectiveMaxInline)
  if (measuredWidth < compactThreshold) {
    return sorted.length === 1
      ? buildLayoutResult('inline', sorted, [], effectiveMaxInline)
      : buildLayoutResult('mobile-drawer', [sorted[0]], sorted.slice(1), effectiveMaxInline)
  }
  const available = Math.max(0, measuredWidth - reservedWidth)
  const widths = sorted.map((field) => estimateFilterFieldWidth(field, input.fieldWidths))
  if (sorted.length <= effectiveMaxInline && fitsAllInline(widths, gap, available)) {
    return buildLayoutResult('inline', sorted, [], effectiveMaxInline)
  }
  const budgetWithTrigger = Math.max(0, available - overflowTriggerWidth - gap)
  const { inlineFields, overflowFields } = packInlineFields(sorted, widths, effectiveMaxInline, gap, budgetWithTrigger)
  if (inlineFields.length === 0) {
    if (available < MIN_DESKTOP_INLINE_BUDGET) return buildLayoutResult('mobile-drawer', [], sorted, effectiveMaxInline)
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
    (f) =>
      f.label.toLocaleLowerCase().includes(needle) ||
      f.key.toLocaleLowerCase().includes(needle) ||
      (f.group?.toLocaleLowerCase().includes(needle) ?? false),
  )
}

export function getAdaptiveFilterResetValue(field: AdaptiveFilterField): AdaptiveFilterValue {
  return field.defaultValue !== undefined ? field.defaultValue : field.control === 'multi-select' ? [] : ''
}

export function areAdaptiveFilterValuesEqual(left: AdaptiveFilterValue, right: AdaptiveFilterValue): boolean {
  if (left === right) return true
  return (
    Array.isArray(left) &&
    Array.isArray(right) &&
    left.length === right.length &&
    left.every((item, i) => item === right[i])
  )
}

export function isAdaptiveFilterActive(field: AdaptiveFilterField, value: AdaptiveFilterValue): boolean {
  if (field.isActive) return field.isActive(value)
  const reset = getAdaptiveFilterResetValue(field)
  if (areAdaptiveFilterValuesEqual(value, reset) || value === null || value === undefined) return false
  if (field.control === 'datetime-range') {
    const parsed = parseDateTimeRangeFilterValue(value, field.defaultTimezoneMode)
    return Boolean(parsed.start || parsed.end)
  }
  if (field.control === 'date-range') {
    const parsed = parseDateRangeFilterValue(value)
    return Boolean(parsed.start || parsed.end)
  }
  if (typeof value === 'string') return value.trim().length > 0
  return Array.isArray(value) && value.length > 0
}

export function formatAdaptiveFilterValue(field: AdaptiveFilterField, value: AdaptiveFilterValue): string {
  if (field.formatValue) return field.formatValue(value)
  if (value === null || value === undefined) return ''
  if (field.control === 'datetime-range' && typeof value === 'string') {
    const parsed = parseDateTimeRangeFilterValue(value, field.defaultTimezoneMode)
    return formatDateTimeRangeLabel(parsed, {
      timeZone: field.timeZone,
      presets: field.dateTimePresets,
      includeTimezone: field.allowTimezoneToggle !== false && parsed.mode === 'utc',
      includeSeconds: field.showSeconds,
    })
  }
  if (field.control === 'date-range' && typeof value === 'string') {
    const parsed = parseDateRangeFilterValue(value)
    if (!parsed.start && !parsed.end) return ''
    const matchedPreset = field.datePresets?.find(
      (preset) => preset.range.start === parsed.start && preset.range.end === parsed.end,
    )
    return matchedPreset ? matchedPreset.label : `${parsed.start ?? '…'} – ${parsed.end ?? '…'}`
  }
  if (typeof value === 'string') {
    return field.options?.find((opt) => opt.value === value)?.label ?? value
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
  for (const f of fields) {
    if (!f.disabled && isAdaptiveFilterActive(f, f.value)) patch[f.key] = getAdaptiveFilterResetValue(f)
  }
  return patch
}

export function buildAdaptiveFilterDiffPatch(
  fields: readonly AdaptiveFilterField[],
  draft: Readonly<Record<string, AdaptiveFilterValue>>,
): Record<string, AdaptiveFilterValue> {
  const patch: Record<string, AdaptiveFilterValue> = {}
  for (const f of fields) {
    const next = draft[f.key]
    if (!f.disabled && next !== undefined && !areAdaptiveFilterValuesEqual(f.value, next)) patch[f.key] = next
  }
  return patch
}

export function resolveVisibleActionGroupCount(
  totalGroups: number,
  density: 'compact' | 'comfortable' | 'spacious',
): number {
  const capacity = density === 'compact' ? 0 : density === 'spacious' ? 3 : 2
  return capacity === 0 ? 0 : totalGroups <= capacity ? totalGroups : Math.max(0, capacity - 1)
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
    fields.map((f) => [f.key, f.disabled ? (currentDraft[f.key] ?? f.value) : getAdaptiveFilterResetValue(f)]),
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
