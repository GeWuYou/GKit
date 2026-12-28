import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TooltipProvider, WorkbenchTabStrip, WorkbenchUiProvider, type WorkbenchTabItem } from '../src/index.js'

const SAMPLE_TABS: WorkbenchTabItem[] = [
  { id: 'home', label: 'Overview', pinned: true },
  { id: 'queues', label: 'Queues', badgeCount: 3 },
  { id: 'settings', label: 'Settings' },
]

describe('WorkbenchTabStrip', () => {
  it('uses a semantic nav landmark with aria-current and sibling action buttons (WCAG 2.2 AA)', () => {
    const onSelect = vi.fn()
    const onClose = vi.fn()
    const onTogglePin = vi.fn()

    const { container } = render(
      <TooltipProvider>
        <WorkbenchTabStrip
          tabs={SAMPLE_TABS}
          activeId="queues"
          onSelect={onSelect}
          onClose={onClose}
          onTogglePin={onTogglePin}
          getTabDataAttributes={(tab) => ({ 'data-workspace-tab': tab.id })}
        />
      </TooltipProvider>,
    )

    expect(container.querySelectorAll('button[title]')).toHaveLength(0)
    expect(container.querySelector('[role="tablist"]')).toBeNull()
    expect(container.querySelector('[role="tab"]')).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Open workspace tabs' })).toBeInTheDocument()

    const queuesTab = screen.getByRole('button', { name: /^Queues/ })
    expect(queuesTab).toHaveAttribute('aria-current', 'page')
    expect(container.querySelector('[data-workspace-tab="queues"]')).toHaveAttribute('data-active', 'true')

    // Close button is a sibling, not inside the select button
    const closeQueuesBtn = screen.getByRole('button', { name: 'Close Queues tab' })
    expect(queuesTab.contains(closeQueuesBtn)).toBe(false)

    fireEvent.click(closeQueuesBtn)
    expect(onClose).toHaveBeenCalledWith('queues')
    expect(onSelect).not.toHaveBeenCalled()

    const pinQueuesBtn = screen.getByRole('button', { name: 'Pin Queues tab' })
    fireEvent.click(pinQueuesBtn)
    expect(onTogglePin).toHaveBeenCalledWith('queues')
  })

  it('supports roving arrow/Home/End/Delete navigation, middle-click close, and Alt shortcuts', () => {
    const onSelect = vi.fn()
    const onClose = vi.fn()

    render(
      <WorkbenchUiProvider locale="en">
        <TooltipProvider>
          <WorkbenchTabStrip
            tabs={SAMPLE_TABS}
            activeId="queues"
            onSelect={onSelect}
            onClose={onClose}
            enableShortcuts
          />
        </TooltipProvider>
      </WorkbenchUiProvider>,
    )

    const queuesTab = screen.getByRole('button', { name: /^Queues/ })
    fireEvent.keyDown(queuesTab, { key: 'ArrowRight' })
    expect(onSelect).toHaveBeenLastCalledWith('settings')

    fireEvent.keyDown(queuesTab, { key: 'Home' })
    expect(onSelect).toHaveBeenLastCalledWith('home')

    fireEvent.keyDown(queuesTab, { key: 'End' })
    expect(onSelect).toHaveBeenLastCalledWith('settings')

    fireEvent.keyDown(queuesTab, { key: 'Delete' })
    expect(onClose).toHaveBeenCalledWith('queues')

    // Middle-click on closable tab
    const settingsWrapper = document.querySelector('[data-workbench-tab="settings"]') as HTMLElement
    fireEvent(settingsWrapper, new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }))
    expect(onClose).toHaveBeenCalledWith('settings')

    // Global Alt+1 selects first tab
    fireEvent.keyDown(window, { altKey: true, code: 'Digit1' })
    expect(onSelect).toHaveBeenLastCalledWith('home')

    // Global Alt+Shift+W closes active closable tab
    fireEvent.keyDown(window, { altKey: true, shiftKey: true, code: 'KeyW' })
    expect(onClose).toHaveBeenLastCalledWith('queues')
  })

  it('ignores global shortcuts when focus is inside an editable input', () => {
    const onSelect = vi.fn()
    render(
      <TooltipProvider>
        <div>
          <input data-testid="editor" />
          <WorkbenchTabStrip tabs={SAMPLE_TABS} activeId="home" onSelect={onSelect} enableShortcuts />
        </div>
      </TooltipProvider>,
    )

    const input = screen.getByTestId('editor')
    fireEvent.keyDown(input, { altKey: true, code: 'Digit2' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('closes actions menu cleanly on Escape without refocusing the trigger tooltip', () => {
    render(
      <WorkbenchUiProvider locale="en">
        <TooltipProvider>
          <WorkbenchTabStrip tabs={SAMPLE_TABS} activeId="queues" onSelect={vi.fn()} onClose={vi.fn()} />
        </TooltipProvider>
      </WorkbenchUiProvider>,
    )

    const trigger = screen.getByRole('button', { name: 'Tab bar actions' })
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
    expect(screen.getByRole('menu')).toBeInTheDocument()

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).not.toBe(trigger)
    // Trigger DOM element keeps identity across open -> close -> reopen cycles
    expect(screen.getByRole('button', { name: 'Tab bar actions' })).toBe(trigger)
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })
})
