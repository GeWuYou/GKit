export type ExclusiveLockDriver = Readonly<{
  request<T>(name: string, options: Readonly<{ mode: 'exclusive' }>, callback: () => Promise<T>): Promise<T>
}>

export type BrowserLockTarget = Readonly<{
  isSecureContext?: boolean
  navigator?: Readonly<{ locks?: ExclusiveLockDriver }>
}>

const localQueues = new Map<string, Promise<void>>()

/**
 * Serializes same-origin asynchronous work across tabs via the Web Locks API when available
 * in a secure context, falling back to an in-realm per-name serialized promise queue otherwise.
 */
export function withBrowserSessionLock<T>(
  name: string,
  work: () => Promise<T>,
  target: BrowserLockTarget = globalThis as BrowserLockTarget,
): Promise<T> {
  const locks = target.isSecureContext ? target.navigator?.locks : undefined
  if (typeof locks?.request === 'function') {
    return locks.request(name, { mode: 'exclusive' }, work)
  }

  const previous = localQueues.get(name)
  let result: Promise<T>
  try {
    result = previous ? previous.then(work) : work()
  } catch (cause) {
    result = Promise.reject(cause)
  }

  const settled = result.then(
    () => {},
    () => {},
  )
  localQueues.set(name, settled)
  void settled.then(() => {
    if (localQueues.get(name) === settled) {
      localQueues.delete(name)
    }
  })
  return result
}

/**
 * Copies plain text to the system clipboard via the Async Clipboard API.
 * Returns `false` safely when the clipboard API is unavailable or denied.
 */
