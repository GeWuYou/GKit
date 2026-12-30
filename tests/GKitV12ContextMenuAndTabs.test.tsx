import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInitialWorkbenchTabsState, createWorkbenchTabsReducer } from '../src/components/shell/workbenchTabs.js'
import { AppContextMenu } from '../src/components/ui/AppContextMenu.js'
import { MENU_GROUPS, type MenuAction } from '../src/components/ui/menuActions.js'
import { useTouchLongPressContextMenu } from '../src/components/ui/useTouchLongPressContextMenu.js'
import { WorkbenchTabStrip, type WorkbenchTabItem } from '../src/components/ui/WorkbenchTabStrip.js'
import { DEFAULT_EN_MESSAGES } from '../src/provider/defaultMessagesEn.js'
import { DEFAULT_ZH_CN_MESSAGES } from '../src/provider/defaultMessagesZhCn.js'
import { WorkbenchUiProvider, useWorkbenchUi } from '../src/provider/WorkbenchUiProvider.js'

function wrap(ui: React.ReactElement, locale: 'en' | 'zh-CN' = 'en') {
  return render(<WorkbenchUiProvider locale={locale}>{ui}</WorkbenchUiProvider>)
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Provider v0.12.0 messages & deep merge', () => {
  it('provides EN and ZH-CN catalogs for new dataTable, workspaceTabs, dateTimeRange, and personalization keys', () => {
    expect(DEFAULT_EN_MESSAGES.dataTable.sortResetToDefault).toBe('Reset to default sort')
    expect(DEFAULT_EN_MESSAGES.dataTable.sortClear).toBe('Clear sort')
    expect(DEFAULT_ZH_CN_MESSAGES.dataTable.sortResetToDefault).toBe('恢复默认排序')
    expect(DEFAULT_ZH_CN_MESSAGES.dataTable.sortClear).toBe('清除排序')

    expect(DEFAULT_EN_MESSAGES.workspaceTabs.refreshTab).toBe('Refresh view')
    expect(DEFAULT_EN_MESSAGES.workspaceTabs.copyTabUrl).toBe('Copy page link')
    expect(DEFAULT_EN_MESSAGES.workspaceTabs.openInNewTab).toBe('Open in new browser tab')
    expect(DEFAULT_EN_MESSAGES.workspaceTabs.tabContextMenu).toBe('Tab actions')
    expect(DEFAULT_ZH_CN_MESSAGES.workspaceTabs.refreshTab).toBe('刷新视图')
    expect(DEFAULT_ZH_CN_MESSAGES.workspaceTabs.copyTabUrl).toBe('复制页面链接')
    expect(DEFAULT_ZH_CN_MESSAGES.workspaceTabs.openInNewTab).toBe('在新标签页中打开')
    expect(DEFAULT_ZH_CN_MESSAGES.workspaceTabs.tabContextMenu).toBe('标签页操作')

    expect(DEFAULT_EN_MESSAGES.dateTimeRange.presetsLabel).toBe('Quick ranges')
    expect(DEFAULT_EN_MESSAGES.dateTimeRange.customRange).toBe('Custom range')
    expect(DEFAULT_EN_MESSAGES.dateTimeRange.selectRange).toBe('Select date & time range')
    expect(DEFAULT_ZH_CN_MESSAGES.dateTimeRange.presetsLabel).toBe('快捷时间')
    expect(DEFAULT_ZH_CN_MESSAGES.dateTimeRange.customRange).toBe('自定义范围')
    expect(DEFAULT_ZH_CN_MESSAGES.dateTimeRange.selectRange).toBe('选择时间范围')

    expect(DEFAULT_EN_MESSAGES.personalization.title).toBe('Personalization')
    expect(DEFAULT_EN_MESSAGES.personalization.storageFailed).toBe('Could not save preferences to browser storage.')
    expect(DEFAULT_ZH_CN_MESSAGES.personalization.title).toBe('个性化设置')
    expect(DEFAULT_ZH_CN_MESSAGES.personalization.storageFailed).toBe('无法将偏好保存到浏览器本地存储。')
  })

  it('deep-merges partial personalization overrides inside WorkbenchUiProvider', () => {
    function Probe() {
      const { messages } = useWorkbenchUi()
      return (
        <div>
          <span data-testid="p-title">{messages.personalization.title}</span>
          <span data-testid="p-undo">{messages.personalization.undo}</span>
        </div>
      )
    }

    render(
      <WorkbenchUiProvider locale="en" messages={{ personalization: { title: 'Custom Look' } }}>
        <Probe />
      </WorkbenchUiProvider>,
    )

    expect(screen.getByTestId('p-title')).toHaveTextContent('Custom Look')
    expect(screen.getByTestId('p-undo')).toHaveTextContent('Undo')
  })
})

