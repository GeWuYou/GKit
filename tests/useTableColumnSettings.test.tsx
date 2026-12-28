import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DEFAULT_TABLE_COLUMN_STORAGE_PREFIX, useTableColumnSettings, type DataTableColumn } from '../src/index.js'

interface Item {
  id: string
  owner: string
  branch: string
  notes: string
}

const COLUMNS: DataTableColumn<Item>[] = [
  { key: 'id', label: 'ID', required: true, render: (r) => r.id },
  { key: 'owner', label: 'Owner', render: (r) => r.owner },
  { key: 'branch', label: 'Branch', render: (r) => r.branch },
  { key: 'notes', label: 'Notes', defaultHidden: true, render: (r) => r.notes },
  { key: 'actions', label: 'Actions', render: () => null },
]

describe('useTableColumnSettings', () => {
  it('persists visibility and order under configurable storagePrefix and resets cleanly', () => {
    const { result } = renderHook(() => useTableColumnSettings('jobs', COLUMNS))

    expect(result.current.visibleColumns.map((c) => c.key)).toEqual(['id', 'owner', 'branch', 'actions'])
    expect(result.current.changed).toBe(false)

    act(() => {
      result.current.setVisible('notes', true)
    })
    expect(result.current.visibleColumns.map((c) => c.key)).toEqual(['id', 'owner', 'branch', 'notes', 'actions'])
    expect(result.current.changed).toBe(true)
    expect(window.localStorage.getItem(`${DEFAULT_TABLE_COLUMN_STORAGE_PREFIX}jobs`)).toBeTruthy()

    act(() => {
      result.current.move('branch', -1)
    })
    expect(result.current.visibleColumns.map((c) => c.key)).toEqual(['id', 'branch', 'owner', 'notes', 'actions'])

    // Pinned columns cannot be hidden
    act(() => {
      result.current.setVisible('id', false)
      result.current.setVisible('actions', false)
    })
    expect(result.current.visibleColumns.map((c) => c.key)).toContain('id')
    expect(result.current.visibleColumns.map((c) => c.key)).toContain('actions')

    act(() => {
      result.current.reset()
    })
    expect(result.current.changed).toBe(false)
    expect(window.localStorage.getItem(`${DEFAULT_TABLE_COLUMN_STORAGE_PREFIX}jobs`)).toBeNull()
  })

  it('respects custom storagePrefix option', () => {
    const { result } = renderHook(() =>
      useTableColumnSettings('audit', COLUMNS, { storagePrefix: 'custom.columns.v1.' }),
    )
    act(() => {
      result.current.setVisible('owner', false)
    })
    expect(window.localStorage.getItem('custom.columns.v1.audit')).toBeTruthy()
    expect(window.localStorage.getItem(`${DEFAULT_TABLE_COLUMN_STORAGE_PREFIX}audit`)).toBeNull()
  })
})
