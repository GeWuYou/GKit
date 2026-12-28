import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppCheckbox, AppSelect, AppSlider, Button, EMPTY_SENTINEL } from '../src/index.js'

describe('Form Controls (AppSelect, AppCheckbox, AppSlider, Button)', () => {
  it('renders AppSelect with layout attribute and maps empty value via EMPTY_SENTINEL', () => {
    const onValueChange = vi.fn()
    render(
      <AppSelect
        layout="compact"
        value=""
        onValueChange={onValueChange}
        ariaLabel="Status filter"
        triggerTestId="status-select"
        options={[
          { value: '', label: 'All statuses' },
          { value: 'active', label: 'Active', hint: '12' },
          { value: 'archived', label: 'Archived', disabled: true },
        ]}
      />,
    )

    const trigger = screen.getByTestId('status-select')
    expect(trigger).toHaveAttribute('data-select-layout', 'compact')
    expect(trigger).toHaveTextContent('All statuses')
    expect(EMPTY_SENTINEL).toBe('__gkit_empty__')
  })

  it('toggles AppCheckbox and respects disabled state', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <AppCheckbox checked={false} onCheckedChange={onChange} ariaLabel="Enable sync" data-testid="chk" />,
    )

    const chk = screen.getByTestId('chk')
    expect(chk).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(chk)
    expect(onChange).toHaveBeenCalledWith(true)

    rerender(
      <AppCheckbox checked={true} disabled onCheckedChange={onChange} ariaLabel="Enable sync" data-testid="chk" />,
    )
    fireEvent.click(screen.getByTestId('chk'))
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('supports AppCheckbox indeterminate state (aria-checked="mixed", active primary style, clicking selects true)', () => {
    const onChange = vi.fn()
    render(
      <AppCheckbox
        checked={false}
        indeterminate
        onCheckedChange={onChange}
        ariaLabel="Select partial"
        data-testid="chk-indet"
      />,
    )

    const chk = screen.getByTestId('chk-indet')
    expect(chk).toHaveAttribute('aria-checked', 'mixed')
    expect(chk.className).toContain('bg-[var(--app-primary)]')

    fireEvent.click(chk)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('renders AppSlider with accessible thumb and handles keyboard adjustment', () => {
    const onValueChange = vi.fn()
    render(<AppSlider value={0.5} min={0} max={1} step={0.1} ariaLabel="Opacity" onValueChange={onValueChange} />)

    const slider = screen.getByRole('slider', { name: 'Opacity' })
    expect(slider).toHaveAttribute('aria-valuenow', '0.5')
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(onValueChange).toHaveBeenCalledWith(0.6)
  })

  it('supports soft button variant alongside standard variants', () => {
    render(<Button variant="soft">Soft Action</Button>)
    const btn = screen.getByRole('button', { name: 'Soft Action' })
    expect(btn.className).toContain('bg-[var(--app-primary-soft)]')
  })
})
