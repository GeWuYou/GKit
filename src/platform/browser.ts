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
