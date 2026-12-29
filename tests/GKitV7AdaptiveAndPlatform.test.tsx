import { useRef, useState } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppAdaptiveFilterToolbar } from '../src/components/data/AppAdaptiveFilterToolbar.js'
import { AppFilterOverflowEditor } from '../src/components/data/AppFilterOverflowEditor.js'
import { AppHistoryList } from '../src/components/data/AppHistoryList.js'
import {
  computeAdaptiveFilterLayout,
  estimateFilterFieldWidth,
  filterFieldsByQuery,
  groupFilterFields,
  resolveEffectiveMaxInline,
  sortFieldsByPriority,
  type AdaptiveFilterField,
} from '../src/components/data/adaptiveFilterModel.js'
import { useAdaptiveFilterLayout } from '../src/components/data/useAdaptiveFilterLayout.js'
import { AppActionMenu } from '../src/components/ui/AppActionMenu.js'
import { AppContextMenu } from '../src/components/ui/AppContextMenu.js'
import { AppInfiniteScroll } from '../src/components/ui/AppInfiniteScroll.js'
import { AppOverflowText } from '../src/components/ui/AppOverflowText.js'
import { AppResizableTextarea } from '../src/components/ui/AppResizableTextarea.js'
import {
  MENU_ACTION_ORDER,
  MENU_GROUPS,
  findMenuAction,
  menuSections,
  type MenuAction,
} from '../src/components/ui/menuActions.js'
import { useTouchLongPressContextMenu } from '../src/components/ui/useTouchLongPressContextMenu.js'
import {
  copyText,
  downloadBlob,
  downloadObjectUrl,
  downloadText,
  withBrowserSessionLock,
} from '../src/platform/browser.js'
import {
  diagnosticId,
  diagnosticOrigin,
  isDiagnosticId,
  isResponseRequestId,
  newDiagnosticId,
  reportFailure,
  scrubStack,
} from '../src/platform/diagnostics.js'
import {
  AppShortcutSettings,
  detectShortcutConflicts,
  isReservedShortcutChord,
  type ShortcutSettingEntry,
} from '../src/platform/shortcuts/AppShortcutSettings.js'
import { WorkbenchUiProvider } from '../src/provider/WorkbenchUiProvider.js'

const OriginalResizeObserver = globalThis.ResizeObserver
const OriginalIntersectionObserver = globalThis.IntersectionObserver

class ControlledResizeObserver implements ResizeObserver {
  static instances: ControlledResizeObserver[] = []
  callback: ResizeObserverCallback
  targets = new Set<Element>()

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
    ControlledResizeObserver.instances.push(this)
  }

  observe(target: Element): void {
    this.targets.add(target)
  }

  unobserve(target: Element): void {
    this.targets.delete(target)
  }

  disconnect(): void {
    this.targets.clear()
  }

  static emitWidth(width: number): void {
    for (const inst of ControlledResizeObserver.instances) {
      for (const target of inst.targets) {
        inst.callback(
          [
            {
              target,
              contentRect: { width, height: 48 } as DOMRectReadOnly,
              borderBoxSize: [{ inlineSize: width, blockSize: 48 } as ResizeObserverSize],
              contentBoxSize: [{ inlineSize: width, blockSize: 48 } as ResizeObserverSize],
              devicePixelContentBoxSize: [],
            },
          ],
          inst,
        )
      }
    }
  }
}

class ControlledIntersectionObserver implements IntersectionObserver {
  static instances: ControlledIntersectionObserver[] = []
  readonly root: Element | Document | null = null
  readonly rootMargin: string
  readonly thresholds: readonly number[] = [0]
  callback: IntersectionObserverCallback
  targets = new Set<Element>()

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback
    this.rootMargin = options?.rootMargin ?? '0px'
    ControlledIntersectionObserver.instances.push(this)
  }

  observe(target: Element): void {
    this.targets.add(target)
  }

  unobserve(target: Element): void {
    this.targets.delete(target)
  }

  disconnect(): void {
    this.targets.clear()
  }

  takeRecords(): IntersectionObserverEntry[] {
    return []
  }

  static trigger(isIntersecting: boolean): void {
    for (const inst of ControlledIntersectionObserver.instances) {
      for (const target of inst.targets) {
        inst.callback([{ target, isIntersecting } as IntersectionObserverEntry], inst)
      }
    }
  }
}

