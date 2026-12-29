export interface PressFeedbackOptions {
  root?: Document
  selector?: string
  pointerModality?: boolean
}

const DEFAULT_SELECTOR = 'button, a[href], [role="button"], [data-app-pressable]'
const PRESSING_ATTR = 'data-app-pressing'
const POINTER_MODALITY_ATTR = 'data-app-pointer-modality'

interface RegistrationEntry {
  selector: string
  pointerModality: boolean
}

interface DocumentPressState {
  entries: Set<RegistrationEntry>
  activePointers: Map<number, HTMLElement>
  cleanup: () => void
}

const installedByDocument = new WeakMap<Document, DocumentPressState>()

function isDisabledTarget(element: HTMLElement): boolean {
  if (element.hasAttribute('disabled')) return true
  if (element.getAttribute('aria-disabled') === 'true') return true
  if ('disabled' in element && Boolean((element as HTMLButtonElement).disabled)) return true
  return false
}

function findInteractiveTarget(target: EventTarget | null, entries: Set<RegistrationEntry>): HTMLElement | null {
  if (!(target instanceof Element)) return null

  const selectors = new Set<string>()
  for (const entry of entries) {
    selectors.add(entry.selector)
  }

  for (const selector of selectors) {
    const matched = target.closest(selector)
    if (matched instanceof HTMLElement) {
      if (isDisabledTarget(matched)) return null
      return matched
    }
  }

  return null
}

function hasPointerModalityEnabled(entries: Set<RegistrationEntry>): boolean {
  for (const entry of entries) {
    if (entry.pointerModality) return true
  }
  return false
}

function isPointerOutsideElement(event: PointerEvent, element: HTMLElement): boolean {
  if (event.target instanceof Node && !element.contains(event.target)) {
    return true
  }

  const rect = element.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) {
    const { clientX, clientY } = event
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return true
    }
  }

  return false
}

function attachDocumentListeners(doc: Document, state: DocumentPressState): () => void {
  const win = doc.defaultView

  const releasePointer = (pointerId: number): void => {
    const element = state.activePointers.get(pointerId)
    if (!element) return
    state.activePointers.delete(pointerId)

    for (const activeElement of state.activePointers.values()) {
      if (activeElement === element) return
    }
    element.removeAttribute(PRESSING_ATTR)
  }

  const clearAllPointers = (): void => {
    for (const element of state.activePointers.values()) {
      element.removeAttribute(PRESSING_ATTR)
    }
    state.activePointers.clear()
  }

  const onPointerDown = (event: PointerEvent): void => {
    if (hasPointerModalityEnabled(state.entries)) {
      doc.documentElement?.setAttribute(POINTER_MODALITY_ATTR, 'true')
    }

    if (event.pointerType === 'mouse' && event.button !== 0) return

    const interactive = findInteractiveTarget(event.target, state.entries)
    if (!interactive) return

    releasePointer(event.pointerId)
    state.activePointers.set(event.pointerId, interactive)
    interactive.setAttribute(PRESSING_ATTR, 'true')
  }

  const onPointerUp = (event: PointerEvent): void => {
    releasePointer(event.pointerId)
  }

  const onPointerCancel = (event: PointerEvent): void => {
    releasePointer(event.pointerId)
  }

  const onLostPointerCapture = (event: PointerEvent): void => {
    releasePointer(event.pointerId)
  }

  const onPointerOut = (event: PointerEvent): void => {
    const element = state.activePointers.get(event.pointerId)
    if (!element) return
    const related = event.relatedTarget
    if (related instanceof Node && element.contains(related)) return
    releasePointer(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent): void => {
    const element = state.activePointers.get(event.pointerId)
    if (!element) return
    if (isPointerOutsideElement(event, element)) {
      releasePointer(event.pointerId)
    }
  }

  const onKeyDown = (): void => {
    if (hasPointerModalityEnabled(state.entries)) {
      doc.documentElement?.removeAttribute(POINTER_MODALITY_ATTR)
    }
  }

  const onBlur = (): void => {
    clearAllPointers()
  }

  const onVisibilityChange = (): void => {
    if (doc.visibilityState === 'hidden') {
      clearAllPointers()
    }
  }

  doc.addEventListener('pointerdown', onPointerDown, true)
  doc.addEventListener('pointerup', onPointerUp, true)
  doc.addEventListener('pointercancel', onPointerCancel, true)
  doc.addEventListener('lostpointercapture', onLostPointerCapture, true)
  doc.addEventListener('pointerout', onPointerOut, true)
  doc.addEventListener('pointermove', onPointerMove, true)
  doc.addEventListener('keydown', onKeyDown, true)
  doc.addEventListener('visibilitychange', onVisibilityChange)
  win?.addEventListener('blur', onBlur)

  return () => {
    doc.removeEventListener('pointerdown', onPointerDown, true)
    doc.removeEventListener('pointerup', onPointerUp, true)
    doc.removeEventListener('pointercancel', onPointerCancel, true)
    doc.removeEventListener('lostpointercapture', onLostPointerCapture, true)
    doc.removeEventListener('pointerout', onPointerOut, true)
    doc.removeEventListener('pointermove', onPointerMove, true)
    doc.removeEventListener('keydown', onKeyDown, true)
    doc.removeEventListener('visibilitychange', onVisibilityChange)
    win?.removeEventListener('blur', onBlur)
    clearAllPointers()
    doc.documentElement?.removeAttribute(POINTER_MODALITY_ATTR)
  }
}

export function installPressFeedback(options: PressFeedbackOptions = {}): () => void {
  const doc = options.root ?? (typeof document !== 'undefined' ? document : undefined)
  if (!doc) {
    return () => {}
  }

  const entry: RegistrationEntry = {
    selector: options.selector ?? DEFAULT_SELECTOR,
    pointerModality: options.pointerModality ?? true,
  }

  let state = installedByDocument.get(doc)
  if (!state) {
    const entries = new Set<RegistrationEntry>([entry])
    const activePointers = new Map<number, HTMLElement>()
    const nextState: DocumentPressState = {
      entries,
      activePointers,
      cleanup: () => {},
    }
    nextState.cleanup = attachDocumentListeners(doc, nextState)
    installedByDocument.set(doc, nextState)
    state = nextState
  } else {
    state.entries.add(entry)
  }

  let disposed = false
  return () => {
    if (disposed) return
    disposed = true

    const current = installedByDocument.get(doc)
    if (!current) return
    current.entries.delete(entry)

    if (current.entries.size === 0) {
      current.cleanup()
      installedByDocument.delete(doc)
    } else if (!hasPointerModalityEnabled(current.entries)) {
      doc.documentElement?.removeAttribute(POINTER_MODALITY_ATTR)
    }
  }
}
