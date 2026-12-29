import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export type UploadQueueItemStatus = 'queued' | 'uploading' | 'ready' | 'failed'

export interface UploadQueueItem<TResult = unknown> {
  id: string
  file: File
  status: UploadQueueItemStatus
  progress: number
  result?: TResult
  error?: unknown
}

export interface UploadQueueTaskContext {
  signal: AbortSignal
  setProgress: (percent: number) => void
}

export interface UseUploadQueueOptions<TResult = unknown> {
  upload: (file: File, context: UploadQueueTaskContext) => Promise<TResult>
  /** Maximum number of concurrent uploads. Defaults to `2`. */
  concurrency?: number
  onComplete?: (item: UploadQueueItem<TResult>) => void
  onError?: (item: UploadQueueItem<TResult>, error: unknown) => void
}

export interface UseUploadQueueResult<TResult = unknown> {
  items: readonly UploadQueueItem<TResult>[]
  enqueue: (files: readonly File[] | FileList) => readonly UploadQueueItem<TResult>[]
  retry: (id: string) => void
  remove: (id: string) => void
  cancel: (id: string) => void
  clearCompleted: () => void
  pendingCount: number
  failedCount: number
}

function createQueueItemId(counter: number): string {
  return `upload-${Date.now().toString(36)}-${counter}`
}

/**
 * Concurrency-limited file upload queue hook with `AbortController` cancellation,
 * per-item progress updates, retry, removal, and completed-item cleanup.
 */
