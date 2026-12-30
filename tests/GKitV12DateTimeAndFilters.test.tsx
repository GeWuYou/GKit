import { useState } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppAdaptiveFilterToolbar } from '../src/components/data/AppAdaptiveFilterToolbar.js'
import { AppAppliedFilters } from '../src/components/data/AppAppliedFilters.js'
import { AppFilterOverflowEditor } from '../src/components/data/AppFilterOverflowEditor.js'
import { AppListFilterToolbar } from '../src/components/data/AppListFilterToolbar.js'
import {
  formatAdaptiveFilterValue,
  parseDateTimeRangeFilterValue,
  serializeDateTimeRangeFilterValue,
  type AdaptiveFilterField,
} from '../src/components/data/adaptiveFilterModel.js'
import {
  AppDateTimeRangePicker,
  formatDateTimeRangeLabel,
  resolveDateTimeRangePreset,
  type DateTimeRangePreset,
  type DateTimeRangeValue,
} from '../src/components/ui/AppDateTimeRangePicker.js'
import { WorkbenchUiProvider } from '../src/provider/WorkbenchUiProvider.js'

function wrap(ui: React.ReactNode, locale: 'en' | 'zh-CN' = 'en') {
  return render(<WorkbenchUiProvider locale={locale}>{ui}</WorkbenchUiProvider>)
}

class ControlledResizeObserver {
  private static instances = new Set<ControlledResizeObserver>()
  private cb: ResizeObserverCallback
  private targets = new Set<Element>()

  constructor(cb: ResizeObserverCallback) {
    this.cb = cb
    ControlledResizeObserver.instances.add(this)
  }
  observe(target: Element) {
    this.targets.add(target)
  }
  unobserve(target: Element) {
    this.targets.delete(target)
  }
  disconnect() {
    this.targets.clear()
    ControlledResizeObserver.instances.delete(this)
  }
  static emitWidth(width: number) {
    for (const inst of ControlledResizeObserver.instances) {
      const entries = [...inst.targets].map(
        (target) =>
          ({
            target,
            contentRect: {
              width,
              height: 48,
              top: 0,
              left: 0,
              bottom: 48,
              right: width,
              x: 0,
              y: 0,
              toJSON: () => ({}),
            },
          }) as ResizeObserverEntry,
      )
      if (entries.length > 0) inst.cb(entries, inst as unknown as ResizeObserver)
    }
  }
}