function makeSelectField(key: string, label: string, extra: Partial<AdaptiveFilterField> = {}): AdaptiveFilterField {
  return {
    key,
    label,
    control: 'select',
    value: '',
    options: [
      { value: 'a', label: 'Alpha' },
      { value: 'b', label: 'Beta' },
    ],
    ...extra,
  }
}

function wrap(ui: React.ReactNode) {
  return render(<WorkbenchUiProvider locale="en">{ui}</WorkbenchUiProvider>)
}

afterEach(() => {
  ControlledResizeObserver.instances = []
  ControlledIntersectionObserver.instances = []
  globalThis.ResizeObserver = OriginalResizeObserver
  globalThis.IntersectionObserver = OriginalIntersectionObserver
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('adaptiveFilterModel', () => {
  it('solves all 4 adaptive tiers and priority ordering deterministically', () => {
    expect(computeAdaptiveFilterLayout({ fields: [], containerWidth: 1200 }).tier).toBe('none')

    const twoFields = [
      makeSelectField('low', 'Low', { priority: 1 }),
      makeSelectField('high', 'High', { priority: 10 }),
    ]
    const inline = computeAdaptiveFilterLayout({ fields: twoFields, containerWidth: 1000 })
    expect(inline.tier).toBe('inline')
    expect(inline.inlineFields.map((f) => f.key)).toEqual(['high', 'low'])
    expect(resolveEffectiveMaxInline(1024)).toBe(3)
    expect(resolveEffectiveMaxInline(1280)).toBe(4)

    const fiveFields = Array.from({ length: 5 }, (_, i) => makeSelectField(`f${i}`, `Field ${i}`, { priority: 10 - i }))
    const compact = computeAdaptiveFilterLayout({ fields: fiveFields, containerWidth: 1024 })
    expect(compact.tier).toBe('compact-popover')
    expect(compact.inlineFields).toHaveLength(3)
    expect(compact.overflowFields).toHaveLength(2)

    const eightFields = Array.from({ length: 8 }, (_, i) => makeSelectField(`f${i}`, `Field ${i}`))
    const editor = computeAdaptiveFilterLayout({ fields: eightFields, containerWidth: 1024 })
    expect(editor.tier).toBe('overflow-editor')
    expect(editor.overflowFields.length).toBeGreaterThanOrEqual(4)

    const mobile = computeAdaptiveFilterLayout({ fields: fiveFields, containerWidth: 500 })
    expect(mobile.tier).toBe('mobile-drawer')
    expect(mobile.inlineFields.map((f) => f.key)).toEqual(['f0'])
    expect(mobile.overflowFields).toHaveLength(4)

    expect(computeAdaptiveFilterLayout({ fields: twoFields, containerWidth: 1200, maxInline: 0 }).tier).toBe(
      'mobile-drawer',
    )
  })

  it('estimates widths, sorts priorities stably, groups, and queries fields', () => {
    const f = makeSelectField('x', 'Status', { control: 'text', estimatedWidth: 220, group: 'Meta' })
    expect(estimateFilterFieldWidth(f, { x: 260 })).toBe(260)
    expect(estimateFilterFieldWidth(f)).toBe(220)
    expect(estimateFilterFieldWidth({ key: 'y', control: 'multi-select' })).toBe(200)

    const sorted = sortFieldsByPriority([
      { key: 'a', priority: 2 },
      { key: 'b', priority: 5 },
      { key: 'c', priority: 2 },
    ])
    expect(sorted.map((item) => item.key)).toEqual(['b', 'a', 'c'])

    const grouped = groupFilterFields([
      { key: '1', label: 'Status', group: 'Core' },
      { key: '2', label: 'Owner' },
      { key: '3', label: 'Priority', group: 'Core' },
    ])
    expect(grouped).toHaveLength(2)
    expect(grouped[0].group).toBe('Core')
    expect(grouped[0].fields).toHaveLength(2)

    expect(
      filterFieldsByQuery(
        grouped.flatMap((g) => g.fields),
        'core',
      ),
    ).toHaveLength(2)
    expect(
      filterFieldsByQuery(
        grouped.flatMap((g) => g.fields),
        'owner',
      ).map((i) => i.key),
    ).toEqual(['2'])
  })
})

describe('useAdaptiveFilterLayout', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ControlledResizeObserver
  })

  it('defers resize recalculations while frozen and flushes pending measurement on unfreeze', () => {
    const fields = Array.from({ length: 5 }, (_, i) => makeSelectField(`f${i}`, `Field ${i}`))

    function Harness() {
      const ref = useRef<HTMLDivElement | null>(null)
      const [frozen, setFrozen] = useState(false)
      const { containerWidth, layout } = useAdaptiveFilterLayout(ref, fields, { frozen })
      return (
        <div ref={ref} data-testid="box" data-width={containerWidth} data-tier={layout.tier}>
          <button type="button" onClick={() => setFrozen((v) => !v)}>
            Toggle freeze
          </button>
        </div>
      )
    }

    wrap(<Harness />)
    act(() => ControlledResizeObserver.emitWidth(1024))
    expect(screen.getByTestId('box')).toHaveAttribute('data-tier', 'compact-popover')

    fireEvent.click(screen.getByText('Toggle freeze'))
    act(() => ControlledResizeObserver.emitWidth(480))
    // Frozen: retains previous tier & width
    expect(screen.getByTestId('box')).toHaveAttribute('data-width', '1024')
    expect(screen.getByTestId('box')).toHaveAttribute('data-tier', 'compact-popover')

    fireEvent.click(screen.getByText('Toggle freeze'))
    // Unfrozen: flushes buffered 480px width -> mobile-drawer
    expect(screen.getByTestId('box')).toHaveAttribute('data-width', '480')
    expect(screen.getByTestId('box')).toHaveAttribute('data-tier', 'mobile-drawer')
  })
})

