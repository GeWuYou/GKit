import {
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { Upload } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppFormValidationFeedback } from './AppFormValidationFeedback.js'

export type AppDropzoneRejectionReason = 'too-large' | 'invalid-type' | 'too-many'

export interface AppDropzoneRejection {
  file: File
  reason: AppDropzoneRejectionReason
  message: string
}

export interface DropzoneValidationOptions {
  accept?: string | readonly string[]
  maxSizeBytes?: number
  maxFiles?: number
  messages?: {
    tooLarge: string
    invalidType: string
    tooMany: string
  }
}

export interface DropzoneValidationResult {
  accepted: File[]
  rejected: AppDropzoneRejection[]
}

function normalizeAcceptTokens(accept?: string | readonly string[]): string[] {
  if (!accept) return []
  const raw = typeof accept === 'string' ? accept.split(',') : accept
  return raw.map((token) => token.trim().toLowerCase()).filter(Boolean)
}

function matchesAcceptToken(file: File, token: string): boolean {
  if (token === '*' || token === '*/*') return true
  const fileName = file.name.toLowerCase()
  const mimeType = file.type.toLowerCase()
  if (token.startsWith('.')) {
    return fileName.endsWith(token)
  }
  if (token.endsWith('/*')) {
    const prefix = token.slice(0, -1)
    return mimeType.startsWith(prefix)
  }
  return mimeType === token
}

/**
 * Pure file validation helper enforcing accept MIME/extension filters, byte size caps,
 * and file count limits with structured rejection reasons.
 */
export function validateDropzoneFiles(
  files: readonly File[],
  options: DropzoneValidationOptions = {},
): DropzoneValidationResult {
  const acceptTokens = normalizeAcceptTokens(options.accept)
  const msgs = options.messages ?? {
    tooLarge: 'File exceeds maximum size',
    invalidType: 'File type is not supported',
    tooMany: 'Too many files selected',
  }

  const accepted: File[] = []
  const rejected: AppDropzoneRejection[] = []

  for (const file of files) {
    if (acceptTokens.length > 0 && !acceptTokens.some((token) => matchesAcceptToken(file, token))) {
      rejected.push({ file, reason: 'invalid-type', message: msgs.invalidType })
      continue
    }
    if (options.maxSizeBytes !== undefined && file.size > options.maxSizeBytes) {
      rejected.push({ file, reason: 'too-large', message: msgs.tooLarge })
      continue
    }
    if (options.maxFiles !== undefined && accepted.length >= options.maxFiles) {
      rejected.push({ file, reason: 'too-many', message: msgs.tooMany })
      continue
    }
    accepted.push(file)
  }

  return { accepted, rejected }
}

export interface AppDropzoneProps {
  accept?: string | readonly string[]
  maxSizeBytes?: number
  maxFiles?: number
  multiple?: boolean
  disabled?: boolean
  /** Allow pasting files from the clipboard when focused. Defaults to `true`. */
  allowPaste?: boolean
  onFiles: (files: File[]) => void
  onReject?: (rejections: AppDropzoneRejection[]) => void
  label?: ReactNode
  description?: ReactNode
  className?: string
  children?: ReactNode
}

/**
 * Accessible drag-and-drop, click-to-browse, and clipboard-paste file dropzone
 * with MIME/extension, byte-size, and file-count validation.
 */
export function AppDropzone({
  accept,
  maxSizeBytes,
  maxFiles,
  multiple,
  disabled = false,
  allowPaste = true,
  onFiles,
  onReject,
  label,
  description,
  className,
  children,
}: AppDropzoneProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.dropzone
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = useState(false)
  const [lastError, setLastError] = useState<string | null>(null)

  const allowMultiple = multiple ?? (maxFiles === undefined || maxFiles > 1)
  const acceptAttr = typeof accept === 'string' ? accept : accept?.join(',')

  const processIncoming = useCallback(
    (rawList: readonly File[]) => {
      if (disabled || rawList.length === 0) return
      const { accepted, rejected } = validateDropzoneFiles(rawList, {
        accept,
        maxSizeBytes,
        maxFiles,
        messages: {
          tooLarge: t.rejectedTooLarge,
          invalidType: t.rejectedInvalidType,
          tooMany: t.rejectedTooMany,
        },
      })
      if (rejected.length > 0) {
        setLastError(`${rejected[0]!.file.name}: ${rejected[0]!.message}`)
        onReject?.(rejected)
      } else {
        setLastError(null)
      }
      if (accepted.length > 0) {
        onFiles(accepted)
      }
    },
    [disabled, accept, maxSizeBytes, maxFiles, t, onFiles, onReject],
  )

  const openPicker = () => {
    if (disabled) return
    inputRef.current?.click()
  }

  const handleContainerClick = (event: MouseEvent<HTMLDivElement>) => {
    if (disabled) return
    if (children && event.target instanceof Element) {
      const interactive = event.target.closest(
        'button, a[href], input, select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="switch"]',
      )
      if (interactive && interactive !== event.currentTarget && event.currentTarget.contains(interactive)) {
        return
      }
    }
    openPicker()
  }

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : []
    processIncoming(files)
    event.target.value = ''
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    if (children && event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openPicker()
    }
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    if (!dragging) setDragging(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    setDragging(false)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    if (disabled) return
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : []
    processIncoming(files)
  }

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (disabled || !allowPaste) return
    const files = event.clipboardData?.files ? Array.from(event.clipboardData.files) : []
    if (files.length > 0) {
      event.preventDefault()
      processIncoming(files)
    }
  }

  const resolvedLabel = label ?? t.label
  const resolvedDescription = description ?? t.description

  return (
    <div className={cn('space-y-2 min-w-0', className)}>
      <input
        ref={inputRef}
        type="file"
        accept={acceptAttr}
        multiple={allowMultiple}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={handleInputChange}
      />

      <div
        role={children ? 'region' : 'button'}
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        aria-label={children ? (typeof resolvedLabel === 'string' ? resolvedLabel : t.browse) : undefined}
        data-slot="dropzone"
        data-dragging={dragging ? 'true' : undefined}
        onClick={handleContainerClick}
        onKeyDown={handleKeyDown}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onPaste={handlePaste}
        className={cn(
          'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-5 py-7 text-center transition-colors select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-ring)]',
          disabled
            ? 'cursor-not-allowed opacity-50 border-[var(--app-border)] bg-[var(--app-surface-muted)]/40'
            : dragging
              ? 'cursor-copy border-[var(--app-primary)] bg-[var(--app-primary-soft)]'
              : 'cursor-pointer border-[var(--app-border-control)] bg-[var(--app-surface)] hover:border-[var(--app-primary)] hover:bg-[var(--app-surface-hover)]',
        )}
      >
        {children ?? (
          <>
            <span
              aria-hidden="true"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-fg-muted)]"
            >
              <Upload className="h-4 w-4" />
            </span>
            <span className="text-sm font-medium text-[var(--app-fg)]">{resolvedLabel}</span>
            {resolvedDescription && <span className="text-xs text-[var(--app-fg-muted)]">{resolvedDescription}</span>}
          </>
        )}
      </div>

      {lastError && <AppFormValidationFeedback error={lastError} />}
    </div>
  )
}
