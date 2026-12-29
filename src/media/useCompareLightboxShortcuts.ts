import { useEffect, useRef } from 'react'
import { isEditableTarget } from '../platform/shortcuts/keys.js'
import { useOptionalShortcutRuntime } from '../platform/shortcuts/react.js'
import type { MediaCompareKind } from './compareLightboxHelpers.js'

export interface UseCompareLightboxShortcutsOptions {
  open: boolean
  kind: MediaCompareKind
  scopeId: string
  flickerLabel: string
  prevFrameLabel: string
  nextFrameLabel: string
  setFlickerBefore: (value: boolean) => void
  onStepVideo: (direction: -1 | 1) => void
}

/**
 * Registers lightbox shortcuts (`c` hold-to-flicker for images, `ArrowLeft`/`ArrowRight`
 * frame-stepping for video) on `ShortcutRuntime` when mounted, with a standalone window
 * listener fallback when no `ShortcutProvider` is present.
 */
export function useCompareLightboxShortcuts({
  open,
  kind,
  scopeId,
  flickerLabel,
  prevFrameLabel,
  nextFrameLabel,
  setFlickerBefore,
  onStepVideo,
}: UseCompareLightboxShortcutsOptions) {
  const shortcutRuntime = useOptionalShortcutRuntime()
  const stepVideoRef = useRef(onStepVideo)
  stepVideoRef.current = onStepVideo

  useEffect(() => {
    if (!open) {
      setFlickerBefore(false)
      return
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'c') setFlickerBefore(false)
    }
    const onBlur = () => setFlickerBefore(false)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)

    let disposeRuntime: (() => void) | undefined
    let onFallbackKeyDown: ((e: KeyboardEvent) => void) | undefined

    if (shortcutRuntime) {
      const commands =
        kind === 'image'
          ? [
              {
                id: `compare-lightbox.flicker.${scopeId}`,
                label: flickerLabel,
                execute: () => setFlickerBefore(true),
              },
            ]
          : kind === 'video'
            ? [
                {
                  id: `compare-lightbox.prev-frame.${scopeId}`,
                  label: prevFrameLabel,
                  execute: () => stepVideoRef.current(-1),
                },
                {
                  id: `compare-lightbox.next-frame.${scopeId}`,
                  label: nextFrameLabel,
                  execute: () => stepVideoRef.current(1),
                },
              ]
            : []
      const bindings =
        kind === 'image'
          ? [{ command: `compare-lightbox.flicker.${scopeId}`, keys: ['c'], category: 'action' as const }]
          : kind === 'video'
            ? [
                {
                  command: `compare-lightbox.prev-frame.${scopeId}`,
                  keys: ['ArrowLeft'],
                  category: 'navigation' as const,
                },
                {
                  command: `compare-lightbox.next-frame.${scopeId}`,
                  keys: ['ArrowRight'],
                  category: 'navigation' as const,
                },
              ]
            : []
      if (commands.length > 0) {
        disposeRuntime = shortcutRuntime.register(
          { id: `compare-lightbox-scope-${scopeId}`, kind: 'overlay', active: () => true },
          commands,
          bindings,
        )
      }
    } else if (kind === 'image') {
      onFallbackKeyDown = (e: KeyboardEvent) => {
        if (
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          e.key.toLowerCase() === 'c' &&
          !e.repeat &&
          !isEditableTarget(e.target)
        ) {
          setFlickerBefore(true)
        }
      }
      window.addEventListener('keydown', onFallbackKeyDown)
    } else if (kind === 'video') {
      onFallbackKeyDown = (e: KeyboardEvent) => {
        if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          stepVideoRef.current(e.key === 'ArrowLeft' ? -1 : 1)
        }
      }
      window.addEventListener('keydown', onFallbackKeyDown)
    }

    return () => {
      disposeRuntime?.()
      if (onFallbackKeyDown) window.removeEventListener('keydown', onFallbackKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [open, kind, shortcutRuntime, scopeId, flickerLabel, prevFrameLabel, nextFrameLabel, setFlickerBefore])
}