describe('workbenchTabs togglePin protection', () => {
  it('refuses to unpin homeTab or locked tabs and prevents flipping closable to true', () => {
    const homeTab = { id: 'home', path: '/', label: 'Home', pinned: true, closable: false }
    const reducer = createWorkbenchTabsReducer({ homeTab })
    let state = createInitialWorkbenchTabsState({
      homeTab,
      initialTabs: [
        homeTab,
        { id: 'audit', path: '/audit', label: 'Audit', pinned: true, locked: true, closable: false },
        { id: 'queues', path: '/queues', label: 'Queues' },
      ],
    })

    // Attempt to unpin homeTab -> unchanged
    const afterHomeToggle = reducer(state, { type: 'togglePin', id: 'home' })
    expect(afterHomeToggle).toBe(state)
    expect(afterHomeToggle.tabs.find((t) => t.id === 'home')).toMatchObject({
      pinned: true,
      closable: false,
    })

    // Attempt to unpin locked tab -> unchanged
    const afterLockedToggle = reducer(state, { type: 'togglePin', id: 'audit' })
    expect(afterLockedToggle).toBe(state)
    expect(afterLockedToggle.tabs.find((t) => t.id === 'audit')).toMatchObject({
      pinned: true,
      locked: true,
      closable: false,
    })

    // Locked tab cannot be closed even if pinned were false
    state = reducer(state, {
      type: 'open',
      tab: { id: 'locked-only', path: '/locked', label: 'Locked', locked: true },
    })
    expect(reducer(state, { type: 'close', id: 'locked-only' })).toBe(state)
    expect(reducer(state, { type: 'togglePin', id: 'locked-only' })).toBe(state)

    // Normal tab still toggles pin/unpin cleanly
    const pinnedQueues = reducer(state, { type: 'togglePin', id: 'queues' })
    expect(pinnedQueues.tabs.find((t) => t.id === 'queues')).toMatchObject({
      pinned: true,
      closable: false,
    })
    const unpinnedQueues = reducer(pinnedQueues, { type: 'togglePin', id: 'queues' })
    expect(unpinnedQueues.tabs.find((t) => t.id === 'queues')).toMatchObject({
      pinned: false,
      closable: true,
    })
  })
})

