import { useSyncExternalStore } from 'react'
import {
  DEFAULT_DARK_ACCENT,
  DEFAULT_LIGHT_ACCENT,
  deriveThemePalette,
  normalizeHexColor,
  type DerivedThemePalette,
  type DeriveThemePaletteOptions,
} from './derivePalette.js'

const STORAGE_SCHEMA_VERSION = 1
const DEFAULT_MAX_UNDO_DEPTH = 20

export interface PersonalizationStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

export interface PersonalizationPreset<TId extends string = string> {
  readonly id: TId
  readonly label: string
  readonly lightAccent: string
  readonly darkAccent: string
  readonly tokens?: Readonly<Record<string, string>>
}

export interface PersonalizationState<TId extends string = string> {
  readonly presetId: TId
  readonly customLightAccent: string | null
  readonly customDarkAccent: string | null
  readonly customTokens: Readonly<Record<string, string>>
}

export interface PersonalizationPatch<TId extends string = string> {
  readonly presetId?: TId
  readonly customLightAccent?: string | null
  readonly customDarkAccent?: string | null
  readonly customTokens?: Readonly<Record<string, string>>
}

export interface PersonalizationSnapshot<TId extends string = string> {
  /** Committed (persisted) personalization state. */
  readonly state: PersonalizationState<TId>
  /** Active effective state: equals preview draft while previewing, otherwise `state`. */
  readonly effectiveState: PersonalizationState<TId>
  readonly previewing: boolean
  readonly canUndo: boolean
  readonly storageFailed: boolean
}

export interface PersonalizationControllerOptions<TId extends string = string> {
  readonly presets: readonly PersonalizationPreset<TId>[]
  readonly defaultPresetId?: TId
  readonly storageKey?: string
  readonly storage?: PersonalizationStorage | null
  readonly maxUndoDepth?: number
}

export interface PersonalizationController<TId extends string = string> {
  getSnapshot(): PersonalizationSnapshot<TId>
  subscribe(listener: () => void): () => void
  setPreset(presetId: TId): void
  setCustomAccent(mode: 'light' | 'dark', hex: string | null): boolean
  update(patch: PersonalizationPatch<TId>): void
  startPreview(patch: PersonalizationPatch<TId>): void
  commitPreview(): void
  cancelPreview(): void
  undo(): boolean
  reset(): void
  resolvePalette(mode: 'light' | 'dark', options?: DeriveThemePaletteOptions): DerivedThemePalette
}

interface StoredEnvelope<TId extends string> {
  readonly version: number
  readonly state: PersonalizationState<TId>
}

function getDefaultStorage(): PersonalizationStorage | null {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage
    }
  } catch {
    return null
  }
  return null
}

function sanitizeOptionalHex(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return normalizeHexColor(value)
}

function sanitizeTokens(value: unknown): Readonly<Record<string, string>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'string' && k.trim().length > 0) {
      out[k] = v
    }
  }
  return out
}

function statesEqual<TId extends string>(a: PersonalizationState<TId>, b: PersonalizationState<TId>): boolean {
  if (
    a.presetId !== b.presetId ||
    a.customLightAccent !== b.customLightAccent ||
    a.customDarkAccent !== b.customDarkAccent
  ) {
    return false
  }
  const keysA = Object.keys(a.customTokens)
  const keysB = Object.keys(b.customTokens)
  if (keysA.length !== keysB.length) return false
  return keysA.every((key) => a.customTokens[key] === b.customTokens[key])
}

/**
 * Creates a framework-agnostic personalization controller supporting versioned single-JSON storage,
 * isolated live preview (`startPreview`/`commitPreview`/`cancelPreview`), undo history,
 * preset switching, custom light/dark accents, and graceful `storageFailed` degradation.
 */
