import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppPagination, WorkbenchUiProvider, buildPaginationTokens } from '../src/index.js'

describe('buildPaginationTokens', () => {
  it('returns all pages when totalPages <= 7', () => {
    expect(buildPaginationTokens(1, 5)).toEqual([1, 2, 3, 4, 5])
    expect(buildPaginationTokens(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('inserts ellipses cleanly around the active page window', () => {
    expect(buildPaginationTokens(1, 12)).toEqual([1, 2, 'ellipsis-right', 12])
    expect(buildPaginationTokens(6, 12)).toEqual([1, 'ellipsis-left', 5, 6, 7, 'ellipsis-right', 12])
    expect(buildPaginationTokens(12, 12)).toEqual([1, 'ellipsis-left', 11, 12])
  })
})

describe('AppPagination', () => {
  it('returns null when total is 0 unless showEmpty is true', () => {
    const { container, rerender } = render(<AppPagination page={1} pageSize={10} total={0} onPageChange={() => {}} />)
    expect(container.firstChild).toBeNull()

    rerender(<AppPagination page={1} pageSize={10} total={0} showEmpty onPageChange={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('0 total')
  })

  it('supports clicking pages, quick jump input, and zh-CN provider messages', () => {
    const onPageChange = vi.fn()
    render(
      <WorkbenchUiProvider locale="zh-CN">
        <AppPagination page={2} pageSize={10} total={120} onPageChange={onPageChange} />
      </WorkbenchUiProvider>,
    )

    expect(screen.getByRole('status')).toHaveTextContent('共 120 条')
    fireEvent.click(screen.getByRole('button', { name: '第 3 页' }))
    expect(onPageChange).toHaveBeenCalledWith(3)

    const jumpInput = screen.getByLabelText('输入页码并按回车跳转')
    fireEvent.change(jumpInput, { target: { value: '99' } })
    fireEvent.keyDown(jumpInput, { key: 'Enter' })
    expect(onPageChange).toHaveBeenLastCalledWith(12)
  })
})