describe('AppContextMenu & useTouchLongPressContextMenu hardening', () => {
  it('prevents native context menu on rootRef and clamps submenu vertically near viewport bottom', () => {
    const actions: MenuAction[] = [
      { key: 'open', group: MENU_GROUPS.primary, order: 10, label: 'Open' },
      {
        key: 'move',
        group: MENU_GROUPS.organize,
        order: 20,
        label: 'Move to',
        children: [
          { key: 'top', group: MENU_GROUPS.organize, order: 10, label: 'Top' },
          { key: 'bottom', group: MENU_GROUPS.organize, order: 20, label: 'Bottom' },
        ],
      },
    ]

    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 400 })
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 })

    function Demo() {
      const ctx = useTouchLongPressContextMenu<string>()
      return (
        <div>
          <div data-testid="host" {...ctx.getTriggerProps('row-1')}>
            <button type="button">Row 1</button>
          </div>
          <AppContextMenu menu={ctx.menu} actions={actions} label="Row menu" onClose={ctx.close} />
        </div>
      )
    }

    wrap(<Demo />)
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Row 1' }), { clientX: 100, clientY: 360 })

    const rootMenu = screen.getByRole('menu', { name: 'Row menu' })
    expect(rootMenu).toBeInTheDocument()

    // Right-clicking inside open menu prevents native browser context menu
    const nestedContextEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    rootMenu.dispatchEvent(nestedContextEvent)
    expect(nestedContextEvent.defaultPrevented).toBe(true)

    // Mock parent button near bottom of viewport and open submenu
    const moveBtn = rootMenu.querySelector<HTMLButtonElement>('button[data-action-key="move"]')!
    vi.spyOn(moveBtn, 'getBoundingClientRect').mockReturnValue({
      x: 100,
      y: 350,
      top: 350,
      bottom: 382,
      left: 100,
      right: 280,
      width: 180,
      height: 32,
      toJSON: () => ({}),
    })

    fireEvent.click(moveBtn)
    const subMenu = screen.getByRole('menu', { name: 'Move to' })
    expect(subMenu).toBeInTheDocument()
    const subTop = Number.parseFloat(subMenu.style.top)
    // Default fallback subHeight = 120, vh = 400, VIEWPORT_PADDING = 8 => flipped upward <= 400 - 120 - 8 = 272
    expect(subTop).toBeGreaterThanOrEqual(8)
    expect(subTop).toBeLessThanOrEqual(272)
  })

  it('respects enableTouchLongPress: false, excludeSelector, pre, data-native-context-menu, and pointerLeave cancel', () => {
    vi.useFakeTimers()
    const actions: MenuAction[] = [{ key: 'copy', group: MENU_GROUPS.primary, order: 10, label: 'Copy' }]

    function DisabledTouchDemo() {
      const ctx = useTouchLongPressContextMenu<string>({
        enableTouchLongPress: false,
        excludeSelector: '[data-skip-ctx="true"]',
      })
      return (
        <div>
          <div data-testid="surface" {...ctx.getTriggerProps('item')}>
            <button type="button" data-testid="btn">
              Trigger
            </button>
            <pre data-testid="code-block">const x = 1</pre>
            <span data-testid="native-opt-out" data-native-context-menu="true">
              Native zone
            </span>
            <span data-testid="custom-excluded" data-skip-ctx="true">
              Custom excluded
            </span>
          </div>
          <AppContextMenu menu={ctx.menu} actions={actions} label="Surface menu" onClose={ctx.close} />
        </div>
      )
    }

    wrap(<DisabledTouchDemo />)
    const surface = screen.getByTestId('surface')

    // Touch long-press is disabled
    fireEvent.pointerDown(surface, { pointerType: 'touch', isPrimary: true, button: 0, clientX: 10, clientY: 10 })
    act(() => vi.advanceTimersByTime(700))
    expect(screen.queryByRole('menu', { name: 'Surface menu' })).not.toBeInTheDocument()

    // Native exclusions (<pre>, [data-native-context-menu="true"], excludeSelector) do NOT open menu
    for (const testId of ['code-block', 'native-opt-out', 'custom-excluded']) {
      const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      screen.getByTestId(testId).dispatchEvent(evt)
      expect(evt.defaultPrevented).toBe(false)
      expect(screen.queryByRole('menu', { name: 'Surface menu' })).not.toBeInTheDocument()
    }

    // Mouse right-click still opens menu
    fireEvent.contextMenu(screen.getByTestId('btn'), { clientX: 30, clientY: 40 })
    expect(screen.getByRole('menu', { name: 'Surface menu' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: 'Surface menu' })).not.toBeInTheDocument()

    // Keyboard Shift+F10 still opens menu
    fireEvent.keyDown(screen.getByTestId('btn'), { key: 'F10', shiftKey: true })
    expect(screen.getByRole('menu', { name: 'Surface menu' })).toBeInTheDocument()
  })

  it('cancels pending touch long-press on pointerLeave', () => {
    vi.useFakeTimers()
    const actions: MenuAction[] = [{ key: 'open', group: MENU_GROUPS.primary, order: 10, label: 'Open' }]

    function TouchDemo() {
      const ctx = useTouchLongPressContextMenu<string>()
      return (
        <div>
          <div data-testid="card" {...ctx.getTriggerProps('card-1')}>
            <button type="button">Card</button>
          </div>
          <AppContextMenu menu={ctx.menu} actions={actions} label="Card menu" onClose={ctx.close} />
        </div>
      )
    }

    wrap(<TouchDemo />)
    const card = screen.getByTestId('card')
    fireEvent.pointerDown(card, { pointerType: 'touch', isPrimary: true, button: 0, clientX: 15, clientY: 15 })
    fireEvent.pointerLeave(card)
    act(() => vi.advanceTimersByTime(600))
    expect(screen.queryByRole('menu', { name: 'Card menu' })).not.toBeInTheDocument()
  })
})

