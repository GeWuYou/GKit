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

  it('hides pager buttons on a single page by default while keeping total and page size selector', () => {
    const onPageChange = vi.fn()
    const onPageSizeChange = vi.fn()
    const { rerender } = render(
      <AppPagination
        page={1}
        pageSize={20}
        total={12}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent('12 total')
    expect(screen.getByRole('combobox', { name: 'Items per page' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Previous page' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull()

    rerender(
      <AppPagination
        page={1}
        pageSize={20}
        total={12}
        hidePagerOnSinglePage={false}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />,
    )
    expect(screen.getAllByRole('button', { name: 'Previous page' }).length).toBeGreaterThan(0)
  })

  it('supports standalone variant, showTotal/showSizePicker/showQuickJumper flags, and simple compact direct jump', () => {
    const onPageChange = vi.fn()
    const { container } = render(
      <AppPagination
        page={2}
        pageSize={10}
        total={50}
        variant="standalone"
        simple
        showTotal={false}
        showSizePicker={false}
        onPageSizeChange={vi.fn()}
        onPageChange={onPageChange}
      />,
    )

    const nav = container.querySelector('nav')
    expect(nav?.className).not.toContain('border-t')
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByText('/ 5')).toBeInTheDocument()

    const compactJump = screen.getByLabelText('Jump to page number') as HTMLInputElement
    expect(compactJump.value).toBe('2')

    fireEvent.change(compactJump, { target: { value: '4' } })
    fireEvent.keyDown(compactJump, { key: 'Enter' })
    expect(onPageChange).toHaveBeenCalledWith(4)

    fireEvent.change(compactJump, { target: { value: '99' } })
    fireEvent.blur(compactJump)
    expect(onPageChange).toHaveBeenLastCalledWith(5)
  })
})