describe('GKit v0.12.0 AppDateTimeRangePicker redesign', () => {
  it('renders single-row h-9 popover trigger with sibling (non-nested) clear button and zero raw inputs', () => {
    const onChange = vi.fn()
    const { container } = wrap(
      <AppDateTimeRangePicker
        value={{
          start: '2026-04-05T10:00:00.000Z',
          end: '2026-04-05T14:30:00.000Z',
          mode: 'utc',
        }}
        onValueChange={onChange}
      />,
    )

    expect(container.querySelector('input[type="date"], input[type="time"], input[type="datetime-local"]')).toBeNull()

    const trigger = screen.getByTestId('date-time-range-trigger')
    const clearBtn = screen.getByTestId('date-time-range-clear')
    expect(trigger.tagName).toBe('BUTTON')
    expect(trigger.className).toContain('h-9')
    expect(trigger.contains(clearBtn)).toBe(false)
    expect(clearBtn.contains(trigger)).toBe(false)
    expect(screen.getByTestId('date-time-range-tz-pill')).toHaveTextContent('UTC')
    expect(trigger.textContent).not.toContain('T10:00:00.000Z')

    fireEvent.click(clearBtn)
    expect(onChange).toHaveBeenCalledWith({ start: null, end: null, mode: 'utc' })
  })

  it('opens a single popover and applies a fresh factory preset in 1 click', () => {
    let nowMs = Date.UTC(2026, 4, 1, 11, 0, 0)
    const factory = vi.fn((mode: 'local' | 'utc'): DateTimeRangeValue => ({
      start: new Date(nowMs - 10 * 3_600_000).toISOString(),
      end: new Date(nowMs).toISOString(),
      mode,
    }))
    const presets: DateTimeRangePreset[] = [{ key: 'fresh', label: 'Last 10h', range: factory }]

    const onChange = vi.fn()
    wrap(
      <AppDateTimeRangePicker
        value={{ start: null, end: null, mode: 'utc' }}
        onValueChange={onChange}
        presets={presets}
      />,
    )

    // Popover is initially closed
    expect(screen.queryByRole('grid')).toBeNull()

    fireEvent.click(screen.getByTestId('date-time-range-trigger'))
    expect(screen.getByRole('grid')).toBeInTheDocument()

    // Clicking preset resolves fresh factory value, commits in 1 click, and closes popover
    fireEvent.click(screen.getByRole('button', { name: 'Last 10h' }))
    expect(factory).toHaveBeenCalledWith('utc')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({
      start: '2026-05-01T01:00:00.000Z',
      end: '2026-05-01T11:00:00.000Z',
      mode: 'utc',
    })
    expect(screen.queryByRole('grid')).toBeNull()

    // Advancing clock evaluates fresh timestamp via resolveDateTimeRangePreset
    nowMs = Date.UTC(2026, 4, 1, 12, 0, 0)
    expect(resolveDateTimeRangePreset(presets[0]!, 'utc')).toEqual({
      start: '2026-05-01T02:00:00.000Z',
      end: '2026-05-01T12:00:00.000Z',
      mode: 'utc',
    })
  })

  it('batches custom date+time edits behind Apply (1 commit) and rejects end < start with role="alert"', () => {
    const onChange = vi.fn()
    wrap(
      <AppDateTimeRangePicker
        value={{
          start: '2026-04-05T08:00:00.000Z',
          end: '2026-04-06T12:00:00.000Z',
          mode: 'utc',
        }}
        onValueChange={onChange}
      />,
    )

    fireEvent.click(screen.getByTestId('date-time-range-trigger'))

    // Pick new start and end dates inside the calendar grid
    fireEvent.click(document.querySelector('[data-date="2026-04-10"]')!)
    fireEvent.click(document.querySelector('[data-date="2026-04-10"]')!)

    // Adjust start time to 15:00 and end time to 10:00 -> invalid order!
    const startGroup = screen.getByRole('group', { name: 'Start time' })
    const endGroup = screen.getByRole('group', { name: 'End time' })
    const startHours = within(startGroup).getByRole('spinbutton', { name: 'Hours' })
    const endHours = within(endGroup).getByRole('spinbutton', { name: 'Hours' })

    fireEvent.change(startHours, { target: { value: '15' } })
    fireEvent.change(endHours, { target: { value: '10' } })

    // Still zero commits while editing
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('End time must be after start time')
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()

    // Fix end time to 18:00 -> alert disappears and Apply commits exactly once
    fireEvent.change(endHours, { target: { value: '18' } })
    expect(screen.queryByRole('alert')).toBeNull()
    const applyBtn = screen.getByRole('button', { name: 'Apply' })
    expect(applyBtn).not.toBeDisabled()

    fireEvent.click(applyBtn)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({
      start: '2026-04-10T15:00:00.000Z',
      end: '2026-04-10T18:59:00.000Z',
      mode: 'utc',
    })
  })

  it('auto-seeds today when editing time before picking a date and supports variant="inline"', () => {
    const onChange = vi.fn()
    wrap(
      <AppDateTimeRangePicker
        variant="inline"
        value={{ start: null, end: null, mode: 'utc' }}
        onValueChange={onChange}
      />,
    )

    // Inline variant renders embedded grid without popover trigger
    expect(screen.queryByTestId('date-time-range-trigger')).toBeNull()
    expect(screen.getByRole('grid')).toBeInTheDocument()

    // Editing start time before selecting a date auto-seeds today in UTC and emits immediately
    const startGroup = screen.getByRole('group', { name: 'Start time' })
    const startHours = within(startGroup).getByRole('spinbutton', { name: 'Hours' })
    fireEvent.change(startHours, { target: { value: '09' } })
    expect(onChange).toHaveBeenCalledTimes(1)
    const emitted = onChange.mock.calls[0]![0] as DateTimeRangeValue
    expect(emitted.mode).toBe('utc')
    expect(emitted.start).toMatch(/^\d{4}-\d{2}-\d{2}T09:00:00\.000Z$/)
  })

  it('formats concise tabular-nums labels via formatDateTimeRangeLabel without raw ISO', () => {
    const label = formatDateTimeRangeLabel(
      { start: '2025-04-05T08:15:00.000Z', end: '2025-04-06T17:45:00.000Z', mode: 'utc' },
      { includeTimezone: true },
    )
    expect(label).toBe('2025-04-05 08:15 – 2025-04-06 17:45 (UTC)')
    expect(label).not.toContain('T08:15')

    const presetLabel = formatDateTimeRangeLabel(
      { start: '2025-04-05T08:15:00.000Z', end: '2025-04-06T17:45:00.000Z', mode: 'utc' },
      {
        presets: [
          {
            key: 'fixed',
            label: 'Sprint Window',
            range: { start: '2025-04-05T08:15:00.000Z', end: '2025-04-06T17:45:00.000Z', mode: 'utc' },
          },
        ],
      },
    )
    expect(presetLabel).toBe('Sprint Window')
  })
})