export function createPersonalizationController<TId extends string = string>(
  options: PersonalizationControllerOptions<TId>,
): PersonalizationController<TId> {
  if (options.presets.length === 0) {
    throw new Error('createPersonalizationController requires at least one preset')
  }

  const presetMap = new Map<TId, PersonalizationPreset<TId>>()
  for (const preset of options.presets) {
    presetMap.set(preset.id, preset)
  }

  const fallbackPreset =
    (options.defaultPresetId ? presetMap.get(options.defaultPresetId) : undefined) ?? options.presets[0]!
  const defaultState: PersonalizationState<TId> = {
    presetId: fallbackPreset.id,
    customLightAccent: null,
    customDarkAccent: null,
    customTokens: {},
  }

  const storageKey = options.storageKey ?? 'gkit.personalization.v1'
  const storage = options.storage === undefined ? getDefaultStorage() : options.storage
  const maxUndoDepth = Math.max(1, options.maxUndoDepth ?? DEFAULT_MAX_UNDO_DEPTH)

  let storageFailed = false
  let committedState: PersonalizationState<TId> = defaultState
  let previewState: PersonalizationState<TId> | null = null
  const undoStack: PersonalizationState<TId>[] = []
  const listeners = new Set<() => void>()

  if (storage) {
    try {
      const raw = storage.getItem(storageKey)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredEnvelope<TId>>
        if (parsed && parsed.version === STORAGE_SCHEMA_VERSION && parsed.state) {
          const candidatePreset =
            typeof parsed.state.presetId === 'string' && presetMap.has(parsed.state.presetId as TId)
              ? (parsed.state.presetId as TId)
              : defaultState.presetId
          committedState = {
            presetId: candidatePreset,
            customLightAccent: sanitizeOptionalHex(parsed.state.customLightAccent),
            customDarkAccent: sanitizeOptionalHex(parsed.state.customDarkAccent),
            customTokens: sanitizeTokens(parsed.state.customTokens),
          }
        }
      }
    } catch {
      storageFailed = true
    }
  }

  let snapshot: PersonalizationSnapshot<TId> = {
    state: committedState,
    effectiveState: committedState,
    previewing: false,
    canUndo: false,
    storageFailed,
  }

  function rebuildSnapshot(): void {
    snapshot = {
      state: committedState,
      effectiveState: previewState ?? committedState,
      previewing: previewState !== null,
      canUndo: undoStack.length > 0,
      storageFailed,
    }
  }

  function notify(): void {
    rebuildSnapshot()
    for (const listener of listeners) {
      listener()
    }
  }

  function persist(next: PersonalizationState<TId>): void {
    if (!storage) return
    try {
      const payload: StoredEnvelope<TId> = { version: STORAGE_SCHEMA_VERSION, state: next }
      storage.setItem(storageKey, JSON.stringify(payload))
      storageFailed = false
    } catch {
      storageFailed = true
    }
  }

  function applyPatch(base: PersonalizationState<TId>, patch: PersonalizationPatch<TId>): PersonalizationState<TId> {
    const nextPresetId = patch.presetId !== undefined && presetMap.has(patch.presetId) ? patch.presetId : base.presetId
    const nextLight =
      patch.customLightAccent === undefined
        ? base.customLightAccent
        : patch.customLightAccent === null
          ? null
          : (normalizeHexColor(patch.customLightAccent) ?? base.customLightAccent)
    const nextDark =
      patch.customDarkAccent === undefined
        ? base.customDarkAccent
        : patch.customDarkAccent === null
          ? null
          : (normalizeHexColor(patch.customDarkAccent) ?? base.customDarkAccent)
    const nextTokens =
      patch.customTokens === undefined ? base.customTokens : { ...base.customTokens, ...patch.customTokens }

    return {
      presetId: nextPresetId,
      customLightAccent: nextLight,
      customDarkAccent: nextDark,
      customTokens: nextTokens,
    }
  }

  function commitState(next: PersonalizationState<TId>): void {
    if (statesEqual(committedState, next)) {
      if (previewState !== null) {
        previewState = null
        notify()
      }
      return
    }
    undoStack.push(committedState)
    if (undoStack.length > maxUndoDepth) {
      undoStack.shift()
    }
    committedState = next
    previewState = null
    persist(committedState)
    notify()
  }

  return {
    getSnapshot() {
      return snapshot
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setPreset(presetId) {
      if (!presetMap.has(presetId)) return
      commitState({ ...committedState, presetId })
    },
    setCustomAccent(mode, hex) {
      if (hex !== null && normalizeHexColor(hex) === null) {
        return false
      }
      const normalized = hex === null ? null : normalizeHexColor(hex)
      commitState(
        mode === 'light'
          ? { ...committedState, customLightAccent: normalized }
          : { ...committedState, customDarkAccent: normalized },
      )
      return true
    },
    update(patch) {
      commitState(applyPatch(committedState, patch))
    },
    startPreview(patch) {
      const base = previewState ?? committedState
      previewState = applyPatch(base, patch)
      notify()
    },
    commitPreview() {
      if (!previewState) return
      commitState(previewState)
    },
    cancelPreview() {
      if (!previewState) return
      previewState = null
      notify()
    },
    undo() {
      const previous = undoStack.pop()
      if (!previous) return false
      committedState = previous
      previewState = null
      persist(committedState)
      notify()
      return true
    },
    reset() {
      commitState(defaultState)
    },
    resolvePalette(mode, paletteOptions) {
      const active = snapshot.effectiveState
      const preset = presetMap.get(active.presetId) ?? fallbackPreset
      const accent =
        mode === 'dark'
          ? (active.customDarkAccent ?? preset.darkAccent ?? DEFAULT_DARK_ACCENT)
          : (active.customLightAccent ?? preset.lightAccent ?? DEFAULT_LIGHT_ACCENT)
      return deriveThemePalette(accent, mode, paletteOptions)
    },
  }
}

/**
 * React 19 hook subscribing to a `PersonalizationController` via `useSyncExternalStore`.
 */
export function usePersonalizationController<TId extends string = string>(
  controller: PersonalizationController<TId>,
): PersonalizationSnapshot<TId> {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
}
