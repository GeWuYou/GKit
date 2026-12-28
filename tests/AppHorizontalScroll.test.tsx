import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppHorizontalScroll } from '../src/index.js'

function mockScrollMetrics(
  viewport: HTMLElement,
  { clientWidth, scrollWidth }: { clientWidth: number; scrollWidth: number },
) {
  Object.defineProperty(viewport, 'clientWidth', { value: clientWidth, configurable: true })
  Object.defineProperty(viewport, 'scrollWidth', { value: scrollWidth, configurable: true })
  viewport.style.overflowX = 'auto'
}

describe('AppHorizontalScroll', () => {
  it('updates data-overflow-left and data-overflow-right on wheel and scroll', () => {
    render(
      <AppHorizontalScroll testId="hscroll">
        <div className="flex gap-2">
          <button type="button" data-horizontal-scroll-item="" aria-selected="true">
            Tab 1
          </button>
          <button type="button" data-horizontal-scroll-item="">
            Tab 2
          </button>
          <button type="button" data-horizontal-scroll-item="">
            Tab 3
          </button>
        </div>
      </AppHorizontalScroll>,
    )

    const container = screen.getByTestId('hscroll')
    const viewport = container.querySelector('[data-radix-scroll-area-viewport]') as HTMLDivElement
    expect(viewport).toBeTruthy()

    mockScrollMetrics(viewport, { clientWidth: 200, scrollWidth: 500 })
    viewport.scrollLeft = 0
    fireEvent.scroll(viewport)

    expect(container.hasAttribute('data-overflow-left')).toBe(false)
    expect(container.hasAttribute('data-overflow-right')).toBe(true)

    const wheelEvent = new WheelEvent('wheel', { deltaY: 120, cancelable: true })
    act(() => {
      viewport.dispatchEvent(wheelEvent)
    })
    expect(wheelEvent.defaultPrevented).toBe(true)
    expect(viewport.scrollLeft).toBe(120)
    expect(container.hasAttribute('data-overflow-left')).toBe(true)
    expect(container.hasAttribute('data-overflow-right')).toBe(true)

    const wheelToEnd = new WheelEvent('wheel', { deltaY: 500, cancelable: true })
    act(() => {
      viewport.dispatchEvent(wheelToEnd)
    })
    expect(viewport.scrollLeft).toBe(300)
    expect(container.hasAttribute('data-overflow-left')).toBe(true)
    expect(container.hasAttribute('data-overflow-right')).toBe(false)
  })

  it('reveals focused item when it lies outside the visible viewport', () => {
    render(
      <AppHorizontalScroll testId="hscroll-reveal">
        <button type="button" data-horizontal-scroll-item="" data-testid="btn-far">
          Far Tab
        </button>
      </AppHorizontalScroll>,
    )

    const container = screen.getByTestId('hscroll-reveal')
    const viewport = container.querySelector('[data-radix-scroll-area-viewport]') as HTMLDivElement
    const farBtn = screen.getByTestId('btn-far')

    mockScrollMetrics(viewport, { clientWidth: 200, scrollWidth: 600 })
    viewport.scrollLeft = 0
    viewport.getBoundingClientRect = () =>
      ({ left: 0, right: 200, width: 200, top: 0, bottom: 40, height: 40, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    farBtn.getBoundingClientRect = () =>
      ({
        left: 320,
        right: 420,
        width: 100,
        top: 0,
        bottom: 40,
        height: 40,
        x: 320,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect

    fireEvent.focus(farBtn)
    expect(viewport.scrollLeft).toBeGreaterThan(0)
  })
})