export async function copyText(text: string): Promise<boolean> {
  if (typeof globalThis.navigator?.clipboard?.writeText !== 'function') return false
  try {
    await globalThis.navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/**
 * Triggers a client-side file download for an already-created `blob:` object URL,
 * sanitizing path separators and control line breaks from the filename.
 */
export function downloadObjectUrl(filename: string, url: string): boolean {
  if (!globalThis.document || !url.startsWith('blob:')) return false
  let link: HTMLAnchorElement | undefined
  try {
    link = globalThis.document.createElement('a')
    link.href = url
    link.download = filename.replace(/[/\\\r\n]/g, '_')
    globalThis.document.body.append(link)
    link.click()
    return true
  } catch {
    return false
  } finally {
    link?.remove()
  }
}

/**
 * Creates a temporary object URL for a `Blob`, triggers a download, and revokes the URL
 * after 1000ms (or immediately on failure).
 */
export function downloadBlob(filename: string, blob: Blob): boolean {
  if (!globalThis.document || typeof globalThis.URL?.createObjectURL !== 'function') return false
  let url: string | undefined
  try {
    url = globalThis.URL.createObjectURL(blob)
    if (!downloadObjectUrl(filename, url)) {
      globalThis.URL.revokeObjectURL(url)
      return false
    }
    const exportedUrl = url
    globalThis.setTimeout(() => {
      globalThis.URL.revokeObjectURL(exportedUrl)
    }, 1000)
    return true
  } catch {
    if (url) globalThis.URL.revokeObjectURL(url)
    return false
  }
}

/**
 * Exports UTF-8 text as a downloadable file via `downloadBlob`.
 */
export function downloadText(filename: string, text: string): boolean {
  return downloadBlob(filename, new Blob([text], { type: 'text/plain;charset=utf-8' }))
}

interface FullscreenDocument extends Document {
  readonly webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
}

interface FullscreenElement extends Element {
  webkitRequestFullscreen?: () => Promise<void> | void
}

function resolveFullscreenDocument(el?: Element | null, doc?: Document): FullscreenDocument | undefined {
  if (doc) return doc as FullscreenDocument
  if (el?.ownerDocument) return el.ownerDocument as FullscreenDocument
  if (typeof globalThis.document !== 'undefined') return globalThis.document as FullscreenDocument
  return undefined
}

/**
 * Reports whether the document (or a specific element when `el` is provided) is currently in fullscreen mode.
 * Returns `false` safely when `el` is `null` or the Fullscreen API is unavailable.
 */
export function isFullscreen(el?: Element | null, doc?: Document): boolean {
  if (el === null) return false
  const targetDoc = resolveFullscreenDocument(el, doc)
  if (!targetDoc) return false
  const active = targetDoc.fullscreenElement ?? targetDoc.webkitFullscreenElement ?? null
  if (!active) return false
  return el === undefined ? true : active === el
}

/**
 * Requests fullscreen mode for `el` (with Safari `webkitRequestFullscreen` fallback).
 * Returns `true` on success, or `false` safely if unsupported, nullish, or rejected.
 */
export async function enterFullscreen(el: Element | null | undefined): Promise<boolean> {
  if (!el) return false
  const target = el as FullscreenElement
  try {
    if (typeof target.requestFullscreen === 'function') {
      await target.requestFullscreen()
      return true
    }
    if (typeof target.webkitRequestFullscreen === 'function') {
      await target.webkitRequestFullscreen()
      return true
    }
    return false
  } catch {
    return false
  }
}

/**
 * Exits fullscreen mode on `doc` (defaults to `document`, with `webkitExitFullscreen` fallback).
 * Returns `true` when fullscreen exit resolves, or `false` when inactive, unsupported, or rejected.
 */
export async function exitFullscreen(doc?: Document): Promise<boolean> {
  const targetDoc = resolveFullscreenDocument(undefined, doc)
  if (!targetDoc) return false
  const hasStateProp = 'fullscreenElement' in targetDoc || 'webkitFullscreenElement' in targetDoc
  const active = targetDoc.fullscreenElement ?? targetDoc.webkitFullscreenElement ?? null
  if (hasStateProp && !active) return false
  try {
    if (typeof targetDoc.exitFullscreen === 'function') {
      await targetDoc.exitFullscreen()
      return true
    }
    if (typeof targetDoc.webkitExitFullscreen === 'function') {
      await targetDoc.webkitExitFullscreen()
      return true
    }
    return false
  } catch {
    return false
  }
}

export interface LocalFontEntry {
  readonly family?: string | null
  readonly fullName?: string | null
  readonly postscriptName?: string | null
  readonly style?: string | null
}

export type LocalFontTarget = Readonly<{
  isSecureContext?: boolean
  queryLocalFonts?: () => Promise<readonly LocalFontEntry[]>
}>

export type LocalFontAvailability = 'available' | 'unsupported' | 'insecure'

export type LocalFontReadResult =
  | Readonly<{ status: 'ok'; families: readonly string[] }>
  | Readonly<{ status: 'unsupported' }>
  | Readonly<{ status: 'insecure' }>
  | Readonly<{ status: 'denied' }>
  | Readonly<{ status: 'empty' }>
  | Readonly<{ status: 'failed'; reason?: string }>

/**
 * Normalizes a local font family name by trimming, collapsing internal whitespace,
 * and stripping matching surrounding single or double quotes.
 */
export function normalizeLocalFontFamily(family: string): string {
  let value = family.trim().replace(/\s+/g, ' ')
  while (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim().replace(/\s+/g, ' ')
  }
  return value
}

/**
 * Reports whether the Local Font Access API (`queryLocalFonts`) is available in the current context.
 */
export function localFontAvailability(target: LocalFontTarget = globalThis as LocalFontTarget): LocalFontAvailability {
  if (typeof target.queryLocalFonts !== 'function') return 'unsupported'
  if (target.isSecureContext === false) return 'insecure'
  return 'available'
}

function isLocalFontPermissionDenied(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const name = 'name' in error ? String((error as { name?: unknown }).name ?? '') : ''
  return name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError'
}

/**
 * User-triggered adapter for the browser Local Font Access API (`queryLocalFonts`).
 * Deduplicates and sorts normalized font family names and classifies unsupported,
 * insecure, permission-denied, empty, and runtime error states cleanly.
 */
export async function readLocalFontFamilies(
  target: LocalFontTarget = globalThis as LocalFontTarget,
): Promise<LocalFontReadResult> {
  const availability = localFontAvailability(target)
  if (availability !== 'available') {
    return { status: availability }
  }
  try {
    const entries = await target.queryLocalFonts!()
    const unique = new Set<string>()
    for (const entry of entries ?? []) {
      const normalized = normalizeLocalFontFamily(entry?.family ?? '')
      if (normalized.length > 0) {
        unique.add(normalized)
      }
    }
    if (unique.size === 0) {
      return { status: 'empty' }
    }
    const families = Array.from(unique).sort((a, b) => a.localeCompare(b))
    return { status: 'ok', families }
  } catch (cause) {
    if (isLocalFontPermissionDenied(cause)) {
      return { status: 'denied' }
    }
    const reason = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : undefined
    return reason ? { status: 'failed', reason } : { status: 'failed' }
  }
}