export function useUploadQueue<TResult = unknown>({
  upload,
  concurrency = 2,
  onComplete,
  onError,
}: UseUploadQueueOptions<TResult>): UseUploadQueueResult<TResult> {
  const [items, setItems] = useState<UploadQueueItem<TResult>[]>([])

  const itemsRef = useRef<UploadQueueItem<TResult>[]>([])
  const controllersRef = useRef<Map<string, AbortController>>(new Map())
  const uploadRef = useRef(upload)
  const onCompleteRef = useRef(onComplete)
  const onErrorRef = useRef(onError)
  const counterRef = useRef(0)
  const mountedRef = useRef(true)
  const concurrencyRef = useRef(Math.max(1, Math.floor(concurrency)))

  uploadRef.current = upload
  onCompleteRef.current = onComplete
  onErrorRef.current = onError
  concurrencyRef.current = Math.max(1, Math.floor(concurrency))

  const commitItems = useCallback((updater: (prev: UploadQueueItem<TResult>[]) => UploadQueueItem<TResult>[]) => {
    const next = updater(itemsRef.current)
    itemsRef.current = next
    if (mountedRef.current) {
      setItems(next)
    }
    return next
  }, [])

  const pump = useCallback(() => {
    if (!mountedRef.current) return

    const maxConcurrent = concurrencyRef.current
    while (controllersRef.current.size < maxConcurrent) {
      const nextQueued = itemsRef.current.find(
        (item) => item.status === 'queued' && !controllersRef.current.has(item.id),
      )
      if (!nextQueued) break

      const controller = new AbortController()
      controllersRef.current.set(nextQueued.id, controller)

      commitItems((prev) =>
        prev.map((entry) =>
          entry.id === nextQueued.id ? { ...entry, status: 'uploading', progress: 0, error: undefined } : entry,
        ),
      )

      const itemId = nextQueued.id
      const file = nextQueued.file

      const setProgress = (percent: number) => {
        if (!mountedRef.current || controller.signal.aborted) return
        const clamped = Math.min(100, Math.max(0, Math.round(percent)))
        commitItems((prev) =>
          prev.map((entry) =>
            entry.id === itemId && entry.status === 'uploading' ? { ...entry, progress: clamped } : entry,
          ),
        )
      }

      let taskPromise: Promise<TResult>
      try {
        taskPromise = Promise.resolve(uploadRef.current(file, { signal: controller.signal, setProgress }))
      } catch (error) {
        taskPromise = Promise.reject(error)
      }

      void taskPromise
        .then((result) => {
          controllersRef.current.delete(itemId)
          if (!mountedRef.current || controller.signal.aborted) {
            pump()
            return
          }
          let finished: UploadQueueItem<TResult> | undefined
          commitItems((prev) =>
            prev.map((entry) => {
              if (entry.id !== itemId) return entry
              finished = { ...entry, status: 'ready', progress: 100, result, error: undefined }
              return finished
            }),
          )
          if (finished) onCompleteRef.current?.(finished)
          pump()
        })
        .catch((error: unknown) => {
          controllersRef.current.delete(itemId)
          if (!mountedRef.current) return
          if (controller.signal.aborted) {
            pump()
            return
          }
          const stillPresent = itemsRef.current.some((entry) => entry.id === itemId)
          if (!stillPresent) {
            pump()
            return
          }
          let failed: UploadQueueItem<TResult> | undefined
          commitItems((prev) =>
            prev.map((entry) => {
              if (entry.id !== itemId) return entry
              failed = { ...entry, status: 'failed', error }
              return failed
            }),
          )
          if (failed) onErrorRef.current?.(failed, error)
          pump()
        })
    }
  }, [commitItems])

  useEffect(() => {
    mountedRef.current = true
    const controllers = controllersRef.current
    return () => {
      mountedRef.current = false
      for (const controller of controllers.values()) {
        controller.abort()
      }
      controllers.clear()
    }
  }, [])

  useEffect(() => {
    pump()
  }, [concurrency, pump])

  const enqueue = useCallback(
    (incoming: readonly File[] | FileList): readonly UploadQueueItem<TResult>[] => {
      const list = Array.from(incoming)
      if (list.length === 0) return []
      const created: UploadQueueItem<TResult>[] = list.map((file) => {
        counterRef.current += 1
        return {
          id: createQueueItemId(counterRef.current),
          file,
          status: 'queued',
          progress: 0,
        }
      })
      commitItems((prev) => [...prev, ...created])
      pump()
      return created
    },
    [commitItems, pump],
  )

  const retry = useCallback(
    (id: string) => {
      const existing = itemsRef.current.find((item) => item.id === id)
      if (!existing || existing.status !== 'failed') return
      commitItems((prev) =>
        prev.map((entry) => (entry.id === id ? { ...entry, status: 'queued', progress: 0, error: undefined } : entry)),
      )
      pump()
    },
    [commitItems, pump],
  )

  const cancel = useCallback(
    (id: string) => {
      const controller = controllersRef.current.get(id)
      if (controller) {
        controllersRef.current.delete(id)
        controller.abort()
      }
      commitItems((prev) =>
        prev.map((entry) =>
          entry.id === id && (entry.status === 'queued' || entry.status === 'uploading')
            ? { ...entry, status: 'failed', error: new DOMException('Upload cancelled', 'AbortError') }
            : entry,
        ),
      )
      pump()
    },
    [commitItems, pump],
  )

  const remove = useCallback(
    (id: string) => {
      const controller = controllersRef.current.get(id)
      if (controller) {
        controllersRef.current.delete(id)
        controller.abort()
      }
      commitItems((prev) => prev.filter((entry) => entry.id !== id))
      pump()
    },
    [commitItems, pump],
  )

  const clearCompleted = useCallback(() => {
    commitItems((prev) => prev.filter((entry) => entry.status !== 'ready'))
  }, [commitItems])

  const { pendingCount, failedCount } = useMemo(() => {
    let pending = 0
    let failed = 0
    for (const item of items) {
      if (item.status === 'queued' || item.status === 'uploading') pending += 1
      else if (item.status === 'failed') failed += 1
    }
    return { pendingCount: pending, failedCount: failed }
  }, [items])

  return {
    items,
    enqueue,
    retry,
    remove,
    cancel,
    clearCompleted,
    pendingCount,
    failedCount,
  }
}