describe('AppFilterOverflowEditor & AppAdaptiveFilterToolbar', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ControlledResizeObserver
  })

  it('navigates 2-step overflow editor with keyboard, IME guard, option search (>10 options), and initialFieldKey', () => {
    const onFieldChange = vi.fn()
    const onComposingChange = vi.fn()
    const manyOptions = Array.from({ length: 12 }, (_, i) => ({ value: `opt-${i}`, label: `Option ${i}` }))
    const fields: AdaptiveFilterField[] = [
      makeSelectField('region', 'Region', { group: 'Location', options: manyOptions, value: 'opt-0' }),
      makeSelectField('owner', 'Owner', { group: 'People', control: 'text', value: '' }),
      makeSelectField('tags', 'Tags', { group: 'Meta', control: 'multi-select', value: ['a'] }),
      makeSelectField('stage', 'Stage', { group: 'Meta', value: '' }),
    ]

    wrap(
      <AppFilterOverflowEditor
        label="Overflow filters"
        fields={fields}
        open
        onFieldChange={onFieldChange}
        onComposingChange={onComposingChange}
      />,
    )

    const searchInput = screen.getByPlaceholderText('Search filters...')
    // IME composition should block ArrowDown / Enter navigation
    fireEvent.compositionStart(searchInput)
    expect(onComposingChange).toHaveBeenCalledWith(true)
    fireEvent.keyDown(searchInput, { key: 'Enter' })
    expect(screen.getByRole('menu', { name: 'Overflow filters' })).toBeInTheDocument()

    fireEvent.compositionEnd(searchInput)
    expect(onComposingChange).toHaveBeenCalledWith(false)

    // Keyboard ArrowDown -> Enter opens step 2 for Owner (index 1)
    fireEvent.keyDown(searchInput, { key: 'ArrowDown' })
    fireEvent.keyDown(searchInput, { key: 'Enter' })
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    expect(screen.getByLabelText('Owner')).toBeInTheDocument()

    // Go back to step 1 and jump into Region (>10 options triggers option search)
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Region/ }))
    expect(screen.getByPlaceholderText('Search options...')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reset filter' }))
    expect(onFieldChange).toHaveBeenCalledWith('region', '')
  })

  it('supports direct initialFieldKey jump and editable applied filter chips in AppAdaptiveFilterToolbar', () => {
    const onFieldChange = vi.fn()
    const onCommit = vi.fn()
    const onSelectAction = vi.fn()

    const fields: AdaptiveFilterField[] = [
      makeSelectField('status', 'Status', { priority: 10, value: 'a' }),
      makeSelectField('type', 'Type', { priority: 9, value: '' }),
      makeSelectField('env', 'Env', { priority: 8, value: '' }),
      makeSelectField('team', 'Team', { priority: 5, group: 'Org', control: 'text', value: 'core' }),
      makeSelectField('owner', 'Owner', { priority: 4, group: 'Org', control: 'text', value: '' }),
      makeSelectField('tags', 'Tags', { priority: 3, control: 'multi-select', value: ['a'] }),
      makeSelectField('custom', 'Custom', {
        priority: 2,
        control: 'custom',
        value: 'hi',
        renderField: ({ value, onChange }) => (
          <input aria-label="Custom input" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
        ),
      }),
    ]

    wrap(
      <AppAdaptiveFilterToolbar
        label="Workbench filters"
        fields={fields}
        onFieldChange={onFieldChange}
        onCommit={onCommit}
        actionGroups={[
          { key: 'view', actions: [{ key: 'grid', label: 'Grid view' }] },
          { key: 'export', actions: [{ key: 'csv', label: 'Export CSV' }] },
          { key: 'extra', actions: [{ key: 'sync', label: 'Sync now' }] },
        ]}
        onSelectAction={onSelectAction}
      />,
    )

    // Emit 1024px -> 3 inline, 4 overflow -> overflow-editor tier
    act(() => ControlledResizeObserver.emitWidth(1024))
    const toolbar = screen.getByRole('search', { name: 'Workbench filters' })
    expect(toolbar).toHaveAttribute('data-filter-tier', 'overflow-editor')

    // Click editable applied filter chip for overflowed 'team' -> jumps directly to Step 2 for Team!
    fireEvent.click(screen.getByRole('button', { name: /Edit Team/i }))
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    expect(screen.getByLabelText('Team')).toHaveValue('core')

    // Close popover by clicking Back then Escape, then shrink to mobile (<640px)
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.keyDown(screen.getByPlaceholderText('Search filters...'), { key: 'Escape' })

    act(() => ControlledResizeObserver.emitWidth(480))
    expect(toolbar).toHaveAttribute('data-filter-tier', 'mobile-drawer')
    expect(toolbar).toHaveAttribute('data-density', 'compact')
    // Compact density collapses all action groups into More actions menu trigger
    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument()

    // Open mobile drawer and commit a draft edit
    fireEvent.click(toolbar.querySelector('[data-filter-mobile-trigger]')!)
    const teamInput = screen.getByLabelText('Team')
    fireEvent.change(teamInput, { target: { value: 'platform' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onCommit).toHaveBeenCalledWith({ team: 'platform' })
  })
})

