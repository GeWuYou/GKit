import type { ParsedBinding, ParsedChord, ShortcutPlatform } from './types.js'

const SHIFTED_SYMBOLS = new Set([
  '?',
  '!',
  '@',
  '#',
  '$',
  '%',
  '^',
  '&',
  '*',
  '(',
  ')',
  '_',
  '+',
  '{',
  '}',
  '|',
  ':',
  '"',
  '<',
  '>',
  '~',
])

const KEY_ALIASES: Record<string, string> = {
  esc: 'escape',
  escape: 'escape',
  enter: 'enter',
  return: 'enter',
  space: ' ',
  spacebar: ' ',
  tab: 'tab',
  backspace: 'backspace',
  del: 'delete',
  delete: 'delete',
  up: 'arrowup',
  arrowup: 'arrowup',
  down: 'arrowdown',
  arrowdown: 'arrowdown',
  left: 'arrowleft',
  arrowleft: 'arrowleft',
  right: 'arrowright',
  arrowright: 'arrowright',
  home: 'home',
  end: 'end',
  pageup: 'pageup',
  pagedown: 'pagedown',
  plus: '+',
  minus: '-',
}

const ARIA_KEY_NAMES: Record<string, string> = {
  escape: 'Escape',
  enter: 'Enter',
  ' ': 'Space',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Delete',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
}

const DISPLAY_KEY_NAMES_MAC: Record<string, string> = {
  escape: 'Esc',
  enter: '↵',
  ' ': 'Space',
  tab: '⇥',
  backspace: '⌫',
  delete: '⌦',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  home: 'Home',
  end: 'End',
  pageup: 'PgUp',
  pagedown: 'PgDn',
}

const DISPLAY_KEY_NAMES_DEFAULT: Record<string, string> = {
  escape: 'Esc',
  enter: 'Enter',
  ' ': 'Space',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Del',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  home: 'Home',
  end: 'End',
  pageup: 'PgUp',
  pagedown: 'PgDn',
}

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    platform?: string
  }
}

export function shortcutPlatform(): ShortcutPlatform {
  if (typeof navigator === 'undefined') {
    return 'linux'
  }

  const nav = navigator as NavigatorWithUAData
  const raw = (nav.userAgentData?.platform ?? nav.platform ?? nav.userAgent ?? '').toLowerCase()
  if (/mac|iphone|ipad|ipod/.test(raw)) {
    return 'mac'
  }
  if (/win/.test(raw)) {
    return 'windows'
  }
  return 'linux'
}

function normalizeKeyToken(rawKey: string): string {
  if (rawKey === ' ') return ' '
  const lowered = rawKey.toLowerCase()
  if (KEY_ALIASES[lowered] !== undefined) {
    return KEY_ALIASES[lowered]
  }
  if (/^f([1-9]|1[0-2])$/.test(lowered)) {
    return lowered
  }
  if (rawKey.length === 1 && /^[A-Za-z]$/.test(rawKey)) {
    return lowered
  }
  return rawKey
}

function splitChordParts(token: string): string[] {
  if (token === '+') return ['+']
  if (token.endsWith('++')) {
    const prefix = token.slice(0, -2)
    return [...prefix.split('+').filter(Boolean), '+']
  }
  return token.split('+').filter(Boolean)
}

function parseSingleChord(token: string, platform: ShortcutPlatform): ParsedChord {
  const parts = splitChordParts(token)
  let ctrl = false
  let meta = false
  let alt = false
  let shift = false
  let hasExplicitShift = false
  let key = ''

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]
    const lowered = part.toLowerCase()
    const isLast = i === parts.length - 1

    if (!isLast || parts.length === 1) {
      if (!isLast && (lowered === 'mod' || lowered === 'cmdorctrl' || lowered === 'commandorcontrol')) {
        if (platform === 'mac') {
          meta = true
        } else {
          ctrl = true
        }
        continue
      }
      if (!isLast && (lowered === 'ctrl' || lowered === 'control')) {
        ctrl = true
        continue
      }
      if (!isLast && (lowered === 'meta' || lowered === 'cmd' || lowered === 'command' || lowered === 'super')) {
        meta = true
        continue
      }
      if (!isLast && (lowered === 'alt' || lowered === 'option' || lowered === 'opt')) {
        alt = true
        continue
      }
      if (!isLast && lowered === 'shift') {
        shift = true
        hasExplicitShift = true
        continue
      }
    }

    key = normalizeKeyToken(part)
  }

  return {
    key,
    ctrl,
    meta,
    alt,
    shift,
    hasExplicitShift,
  }
}

export function parseBinding(key: string, platform: ShortcutPlatform = shortcutPlatform()): ParsedBinding {
  const trimmed = key.trim()
  if (!trimmed) {
    return { raw: key, chords: [], isSequence: false }
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean)
  const chords = tokens.map((token) => parseSingleChord(token, platform)).filter((chord) => chord.key.length > 0)

  return {
    raw: key,
    chords,
    isSequence: chords.length > 1,
  }
}

function extractEventCodeKey(code: string | undefined): string | null {
  if (!code) return null
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3).toLowerCase()
  }
  if (/^Digit[0-9]$/.test(code)) {
    return code.slice(5)
  }
  return null
}

