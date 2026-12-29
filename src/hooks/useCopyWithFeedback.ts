import { useCallback, useEffect, useRef, useState } from 'react'

export const DEFAULT_COPY_FEEDBACK_MS = 1800

export interface UseCopyWithFeedbackOptions {
  /** Duration (ms) that `copiedKey` remains active before resetting to `null`. Defaults to 1800. */
  timeoutMs?: number
  onSuccess?: (text: string) => void
  onError?: (err: unknown) => void
}

export interface UseCopyWithFeedbackResult {
  copiedKey: string | null
  copy: (key: string, text: string) => Promise<boolean>
  reset: () => void
}

async function writeClipboardText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text)
    return
  }

  if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    textarea.style.pointerEvents = 'none'
    document.body.appendChild(textarea)
    try {
      textarea.select()
      const ok = document.execCommand('copy')
      if (!ok) throw new Error('Copy command failed')
      return
    } finally {
      document.body.removeChild(textarea)
    }
  }

  throw new Error('Clipboard API is unavailable')
}

export function useCopyWithFeedback(options: UseCopyWithFeedbackOptions = {}): UseCopyWithFeedbackResult {
  const timeoutMs = Math.max(0, options.timeoutMs ?? DEFAULT_COPY_FEEDBACK_MS)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  const onSuccessRef = useRef(options.onSuccess)
  const onErrorRef = useRef(options.onError)

  useEffect(() => {
    onSuccessRef.current = options.onSuccess
    onErrorRef.current = options.onError
  }, [options.onSuccess, options.onError])

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const reset = useCallback(() => {
    clearTimer()
    setCopiedKey(null)
  }, [clearTimer])

  const copy = useCallback(
    async (key: string, text: string): Promise<boolean> => {
      clearTimer()
      try {
        await writeClipboardText(text)
        if (!mountedRef.current) return true
        setCopiedKey(key)
        onSuccessRef.current?.(text)
        if (timeoutMs > 0) {
          timerRef.current = setTimeout(() => {
            timerRef.current = null
            if (mountedRef.current) setCopiedKey(null)
          }, timeoutMs)
        }
        return true
      } catch (err) {
        if (mountedRef.current) {
          setCopiedKey(null)
          onErrorRef.current?.(err)
        }
        return false
      }
    },
    [clearTimer, timeoutMs],
  )

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearTimer()
    }
  }, [clearTimer])

  return { copiedKey, copy, reset }
}
