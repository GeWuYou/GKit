import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUTO_TIMEZONE, createDisplayTimezoneController, useDisplayTimezone } from '../src/format/index.js'
import {
  authorizeSessionForOwner,
  createAuthorizedAssetCache,
  responseValues,
  useAuthorizedAssetUrl,
  type AuthorizedSession,
} from '../src/platform/index.js'

describe('authorizeSessionForOwner', () => {
  it('prevents delayed token reads, refreshes, and clears after account switch', async () => {
    let activeOwner: string | null = 'user-1'
    let cleared = 0
    let refreshed = 0
    const guarded = authorizeSessionForOwner({
      ownerId: () => activeOwner,
      accessToken: () => 'tok-1',
      refresh: async () => {
        refreshed += 1
        return true
      },
      clear: () => {
        cleared += 1
      },
    })

    expect(guarded.accessToken()).toBe('tok-1')
    expect(await guarded.refresh()).toBe(true)
    expect(refreshed).toBe(1)

    // Switch account: guarded session must become inert.
    activeOwner = 'user-2'
    expect(guarded.accessToken()).toBeNull()
    expect(await guarded.refresh()).toBe(false)
    guarded.clear()
    expect(cleared).toBe(0)
  })
})

describe('createAuthorizedAssetCache & useAuthorizedAssetUrl', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('deduplicates concurrent acquires, revokes on final release, and invalidates on session change', async () => {
    const createdUrls: string[] = []
    const revokedUrls: string[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      const next = `blob:test-${createdUrls.length + 1}`
      createdUrls.push(next)
      return next
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      revokedUrls.push(url)
    })

    const fetchBlob = vi.fn(async () => new Blob(['img'], { type: 'image/png' }))
    const session: AuthorizedSession = {
      accessToken: () => 'jwt-1',
      refresh: async () => true,
      clear: () => {},
    }
    const cache = createAuthorizedAssetCache({
      getSession: () => session,
      fetchBlob,
    })

    const h1 = cache.acquire('/api/v1/assets/1')
    const h2 = cache.acquire('/api/v1/assets/1')
    const [u1, u2] = await Promise.all([h1.promise, h2.promise])
    expect(u1).toBe('blob:test-1')
    expect(u2).toBe('blob:test-1')
    expect(fetchBlob).toHaveBeenCalledTimes(1)

    // Releasing first handle retains the shared blob URL.
    h1.release()
    expect(revokedUrls).toEqual([])
    expect(cache.size()).toBe(1)

    // Final release revokes and removes entry.
    h2.release()
    expect(revokedUrls).toEqual(['blob:test-1'])
    expect(cache.size()).toBe(0)

    // Hook loads, tracks invalidation, and cleans up on unmount.
    const { result, unmount } = renderHook(() => useAuthorizedAssetUrl(cache, '/api/v1/assets/2'))
    await waitFor(() => expect(result.current.src).toBe('blob:test-2'))
    act(() => {
      cache.invalidate()
    })
    expect(revokedUrls).toContain('blob:test-2')
    await waitFor(() => expect(result.current.src).toBe('blob:test-3'))
    unmount()
    expect(revokedUrls).toContain('blob:test-3')
  })
})

describe('responseValues', () => {
  it('narrows valid primitives and throws caller error on mismatch', () => {
    const fail = (): never => {
      throw new Error('bad_contract')
    }
    const v = responseValues(fail)
    expect(v.record({ a: 1 })).toEqual({ a: 1 })
    expect(v.str('ok')).toBe('ok')
    expect(v.optStr(null)).toBeUndefined()
    expect(v.optStr('x')).toBe('x')
    expect(v.num(42)).toBe(42)
    expect(v.bool(true)).toBe(true)
    expect(v.arr([1, 2])).toEqual([1, 2])

    expect(() => v.record([])).toThrow('bad_contract')
    expect(() => v.num(-1)).toThrow('bad_contract')
    expect(() => v.str(123)).toThrow('bad_contract')
  })
})

describe('createDisplayTimezoneController & useDisplayTimezone', () => {
  it('persists valid IANA preferences, rejects invalid values, and resolves auto via detector', () => {
    const store = new Map<string, string>()
    const ctrl = createDisplayTimezoneController({
      storageKey: 'test_tz',
      storage: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, val) => {
          store.set(k, val)
        },
      },
      detectedTimezone: () => 'America/New_York',
      syncCrossTab: false,
    })

    const { result } = renderHook(() => useDisplayTimezone(ctrl))
    expect(result.current).toEqual({ preference: AUTO_TIMEZONE, resolvedTimezone: 'America/New_York' })

    act(() => {
      expect(ctrl.setPreference('Not/A_Zone')).toBe(false)
    })
    expect(result.current.preference).toBe(AUTO_TIMEZONE)

    act(() => {
      expect(ctrl.setPreference('UTC')).toBe(true)
    })
    expect(result.current).toEqual({ preference: 'UTC', resolvedTimezone: 'UTC' })
    expect(store.get('test_tz')).toBe('UTC')
    ctrl.dispose()
  })
})
