import { useSyncExternalStore } from 'react'
import {
  DEFAULT_DARK_ACCENT,
  DEFAULT_LIGHT_ACCENT,
  deriveThemePalette,
  normalizeHexColor,
  type DerivedThemePalette,
  type DeriveThemePaletteOptions,
} from './derivePalette.js'

const STORAGE_SCHEMA_VERSION = 2
const DEFAULT_MAX_UNDO_DEPTH = 20

export type PersonalizationSurfaceDepth = 'flat' | 'soft' | 'elevated'

export interface PersonalizationImportResult {
  readonly ok: boolean
  readonly error?: string
}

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
  readonly surfaceDepth?: PersonalizationSurfaceDepth
  readonly tokens?: Readonly<Record<string, string>>
}

export interface PersonalizationState<TId extends string = string> {
  readonly presetId: TId
  readonly customLightAccent: string | null
  readonly customDarkAccent: string | null
  readonly surfaceDepth?: PersonalizationSurfaceDepth
  readonly customTokens: Readonly<Record<string, string>>
}

export interface PersonalizationPatch<TId extends string = string> {
  readonly presetId?: TId
  readonly customLightAccent?: string | null
  readonly customDarkAccent?: string | null
  readonly surfaceDepth?: PersonalizationSurfaceDepth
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
  /** Applies a preset in full-style mode (materializing its presetId, surfaceDepth, and tokens). */
  setPreset(presetId: TId): void
  /** Applies only the preset's accent colors while preserving current surfaceDepth and custom tokens. */
  applyColorOnly(presetId: TId): void
  setCustomAccent(mode: 'light' | 'dark', hex: string | null): boolean
  update(patch: PersonalizationPatch<TId>): void
  startPreview(patch: PersonalizationPatch<TId>): void
  commitPreview(): void
  cancelPreview(): void
  undo(): boolean
  reset(): void
  exportConfig(): string
  importConfig(rawJson: string): PersonalizationImportResult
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

function sanitizeSurfaceDepth(
  value: unknown,
  fallback: PersonalizationSurfaceDepth = 'soft',
): PersonalizationSurfaceDepth {
  if (value === 'flat' || value === 'soft' || value === 'elevated') return value
  return fallback
}

function statesEqual<TId extends string>(a: PersonalizationState<TId>, b: PersonalizationState<TId>): boolean {
  if (
    a.presetId !== b.presetId ||
    a.customLightAccent !== b.customLightAccent ||
    a.customDarkAccent !== b.customDarkAccent ||
    a.surfaceDepth !== b.surfaceDepth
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
    surfaceDepth: fallbackPreset.surfaceDepth ?? 'soft',
    customTokens: fallbackPreset.tokens ? { ...fallbackPreset.tokens } : {},
  }

  const storageKey = options.storageKey ?? 'gkit.personalization.v1'
  const storage = options.storage === undefined ? getDefaultStorage() : options.storage
  const maxUndoDepth = Math.max(1, options.maxUndoDepth ?? DEFAULT_MAX_UNDO_DEPTH)

  let storageFailed = false
  let committedState: PersonalizationState<TId> = defaultState
  let previewState: PersonalizationState<TId> | null = null
  const undoStack: PersonalizationState<TId>[] = []
  const listeners = new Set<() => void>()

  function parseEnvelope(raw: string): PersonalizationState<TId> | null {
    const parsed = JSON.parse(raw) as Partial<StoredEnvelope<TId>>
    if (!parsed || (parsed.version !== 1 && parsed.version !== STORAGE_SCHEMA_VERSION) || !parsed.state) {
      return null
    }
    const candidatePreset =
      typeof parsed.state.presetId === 'string' && presetMap.has(parsed.state.presetId as TId)
        ? (parsed.state.presetId as TId)
        : defaultState.presetId
    return {
      presetId: candidatePreset,
      customLightAccent: sanitizeOptionalHex(parsed.state.customLightAccent),
      customDarkAccent: sanitizeOptionalHex(parsed.state.customDarkAccent),
      surfaceDepth: sanitizeSurfaceDepth(parsed.state.surfaceDepth, defaultState.surfaceDepth),
      customTokens: sanitizeTokens(parsed.state.customTokens),
    }
  }

  if (storage) {
    try {
      const raw = storage.getItem(storageKey)
      if (raw) {
        const migrated = parseEnvelope(raw)
        if (migrated) committedState = migrated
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
    const nextDepth =
      patch.surfaceDepth === undefined ? base.surfaceDepth : sanitizeSurfaceDepth(patch.surfaceDepth, base.surfaceDepth)

    return {
      presetId: nextPresetId,
      customLightAccent: nextLight,
      customDarkAccent: nextDark,
      surfaceDepth: nextDepth,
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
      const preset = presetMap.get(presetId)
      if (!preset) return
      commitState({
        presetId,
        customLightAccent: null,
        customDarkAccent: null,
        surfaceDepth: preset.surfaceDepth ?? defaultState.surfaceDepth,
        customTokens: preset.tokens ? { ...preset.tokens } : {},
      })
    },
    applyColorOnly(presetId) {
      const preset = presetMap.get(presetId)
      if (!preset) return
      commitState({
        ...committedState,
        presetId,
        customLightAccent: null,
        customDarkAccent: null,
      })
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
    exportConfig() {
      const payload: StoredEnvelope<TId> = { version: STORAGE_SCHEMA_VERSION, state: committedState }
      return JSON.stringify(payload, null, 2)
    },
    importConfig(rawJson) {
      try {
        const imported = parseEnvelope(rawJson)
        if (!imported) {
          return { ok: false, error: 'Unsupported personalization schema version or missing state.' }
        }
        commitState(imported)
        return { ok: true }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Invalid personalization JSON.' }
      }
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