describe('WorkbenchTabStrip v0.12.0 context menu, pin indicator, and chevron parity', () => {
  const TABS: WorkbenchTabItem[] = [
    { id: 'home', label: 'Overview', pinned: true, pinnable: false, href: '/overview' },
    { id: 'queues', label: 'Queues', href: '/queues' },
    { id: 'events', label: 'Events', href: '/events' },
    { id: 'settings', label: 'Settings', href: '/settings' },
  ]

  it('opens per-tab context menu on right-click of an INACTIVE tab and triggers all actions against that tab', () => {
    const onSelect = vi.fn()
    const onRefresh = vi.fn()
    const onTogglePin = vi.fn()
    const onClose = vi.fn()
    const onCloseLeft = vi.fn()
    const onCloseRight = vi.fn()
    const onCloseOthers = vi.fn()
    const onCloseAll = vi.fn()
    const onReopenClosed = vi.fn()
    const onCopyUrl = vi.fn()
    const onOpenInNewTab = vi.fn()

    const { container } = wrap(
      <WorkbenchTabStrip
        tabs={TABS}
        activeId="queues"
        onSelect={onSelect}
        onRefresh={onRefresh}
        onTogglePin={onTogglePin}
        onClose={onClose}
        onCloseLeft={onCloseLeft}
        onCloseRight={onCloseRight}
        onCloseOthers={onCloseOthers}
        onCloseAll={onCloseAll}
        onReopenClosed={onReopenClosed}
        canReopenClosed
        onCopyUrl={onCopyUrl}
        onOpenInNewTab={onOpenInNewTab}
      />,
    )

    const eventsWrapper = container.querySelector('[data-workbench-tab="events"]') as HTMLElement

    const openEventsMenu = () => {
      fireEvent.contextMenu(eventsWrapper, { clientX: 200, clientY: 20 })
      expect(eventsWrapper).toHaveAttribute('data-context-open', 'true')
      return screen.getByRole('menu', { name: 'Tab actions' })
    }

    // Refresh inactive tab 'events'
    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Refresh view' }))
    expect(onRefresh).toHaveBeenCalledWith('events')

    // Reopen closed
    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Reopen closed tab' }))
    expect(onReopenClosed).toHaveBeenCalledTimes(1)

    // Pin inactive tab 'events'
    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Pin Events tab' }))
    expect(onTogglePin).toHaveBeenCalledWith('events')

    // Close inactive tab 'events' (shows specific tab label)
    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Close Events tab' }))
    expect(onClose).toHaveBeenCalledWith('events')

    // Close Left / Right / Others / All
    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Close tabs to the left' }))
    expect(onCloseLeft).toHaveBeenCalledWith('events')

    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Close tabs to the right' }))
    expect(onCloseRight).toHaveBeenCalledWith('events')

    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Close other tabs' }))
    expect(onCloseOthers).toHaveBeenCalledWith('events')

    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Close all tabs' }))
    expect(onCloseAll).toHaveBeenCalledTimes(1)

    // Copy URL & Open in new tab receive (id, tab)
    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Copy page link' }))
    expect(onCopyUrl).toHaveBeenCalledWith('events', TABS[2])

    fireEvent.click(within(openEventsMenu()).getByRole('menuitem', { name: 'Open in new browser tab' }))
    expect(onOpenInNewTab).toHaveBeenCalledWith('events', TABS[2])

    // Selecting any context menu item did not accidentally switch active tab
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('opens per-tab context menu on Shift+F10 and restores focus on Escape', () => {
    wrap(<WorkbenchTabStrip tabs={TABS} activeId="queues" onSelect={vi.fn()} onClose={vi.fn()} onRefresh={vi.fn()} />)

    const queuesBtn = screen.getByRole('button', { name: 'Queues' })
    queuesBtn.focus()
    fireEvent.keyDown(queuesBtn, { key: 'F10', shiftKey: true })

    expect(screen.getByRole('menu', { name: 'Tab actions' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: 'Tab actions' })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(queuesBtn)
  })

  it('renders passive pin indicator without noisy inline pin buttons when showInlinePinButton={false}', () => {
    const onTogglePin = vi.fn()
    const { container } = wrap(
      <WorkbenchTabStrip
        tabs={TABS}
        activeId="queues"
        onSelect={vi.fn()}
        onTogglePin={onTogglePin}
        showInlinePinButton={false}
      />,
    )

    // No inline pin/unpin buttons rendered
    expect(screen.queryByRole('button', { name: 'Pin Queues tab' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Unpin Overview tab' })).toBeNull()

    // Pinned tab still renders passive pin indicator icon; unpinned tab does not
    const homeWrapper = container.querySelector('[data-workbench-tab="home"]')!
    const queuesWrapper = container.querySelector('[data-workbench-tab="queues"]')!
    expect(homeWrapper.querySelector('[data-workbench-tab-pin-indicator]')).not.toBeNull()
    expect(queuesWrapper.querySelector('[data-workbench-tab-pin-indicator]')).toBeNull()

    // Pin/unpin still accessible via right-click context menu (and disabled on pinnable: false)
    fireEvent.contextMenu(homeWrapper, { clientX: 40, clientY: 20 })
    const unpinHome = screen.getByRole('menuitem', { name: 'Unpin Overview tab' })
    expect(unpinHome).toBeDisabled()

    fireEvent.contextMenu(queuesWrapper, { clientX: 140, clientY: 20 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Pin Queues tab' }))
    expect(onTogglePin).toHaveBeenCalledWith('queues')
  })

  it('keeps right-end chevron menu in parity with built-in tab actions and supports getTabContextActions', () => {
    const onRefresh = vi.fn()
    const onCopyUrl = vi.fn()
    const onCustom = vi.fn()

    wrap(
      <WorkbenchTabStrip
        tabs={TABS}
        activeId="queues"
        onSelect={vi.fn()}
        onRefresh={onRefresh}
        onTogglePin={vi.fn()}
        onClose={vi.fn()}
        onCloseLeft={vi.fn()}
        onCloseRight={vi.fn()}
        onCloseOthers={vi.fn()}
        onCloseAll={vi.fn()}
        onReopenClosed={vi.fn()}
        canReopenClosed
        onCopyUrl={onCopyUrl}
        onOpenInNewTab={vi.fn()}
        getTabContextActions={(tab, builtIn) => [
          ...builtIn,
          {
            key: 'duplicate',
            group: MENU_GROUPS.primary,
            order: 30,
            label: `Duplicate ${tab.label}`,
            onSelect: () => onCustom(tab.id),
          },
        ]}
      />,
    )

    const chevronTrigger = screen.getByRole('button', { name: 'Tab bar actions' })
    fireEvent.pointerDown(chevronTrigger, { button: 0, ctrlKey: false })

    const chevronMenu = screen.getByRole('menu', { name: 'Tab bar actions' })
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Refresh view' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Reopen closed tab' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Pin Queues tab' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Close current tab' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Close tabs to the left' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Close tabs to the right' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Close other tabs' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Close all tabs' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Copy page link' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Open in new browser tab' })).toBeInTheDocument()
    expect(within(chevronMenu).getByRole('menuitem', { name: 'Duplicate Queues' })).toBeInTheDocument()

    fireEvent.click(within(chevronMenu).getByRole('menuitem', { name: 'Duplicate Queues' }))
    expect(onCustom).toHaveBeenCalledWith('queues')
  })
})
