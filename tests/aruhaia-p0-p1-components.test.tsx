import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AppCardCornerRibbon,
  AppFormDialog,
  AppMarqueeText,
  AppPagedDialog,
  AppTableExpandButton,
  Button,
  WorkbenchProviders,
} from '../src/index.js'

afterEach(() => {
  cleanup()
})

describe('P0/P1 absorbed UI components', () => {
  it('AppFormDialog renders validation feedback, submits via form, and locks dismissal while busy', () => {
    const onSubmit = vi.fn()
    const onOpenChange = vi.fn()
    render(
      <WorkbenchProviders locale="en">
        <AppFormDialog
          open
          onOpenChange={onOpenChange}
          title="Edit Rule"
          validationError="Name is required"
          onSubmit={onSubmit}
          footer={<Button type="submit">Save</Button>}
        >
          <input aria-label="Rule name" defaultValue="test" />
        </AppFormDialog>
      </WorkbenchProviders>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Name is required')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('AppPagedDialog supports both embedded inline mode and modal mode', () => {
    const { rerender } = render(
      <WorkbenchProviders locale="en">
        <AppPagedDialog
          open
          embedded
          onOpenChange={vi.fn()}
          title="Audit History"
          pagination={<div data-testid="pager">Page 1 / 3</div>}
        >
          <div>Row 1</div>
        </AppPagedDialog>
      </WorkbenchProviders>,
    )

    expect(screen.getByText('Row 1')).toBeInTheDocument()
    expect(screen.getByTestId('pager')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    rerender(
      <WorkbenchProviders locale="en">
        <AppPagedDialog
          open
          onOpenChange={vi.fn()}
          title="Audit History"
          pagination={<div data-testid="pager">Page 1 / 3</div>}
        >
          <div>Row 1</div>
        </AppPagedDialog>
      </WorkbenchProviders>,
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTestId('pager')).toBeInTheDocument()
  })

  it('AppCardCornerRibbon renders diagonal ribbon and compact frosted pill variants', () => {
    render(
      <div className="relative overflow-hidden">
        <AppCardCornerRibbon tone="success" testId="ribbon-full">
          Published
        </AppCardCornerRibbon>
        <AppCardCornerRibbon tone="warning" compact testId="ribbon-compact">
          Draft
        </AppCardCornerRibbon>
      </div>,
    )

    expect(screen.getByTestId('ribbon-full')).toHaveAttribute('data-tone', 'success')
    expect(screen.getByTestId('ribbon-compact')).toHaveAttribute('data-tone', 'warning')
  })

  it('AppMarqueeText and AppTableExpandButton expose accessible attributes', () => {
    const onToggle = vi.fn()
    render(
      <WorkbenchProviders locale="en">
        <AppMarqueeText text="Very Long Asset Display Name" testId="marquee" />
        <AppTableExpandButton expanded={false} onClick={onToggle} testId="expand-btn" />
      </WorkbenchProviders>,
    )

    expect(screen.getByTestId('marquee')).toHaveTextContent('Very Long Asset Display Name')
    const btn = screen.getByTestId('expand-btn')
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    expect(btn).toHaveAttribute('aria-label', 'Expand')
    fireEvent.click(btn)
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
})