function normalizeEventKey(event: KeyboardEvent): string {
  if (event.key === ' ') return ' '
  const lowered = event.key.toLowerCase()
  if (KEY_ALIASES[lowered] !== undefined) {
    return KEY_ALIASES[lowered]
  }
  if (event.key.length === 1 && /^[A-Za-z]$/.test(event.key)) {
    return lowered
  }
  return event.key
}

export function matchesChord(event: KeyboardEvent, chord: ParsedChord): boolean {
  if (!chord.key) return false
  if (event.ctrlKey !== chord.ctrl) return false
  if (event.metaKey !== chord.meta) return false
  if (event.altKey !== chord.alt) return false

  if (chord.hasExplicitShift) {
    if (event.shiftKey !== chord.shift) return false
  } else if (!SHIFTED_SYMBOLS.has(chord.key)) {
    if (event.shiftKey !== chord.shift) return false
  }

  const normalizedKey = normalizeEventKey(event)
  if (normalizedKey === chord.key) {
    return true
  }

  if (event.altKey) {
    const fallbackFromCode = extractEventCodeKey(event.code)
    if (fallbackFromCode !== null && fallbackFromCode === chord.key) {
      return true
    }
  }

  return false
}

export function matchesBinding(
  event: KeyboardEvent,
  parsed: ParsedBinding | string,
  platform: ShortcutPlatform = shortcutPlatform(),
): boolean {
  const resolved = typeof parsed === 'string' ? parseBinding(parsed, platform) : parsed
  if (resolved.chords.length !== 1) {
    return false
  }
  return matchesChord(event, resolved.chords[0])
}

function formatKeyForDisplay(key: string, platform: ShortcutPlatform): string {
  const table = platform === 'mac' ? DISPLAY_KEY_NAMES_MAC : DISPLAY_KEY_NAMES_DEFAULT
  if (table[key] !== undefined) {
    return table[key]
  }
  if (/^f([1-9]|1[0-2])$/.test(key)) {
    return key.toUpperCase()
  }
  if (key.length === 1 && /^[a-z]$/.test(key)) {
    return key.toUpperCase()
  }
  return key
}

function formatChord(chord: ParsedChord, platform: ShortcutPlatform): string {
  const keyLabel = formatKeyForDisplay(chord.key, platform)

  if (platform === 'mac') {
    const mods: string[] = []
    if (chord.ctrl) mods.push('⌃')
    if (chord.alt) mods.push('⌥')
    if (chord.shift) mods.push('⇧')
    if (chord.meta) mods.push('⌘')
    return `${mods.join('')}${keyLabel}`
  }

  const parts: string[] = []
  if (chord.ctrl) parts.push('Ctrl')
  if (chord.meta) parts.push('Meta')
  if (chord.alt) parts.push('Alt')
  if (chord.shift) parts.push('Shift')
  parts.push(keyLabel)
  return parts.join('+')
}

export function formatShortcut(key: string, platform: ShortcutPlatform = shortcutPlatform()): string {
  const parsed = parseBinding(key, platform)
  if (parsed.chords.length === 0) return ''
  return parsed.chords.map((chord) => formatChord(chord, platform)).join(' ')
}

function formatAriaKey(key: string): string {
  if (ARIA_KEY_NAMES[key] !== undefined) {
    return ARIA_KEY_NAMES[key]
  }
  if (/^f([1-9]|1[0-2])$/.test(key)) {
    return key.toUpperCase()
  }
  if (key.length === 1 && /^[a-z]$/.test(key)) {
    return key.toUpperCase()
  }
  return key
}

export function ariaShortcut(key: string, platform: ShortcutPlatform = shortcutPlatform()): string {
  const parsed = parseBinding(key, platform)
  if (parsed.chords.length === 0) return ''

  return parsed.chords
    .map((chord) => {
      const parts: string[] = []
      if (chord.ctrl) parts.push('Control')
      if (chord.meta) parts.push('Meta')
      if (chord.alt) parts.push('Alt')
      if (chord.shift) parts.push('Shift')
      parts.push(formatAriaKey(chord.key))
      return parts.join('+')
    })
    .join(' ')
}

function formatIdentityKey(key: string): string {
  if (key === ' ') return 'space'
  if (key === '+') return 'plus'
  return key
}

export function shortcutIdentity(key: string, platform: ShortcutPlatform = shortcutPlatform()): string {
  const parsed = parseBinding(key, platform)
  if (parsed.chords.length === 0) return ''

  return parsed.chords
    .map((chord) => {
      const parts: string[] = []
      if (chord.ctrl) parts.push('ctrl')
      if (chord.meta) parts.push('meta')
      if (chord.alt) parts.push('alt')
      if (chord.shift) parts.push('shift')
      parts.push(formatIdentityKey(chord.key))
      return parts.join('+')
    })
    .join(' ')
}

/**
 * Returns `true` when `target` is an editable form control, contentEditable region,
 * or ARIA text input role (`textbox`, `searchbox`, `combobox`).
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target instanceof HTMLElement && target.isContentEditable) return true
  const editableAttr = target.closest('[contenteditable]')?.getAttribute('contenteditable')
  if (editableAttr === '' || editableAttr === 'true') return true
  const role = target.getAttribute('role')
  return role === 'textbox' || role === 'searchbox' || role === 'combobox'
}
