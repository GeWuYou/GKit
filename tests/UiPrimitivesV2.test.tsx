import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AppActionTooltip,
  AppDataLoading,
  AppErrorFeedback,
  AppIdentifier,
  AppSkeletonSection,
  Button,
  Skeleton,
  StatusPage,
  TooltipProvider,
  WorkbenchUiProvider,
  abbreviateIdentifier,
} from '../src/index.js'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AppActionTooltip', () => {
  it('opens on mouse hover after delay, ignores touch pointer, and dismisses on click/Escape/scroll', () => {
    vi.useFakeTimers()
    render(
      <WorkbenchUiProvider>
        <AppActionTooltip content="Delete item" delayMs={150}>
          <Button type="button">Delete</Button>
        </AppActionTooltip>
      </WorkbenchUiProvider>,
    )

    const trigger = screen.getByRole('button', { name: 'Delete' })

    // Touch pointer should be ignored
    fireEvent.pointerEnter(trigger, { pointerType: 'touch', buttons: 0 })
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    // Mouse hover with pressed button should be ignored
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse', buttons: 1 })
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    // Mouse hover opens after delayMs
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse', buttons: 0 })
    act(() => {
      vi.advanceTimersByTime(150)
    })
    expect(screen.getByRole('tooltip')).toHaveTextContent('Delete item')

    // Escape dismisses
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    // Re-open and dismiss on scroll
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse', buttons: 0 })
    act(() => {
      vi.advanceTimersByTime(150)
    })
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    fireEvent.scroll(document)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    // Re-open and dismiss on click
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse', buttons: 0 })
    act(() => {
      vi.advanceTimersByTime(150)
    })
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    fireEvent.click(trigger)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('opens on keyboard :focus-visible and respects disabled and aria-expanded="true" inside TooltipProvider', () => {
    const origMatches = Element.prototype.matches
    const matchesSpy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      if (selector === ':focus-visible') return true
      return origMatches.call(this, selector)
    })

    const { rerender } = render(
      <TooltipProvider>
        <AppActionTooltip content="Inspect" delayMs={0}>
          <Button type="button">Inspect</Button>
        </AppActionTooltip>
      </TooltipProvider>,
    )

    const trigger = screen.getByRole('button', { name: 'Inspect' })
    fireEvent.focus(trigger)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Inspect')

    rerender(
      <TooltipProvider>
        <AppActionTooltip content="Inspect" delayMs={0} disabled>
          <Button type="button">Inspect</Button>
        </AppActionTooltip>
      </TooltipProvider>,
    )
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    rerender(
      <TooltipProvider>
        <AppActionTooltip content="Inspect" delayMs={0}>
          <Button type="button" aria-expanded="true">
            Inspect
          </Button>
        </AppActionTooltip>
      </TooltipProvider>,
    )
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'Inspect' }), { pointerType: 'mouse', buttons: 0 })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    matchesSpy.mockRestore()
  })
})

describe('AppIdentifier', () => {
  const originalClipboard = navigator.clipboard

  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: originalClipboard,
      configurable: true,
    })
  })

  it('middle-abbreviates long values and preserves short values', () => {
    expect(abbreviateIdentifier('short-id')).toBe('short-id')
    expect(abbreviateIdentifier('req_1234567890abcdef')).toBe('req_1234…abcdef')
  })

  it('opens popover on click and copies full identifier with live feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const fullId = 'trace_0192837465abcdef998877'
    render(
      <WorkbenchUiProvider locale="zh-CN">
        <AppIdentifier value={fullId} label="请求 ID" />
      </WorkbenchUiProvider>,
    )

    const trigger = screen.getByRole('button', { name: `请求 ID: ${fullId}` })
    expect(trigger).toHaveTextContent('trace_01…998877')

    fireEvent.click(trigger)
    expect(screen.getByText(fullId)).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '复制' }))
    })

    expect(writeText).toHaveBeenCalledWith(fullId)
    expect(screen.getByRole('status')).toHaveTextContent('已复制到剪贴板')
  })
})

describe('AppErrorFeedback & StatusPage', () => {
  it('renders AppErrorFeedback with alert role, retry, warning tone, and collapsible details', () => {
    const onRetry = vi.fn()
    render(
      <AppErrorFeedback
        tone="warning"
        title="Upstream timeout"
        message="The gateway did not respond in time."
        onRetry={onRetry}
        diagnosticId="diag_abcdef1234567890"
        details={<span>HTTP 504 Gateway Timeout</span>}
      />,
    )

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Upstream timeout')
    expect(alert).toHaveTextContent('The gateway did not respond in time.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Error details')).toBeInTheDocument()
    expect(screen.getByText('HTTP 504 Gateway Timeout')).toBeInTheDocument()
  })

  it('renders StatusPage with code, title, description, actions, and diagnosticId', () => {
    render(
      <StatusPage
        tone="info"
        code={404}
        title="Workspace not found"
        description="Check the URL or switch to another workspace."
        diagnosticId="req_998877665544332211"
        primaryAction={<Button type="button">Go home</Button>}
        secondaryAction={
          <Button type="button" variant="outline">
            Reload
          </Button>
        }
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent('404')
    expect(screen.getByRole('heading', { name: 'Workspace not found' })).toBeInTheDocument()
    expect(screen.getByText('Check the URL or switch to another workspace.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go home' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.getByText('Error details')).toBeInTheDocument()
  })
})

describe('AppSkeletonSection & AppDataLoading', () => {
  it('renders AppSkeletonSection with polite status, sr-only label, and minHeight/fill', () => {
    const { container } = render(
      <AppSkeletonSection label="Loading projects" minHeight="14rem" fill>
        <Skeleton className="h-8 w-full" />
      </AppSkeletonSection>,
    )

    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(status.style.minHeight).toBe('14rem')
    expect(status).toHaveClass('flex-1')
    expect(screen.getByText('Loading projects')).toHaveClass('sr-only')
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(1)
  })

  it('renders AppDataLoading with spinner and optional visible label or sr-only fallback', () => {
    const { rerender } = render(<AppDataLoading />)
    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(screen.getByText('Loading...')).toHaveClass('sr-only')

    rerender(<AppDataLoading label="Fetching telemetry" fill />)
    expect(screen.getByRole('status')).toHaveClass('flex-1')
    expect(screen.getByText('Fetching telemetry')).not.toHaveClass('sr-only')
  })
})