describe('GKit v0.12.0 AppAdaptiveFilterToolbar datetime-range & scroll-area fixes', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ControlledResizeObserver
  })

  it('formats datetime-range chips cleanly, preserves mobile drawer Cancel/Apply draft, and avoids redundant clear-all', () => {
    const onCommit = vi.fn()
    const initialRange = serializeDateTimeRangeFilterValue({
      start: '2025-04-05T08:00:00.000Z',
      end: '2025-04-05T14:30:00.000Z',
      mode: 'utc',
    })
    expect(parseDateTimeRangeFilterValue(initialRange)).toEqual({
      start: '2025-04-05T08:00:00.000Z',
      end: '2025-04-05T14:30:00.000Z',
      mode: 'utc',
    })

    const presets: DateTimeRangePreset[] = [
      {
        key: 'q2',
        label: 'Q2 Window',
        range: { start: '2025-04-01T00:00:00.000Z', end: '2025-06-30T23:59:00.000Z', mode: 'utc' },
      },
    ]

    function ToolbarHarness() {
      const [values, setValues] = useState<Record<string, string>>({
        status: '',
        createdAt: initialRange,
      })
      const fields: AdaptiveFilterField[] = [
        {
          key: 'status',
          label: 'Status',
          control: 'select',
          priority: 10,
          value: values.status ?? '',
          options: [
            { value: '', label: 'All' },
            { value: 'open', label: 'Open' },
          ],
        },
        {
          key: 'createdAt',
          label: 'Created',
          control: 'datetime-range',
          priority: 5,
          defaultTimezoneMode: 'utc',
          dateTimePresets: presets,
          value: values.createdAt ?? '',
        },
      ]
      return (
        <AppAdaptiveFilterToolbar
          label="Audit filters"
          fields={fields}
          onCommit={(patch) => {
            onCommit(patch)
            setValues((prev) => ({ ...prev, ...(patch as Record<string, string>) }))
          }}
        />
      )
    }

    wrap(<ToolbarHarness />)

    // Wide desktop: both inline, only 1 active filter (createdAt) -> NO redundant floating "Clear filters" button
    act(() => ControlledResizeObserver.emitWidth(1200))
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()

    // Shrink to mobile (<640px) -> createdAt overflows to chip with human-readable label (no raw ISO!)
    act(() => ControlledResizeObserver.emitWidth(480))
    const chip = document.querySelector('[data-filter-chip="createdAt"]') as HTMLElement
    expect(chip).toBeInTheDocument()
    expect(chip.textContent).toContain('2025-04-05 08:00 – 14:30')
    expect(chip.textContent).not.toContain('T08:00:00.000Z')
    // Unified Clear filters label in AppAppliedFilters (messages.filters.clearAll)
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument()

    // Open mobile drawer -> renders inline variant (NO nested popover trigger inside drawer)
    const toolbar = screen.getByRole('search', { name: 'Audit filters' })
    fireEvent.click(toolbar.querySelector('[data-filter-mobile-trigger]')!)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByTestId('date-time-range-picker')).toHaveAttribute('data-variant', 'inline')

    // Click preset inside drawer -> updates draft only, Cancel discards without committing
    fireEvent.click(within(dialog).getByRole('button', { name: 'Q2 Window' }))
    expect(onCommit).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(onCommit).not.toHaveBeenCalled()

    // Reopen mobile drawer, click preset, and Apply -> commits exactly once!
    fireEvent.click(toolbar.querySelector('[data-filter-mobile-trigger]')!)
    const dialog2 = screen.getByRole('dialog')
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Q2 Window' }))
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Apply' }))
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(onCommit).toHaveBeenCalledWith({
      createdAt: '2025-04-01T00:00:00.000Z..2025-06-30T23:59:00.000Z|utc',
    })
  })

  it('places max-h-* on AppScrollArea viewportClassName in AppFilterOverflowEditor and unifies clear aria-label', () => {
    const fields: AdaptiveFilterField[] = [
      {
        key: 'tags',
        label: 'Tags',
        control: 'multi-select',
        value: ['a'],
        options: [
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta' },
        ],
      },
      { key: 'owner', label: 'Owner', control: 'text', value: '' },
      { key: 'createdAt', label: 'Created', control: 'datetime-range', defaultTimezoneMode: 'utc', value: '' },
      { key: 'dueDate', label: 'Due', control: 'date-range', value: '' },
    ]

    // Step 1 list scroll area uses viewportClassName="max-h-72"
    wrap(<AppFilterOverflowEditor label="More filters" fields={fields} open onFieldChange={vi.fn()} />)
    const step1Viewport = document.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement
    expect(step1Viewport.className).toContain('max-h-72')
    expect(step1Viewport.parentElement?.className).not.toContain('max-h-72')

    // Step 2 multi-select panel scroll area uses viewportClassName="max-h-52"
    fireEvent.click(screen.getByRole('menuitem', { name: /Tags/ }))
    const step2Viewport = document.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement
    expect(step2Viewport.className).toContain('max-h-52')
    expect(step2Viewport.parentElement?.className).not.toContain('max-h-52')

    // formatAdaptiveFilterValue formats date-range cleanly without raw `..`
    expect(
      formatAdaptiveFilterValue(
        { key: 'due', label: 'Due', control: 'date-range', value: '2026-04-01..2026-04-10' },
        '2026-04-01..2026-04-10',
      ),
    ).toBe('2026-04-01 – 2026-04-10')

    // AppListFilterToolbar search clear button uses messages.common.clear ("Clear")
    wrap(<AppListFilterToolbar searchValue="hello" onSearchChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument()

    // AppAppliedFilters uses messages.filters.clearAll ("Clear filters")
    wrap(
      <AppAppliedFilters
        filters={[{ key: 'k', label: 'Status', value: 'Open', onRemove: vi.fn() }]}
        onResetAll={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument()
  })
})