describe('AppHistoryList', () => {
  it('renders loading, error with retry, empty, and populated items with pagination', () => {
    const onRetry = vi.fn()
    const { rerender } = wrap(
      <AppHistoryList
        label="Audit history"
        items={[]}
        itemKey={(item: { id: string }) => item.id}
        loading
        loadingText="Loading history..."
        renderSummary={() => null}
      />,
    )
    expect(screen.getByRole('region', { name: 'Audit history' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByText('Loading history...')).toBeInTheDocument()

    rerender(
      <WorkbenchUiProvider locale="en">
        <AppHistoryList
          label="Audit history"
          items={[]}
          itemKey={(item: { id: string }) => item.id}
          loading={false}
          error={new Error('Network down')}
          onRetry={onRetry}
          renderSummary={() => null}
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByText('Network down')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)

    rerender(
      <WorkbenchUiProvider locale="en">
        <AppHistoryList
          label="Audit history"
          items={[]}
          itemKey={(item: { id: string }) => item.id}
          loading={false}
          emptyText="No history entries"
          renderSummary={() => null}
          pagination={<div data-testid="pager">Pager</div>}
          paginateEmpty
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByText('No history entries')).toBeInTheDocument()
    expect(screen.getByTestId('pager')).toBeInTheDocument()

    rerender(
      <WorkbenchUiProvider locale="en">
        <AppHistoryList
          label="Audit history"
          items={[{ id: '1', title: 'Deployed v0.7' }]}
          itemKey={(item) => item.id}
          loading={false}
          renderSummary={(item) => <strong>{item.title}</strong>}
          renderDetails={() => <span>Details row</span>}
          renderActions={() => <button type="button">Inspect</button>}
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByText('Deployed v0.7')).toBeInTheDocument()
    expect(screen.getByText('Details row')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Inspect' })).toBeInTheDocument()
  })
})

describe('menuActions, useTouchLongPressContextMenu, AppActionMenu, and AppContextMenu', () => {
  it('groups, sorts, filters, and finds menu actions deterministically', () => {
    const actions: MenuAction[] = [
      { key: 'delete', group: MENU_GROUPS.danger, order: MENU_ACTION_ORDER.remove, label: 'Delete', destructive: true },
      { key: 'hidden', group: MENU_GROUPS.primary, order: 1, label: 'Hidden', visible: false },
      { key: 'open', group: MENU_GROUPS.primary, order: MENU_ACTION_ORDER.open, label: 'Open' },
      {
        key: 'emptyParent',
        group: MENU_GROUPS.edit,
        order: 1,
        label: 'Empty',
        children: [{ key: 'c1', group: MENU_GROUPS.edit, order: 1, label: 'Invisible', visible: false }],
      },
      {
        key: 'move',
        group: MENU_GROUPS.organize,
        order: MENU_ACTION_ORDER.moveTo,
        label: 'Move',
        children: [{ key: 'moveTop', group: MENU_GROUPS.organize, order: 1, label: 'Move to top' }],
      },
    ]

    const sections = menuSections(actions)
    expect(sections.map((s) => s.group.key)).toEqual(['primary', 'organize', 'danger'])
    expect(findMenuAction(actions, 'moveTop')?.label).toBe('Move to top')
    expect(findMenuAction(actions, 'hidden')).toBeUndefined()
  })

  it('handles right-click, Shift+F10, native-control preservation, touch long-press, drift cancel, and context menu focus restoration', () => {
    vi.useFakeTimers()
    const onSelect = vi.fn()
    const actions: MenuAction[] = [
      { key: 'open', group: MENU_GROUPS.primary, order: 10, label: 'Open item', hint: 'Enter' },
      {
        key: 'more',
        group: MENU_GROUPS.organize,
        order: 20,
        label: 'Move to',
        children: [{ key: 'archive', group: MENU_GROUPS.organize, order: 10, label: 'Archive' }],
      },
      { key: 'delete', group: MENU_GROUPS.danger, order: 90, label: 'Delete', destructive: true },
    ]

    function ContextDemo() {
      const ctx = useTouchLongPressContextMenu<string>()
      return (
        <div>
          <div data-testid="card" {...ctx.getTriggerProps('doc-1')}>
            <button type="button" data-testid="card-btn">
              Document 1
            </button>
            <input aria-label="Inline note" />
          </div>
          <AppContextMenu
            menu={ctx.menu}
            actions={actions}
            label="Document actions"
            onClose={ctx.close}
            onSelect={onSelect}
          />
        </div>
      )
    }

    wrap(<ContextDemo />)
    const card = screen.getByTestId('card')
    const cardBtn = screen.getByTestId('card-btn')
    const input = screen.getByLabelText('Inline note')

    // Native input preserves native browser context menu
    fireEvent.contextMenu(input, { clientX: 50, clientY: 60 })
    expect(screen.queryByRole('menu', { name: 'Document actions' })).not.toBeInTheDocument()

    // Right-click on card opens floating menu
    fireEvent.contextMenu(cardBtn, { clientX: 100, clientY: 120 })
    const menu = screen.getByRole('menu', { name: 'Document actions' })
    expect(menu).toBeInTheDocument()

    // Escape closes and restores focus to returnFocus button
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: 'Document actions' })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(cardBtn)

    // Keyboard Shift+F10 opens menu and selecting item invokes callback
    fireEvent.keyDown(cardBtn, { key: 'F10', shiftKey: true })
    expect(screen.getByRole('menu', { name: 'Document actions' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: /Open item/ }))
    expect(onSelect).toHaveBeenCalledWith('open', expect.objectContaining({ key: 'open' }))

    // Touch long-press cancelled if pointer drifts > 10px
    fireEvent.pointerDown(card, { pointerType: 'touch', isPrimary: true, button: 0, clientX: 20, clientY: 20 })
    fireEvent.pointerMove(card, { pointerType: 'touch', clientX: 40, clientY: 20 })
    act(() => vi.advanceTimersByTime(600))
    expect(screen.queryByRole('menu', { name: 'Document actions' })).not.toBeInTheDocument()

    // Touch long-press opens after 500ms and closes on window blur
    fireEvent.pointerDown(card, { pointerType: 'touch', isPrimary: true, button: 0, clientX: 20, clientY: 20 })
    act(() => vi.advanceTimersByTime(500))
    expect(screen.getByRole('menu', { name: 'Document actions' })).toBeInTheDocument()

    // Trailing click within 700ms is suppressed
    const clickEvt = new MouseEvent('click', { bubbles: true, cancelable: true })
    card.dispatchEvent(clickEvt)
    expect(clickEvt.defaultPrevented).toBe(true)

    fireEvent(window, new Event('blur'))
    expect(screen.queryByRole('menu', { name: 'Document actions' })).not.toBeInTheDocument()
  })

  it('renders AppActionMenu grouped sections, hints, busy/disabled items, and triggers onSelect', () => {
    const onSelect = vi.fn()
    const actions: MenuAction[] = [
      { key: 'edit', group: MENU_GROUPS.edit, order: 10, label: 'Edit', hint: 'E' },
      { key: 'saving', group: MENU_GROUPS.edit, order: 20, label: 'Saving', busy: true },
      { key: 'remove', group: MENU_GROUPS.danger, order: 90, label: 'Remove', destructive: true },
    ]

    wrap(
      <AppActionMenu actions={actions} label="Row actions" open onSelect={onSelect}>
        <button type="button">Actions</button>
      </AppActionMenu>,
    )

    const menu = screen.getByRole('menu', { name: 'Row actions' })
    expect(within(menu).getByText('E')).toBeInTheDocument()
    const busyItem = menu.querySelector('[data-action-key="saving"]')!
    expect(busyItem).toHaveAttribute('aria-busy', 'true')
    expect(busyItem).toHaveAttribute('aria-disabled', 'true')

    fireEvent.click(within(menu).getByText('Edit'))
    expect(onSelect).toHaveBeenCalledWith('edit', expect.objectContaining({ key: 'edit' }))
  })
})

describe('AppOverflowText, AppResizableTextarea, and AppInfiniteScroll', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = ControlledResizeObserver
    globalThis.IntersectionObserver = ControlledIntersectionObserver
  })

  it('marks overflowing text and activates marquee CSS variables only when truncated', () => {
    const { container, rerender } = wrap(<AppOverflowText marquee>Short</AppOverflowText>)
    const span = container.querySelector('[data-overflowing]') as HTMLElement
    Object.defineProperty(span, 'clientWidth', { configurable: true, value: 120 })
    Object.defineProperty(span, 'scrollWidth', { configurable: true, value: 120 })
    act(() => ControlledResizeObserver.emitWidth(120))
    expect(span).toHaveAttribute('data-overflowing', 'false')
    expect(span.querySelector('.app-overflow-marquee-active')).toBeNull()

    Object.defineProperty(span, 'scrollWidth', { configurable: true, value: 260 })
    act(() => ControlledResizeObserver.emitWidth(120))
    expect(span).toHaveAttribute('data-overflowing', 'true')
    const marqueeEl = span.querySelector('.app-overflow-marquee-active') as HTMLElement
    expect(marqueeEl).not.toBeNull()
    expect(marqueeEl.style.getPropertyValue('--app-marquee-distance')).toBe('-140px')

    rerender(
      <WorkbenchUiProvider locale="en">
        <AppOverflowText>Non marquee</AppOverflowText>
      </WorkbenchUiProvider>,
    )
    expect(container.querySelector('.app-overflow-marquee-active')).toBeNull()
  })

  it('resizes AppResizableTextarea via keyboard and zoom-compensated pointer drag with Escape cancel', () => {
    const onHeightChange = vi.fn()
    wrap(
      <AppResizableTextarea
        label="Notes"
        minHeight={80}
        maxHeight={300}
        defaultHeight={120}
        onHeightChange={onHeightChange}
      />,
    )

    const separator = screen.getByRole('separator', { name: /Notes/ })
    expect(separator).toHaveAttribute('aria-orientation', 'horizontal')
    expect(separator).toHaveAttribute('aria-valuemin', '80')
    expect(separator).toHaveAttribute('aria-valuemax', '300')
    expect(separator).toHaveAttribute('aria-valuenow', '120')

    // Keyboard Home / End / ArrowDown / Shift+ArrowDown / Enter reset
    fireEvent.keyDown(separator, { key: 'Home' })
    expect(separator).toHaveAttribute('aria-valuenow', '80')
    fireEvent.keyDown(separator, { key: 'End' })
    expect(separator).toHaveAttribute('aria-valuenow', '300')
    fireEvent.keyDown(separator, { key: 'Enter' })
    expect(separator).toHaveAttribute('aria-valuenow', '120')

    // Zoom-compensated pointer drag (2x CSS scale -> 100px pointer move = +50px logical height)
    const root = separator.parentElement as HTMLElement
    Object.defineProperty(root, 'offsetWidth', { configurable: true, value: 200 })
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({
      width: 400,
      height: 240,
      top: 0,
      left: 0,
      right: 400,
      bottom: 240,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    fireEvent.pointerDown(separator, { pointerId: 1, button: 0, isPrimary: true, clientY: 100 })
    fireEvent.pointerMove(separator, { pointerId: 1, clientY: 200 })
    expect(separator).toHaveAttribute('aria-valuenow', '170')

    // Escape during active drag cancels and restores original height (120)
    fireEvent.keyDown(separator, { key: 'Escape' })
    expect(separator).toHaveAttribute('aria-valuenow', '120')
  })

  it('triggers AppInfiniteScroll onLoad on intersection and shows fallback on error', () => {
    const onLoad = vi.fn()
    const { rerender } = wrap(<AppInfiniteScroll hasMore loading={false} error={false} onLoad={onLoad} />)

    act(() => ControlledIntersectionObserver.trigger(true))
    expect(onLoad).toHaveBeenCalledTimes(1)

    rerender(
      <WorkbenchUiProvider locale="en">
        <AppInfiniteScroll
          hasMore
          loading={false}
          error
          onLoad={onLoad}
          fallback={
            <button type="button" onClick={onLoad}>
              Retry load
            </button>
          }
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('button', { name: 'Retry load' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry load' }))
    expect(onLoad).toHaveBeenCalledTimes(2)
  })
})

describe('AppShortcutSettings', () => {
  it('blocks reserved chords, records valid chords, detects overlapping-scope conflicts, and supports unbind/restore/reset', () => {
    expect(
      isReservedShortcutChord({ key: 'Tab', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }),
    ).toBe(true)
    expect(isReservedShortcutChord({ key: 'c', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false })).toBe(
      true,
    )
    expect(isReservedShortcutChord({ key: 'k', ctrlKey: true, metaKey: false, altKey: true, shiftKey: false })).toBe(
      false,
    )

    const entries: ShortcutSettingEntry[] = [
      { id: 'nav.search', label: 'Quick search', group: 'Navigation', scopeKind: 'global', defaultKeys: ['Mod+K'] },
      { id: 'edit.save', label: 'Save item', group: 'Editing', scopeKind: 'page', defaultKeys: ['Mod+S'] },
      { id: 'local.only', label: 'Local action', group: 'Editing', scopeKind: 'local', defaultKeys: ['Mod+S'] },
    ]
    // page vs local do not overlap -> no conflict
    expect(detectShortcutConflicts(entries, {}, 'linux').size).toBe(0)
    // global colliding on Mod+S overlaps both page and local scopes
    expect(detectShortcutConflicts(entries, { 'nav.search': ['Mod+S'] }, 'linux')).toEqual(
      new Set(['nav.search', 'edit.save', 'local.only']),
    )

    function SettingsHarness() {
      const [overrides, setOverrides] = useState<Record<string, readonly string[]>>({})
      const [enabled, setEnabled] = useState(true)
      return (
        <AppShortcutSettings
          entries={entries}
          overrides={overrides}
          onOverridesChange={setOverrides}
          enabled={enabled}
          onEnabledChange={setEnabled}
          platform="linux"
        />
      )
    }

    wrap(<SettingsHarness />)

    const searchRow = screen.getByRole('group', { name: 'Quick search' })
    const recordBtn = within(searchRow).getByRole('button', { name: 'Record' })
    fireEvent.click(recordBtn)

    // Reserved chord Mod+C rejected
    fireEvent.keyDown(recordBtn, { key: 'c', ctrlKey: true })
    expect(screen.getByRole('alert')).toHaveTextContent(/Reserved/)

    // Repeat event ignored
    fireEvent.keyDown(recordBtn, { key: 'j', ctrlKey: true, altKey: true, repeat: true })
    expect(within(searchRow).queryByText('Ctrl+Alt+J')).not.toBeInTheDocument()

    // Valid chord Mod+Alt+J recorded
    fireEvent.keyDown(recordBtn, { key: 'j', ctrlKey: true, altKey: true })
    expect(within(searchRow).getByText('Ctrl+Alt+J')).toBeInTheDocument()

    // Unbind clears keys, Restore brings back default
    fireEvent.click(within(searchRow).getByRole('button', { name: 'Unbind' }))
    expect(within(searchRow).getByText('Unassigned')).toBeInTheDocument()
    fireEvent.click(within(searchRow).getByRole('button', { name: 'Restore' }))
    expect(within(searchRow).getByText('Ctrl+K')).toBeInTheDocument()
  })
})

describe('platform/browser', () => {
  it('serializes work with Web Locks when available and falls back to per-name queue otherwise', async () => {
    const requestSpy = vi.fn()
    const webLockResult = await withBrowserSessionLock('auth', async () => 'locked', {
      isSecureContext: true,
      navigator: {
        locks: {
          request: async <T,>(name: string, opts: Readonly<{ mode: 'exclusive' }>, cb: () => Promise<T>) => {
            requestSpy(name, opts)
            return cb()
          },
        },
      },
    })
    expect(webLockResult).toBe('locked')
    expect(requestSpy).toHaveBeenCalledWith('auth', { mode: 'exclusive' })

    const order: string[] = []
    let releaseFirst!: () => void
    const first = withBrowserSessionLock(
      'queue-a',
      async () => {
        order.push('start-1')
        await new Promise<void>((resolve) => {
          releaseFirst = resolve
        })
        order.push('end-1')
        return 1
      },
      { isSecureContext: false },
    )
    const second = withBrowserSessionLock(
      'queue-a',
      async () => {
        order.push('start-2')
        return 2
      },
      { isSecureContext: false },
    )
    releaseFirst()
    expect(await Promise.all([first, second])).toEqual([1, 2])
    expect(order).toEqual(['start-1', 'end-1', 'start-2'])
  })

  it('copies text and downloads blobs/text with filename sanitization and delayed URL revocation', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    expect(await copyText('hello')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('hello')

    const createObjectURL = vi.fn(() => 'blob:mock-url')
    const revokeObjectURL = vi.fn()
    vi.spyOn(URL, 'createObjectURL').mockImplementation(createObjectURL)
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeObjectURL)

    const clickedDownloads: string[] = []
    const origClick = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      clickedDownloads.push(this.download)
    }

    expect(downloadObjectUrl('bad.txt', 'https://evil.example/file')).toBe(false)
    expect(downloadText('dir/sub\\file\nname.txt', 'content')).toBe(true)
    expect(downloadBlob('report.bin', new Blob(['x']))).toBe(true)
    expect(clickedDownloads).toEqual(['dir_sub_file_name.txt', 'report.bin'])

    expect(revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(revokeObjectURL).toHaveBeenCalledTimes(2)

    HTMLAnchorElement.prototype.click = origClick
  })
})

describe('platform/diagnostics', () => {
  it('generates RFC 9562 UUIDv7, validates response request IDs, scrubs stacks, and deduplicates privacy-safe failure reports', () => {
    const id = newDiagnosticId()
    expect(id).toBeDefined()
    expect(isDiagnosticId(id!)).toBe(true)
    expect(isResponseRequestId(id!)).toBe(true)
    expect(isResponseRequestId('01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe(true)
    expect(isResponseRequestId('not-a-valid-id')).toBe(false)

    const err = new TypeError('Secret token=abc123 in https://private.host/api/secret')
    err.stack = [
      'TypeError: Secret token=abc123',
      '    at save (https://private.host/assets/chunk-abc.js:42:13)',
      '    at handleClick (C:\\Users\\alice\\app\\Button.tsx:19:5)',
    ].join('\n')

    expect(scrubStack(err)).toEqual(['chunk-abc.js:42:13', 'Button.tsx:19:5'])
    expect(diagnosticOrigin(err)).toBe('frontend')
    expect(diagnosticId(err)).toBe(diagnosticId(err))

    const backendErr = Object.assign(new Error('Internal secret'), {
      requestId: id!,
      status: 503,
      code: 'UPSTREAM_TIMEOUT',
    })
    expect(diagnosticOrigin(backendErr)).toBe('backend')
    expect(diagnosticId(backendErr)).toBe(id)

    const sink = vi.fn()
    const firstPayload = reportFailure(err, { source: 'submit', sink })
    const secondPayload = reportFailure(err, { source: 'submit', sink })
    expect(sink).toHaveBeenCalledTimes(1)
    expect(secondPayload).toBeNull()
    expect(firstPayload).toMatchObject({
      diagnostic_origin: 'frontend',
      source: 'submit',
      error_type: 'TypeError',
      stack: ['chunk-abc.js:42:13', 'Button.tsx:19:5'],
    })
    expect(JSON.stringify(firstPayload)).not.toContain('Secret')
    expect(JSON.stringify(firstPayload)).not.toContain('private.host')
  })
})
