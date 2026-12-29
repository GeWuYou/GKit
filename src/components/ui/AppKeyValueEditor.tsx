import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppFormValidationFeedback } from './AppFormValidationFeedback.js'
import { Button } from './Button.js'
import { EmptyState, Input } from './Controls.js'

export interface AppKeyValueEditorProps {
  value: Readonly<Record<string, string>>
  onChange: (value: Record<string, string>) => void
  keyLabel?: string
  valueLabel?: string
  keyPlaceholder?: string
  valuePlaceholder?: string
  validateKey?: (key: string, allKeys: readonly string[]) => string | null | undefined
  validateValue?: (value: string, key: string) => string | null | undefined
  readOnly?: boolean
  addLabel?: string
  emptyLabel?: string
  maxEntries?: number
  className?: string
}

interface KeyValueRow {
  id: string
  key: string
  value: string
}

function recordSignature(record: Readonly<Record<string, string>>): string {
  return JSON.stringify(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)))
}

function buildRecordFromRows(rows: readonly KeyValueRow[]): Record<string, string> {
  const seen = new Set<string>()
  const duplicateKeys = new Set<string>()
  for (const row of rows) {
    const trimmed = row.key.trim()
    if (!trimmed) continue
    if (seen.has(trimmed)) duplicateKeys.add(trimmed)
    seen.add(trimmed)
  }

  const out: Record<string, string> = {}
  for (const row of rows) {
    const trimmed = row.key.trim()
    if (!trimmed || duplicateKeys.has(trimmed)) continue
    out[trimmed] = row.value
  }
  return out
}

/**
 * Editable key-value map editor with duplicate-key prevention, inline key/value
 * validation feedback, max-entry bounds, and keyboard row creation.
 */
export function AppKeyValueEditor({
  value,
  onChange,
  keyLabel,
  valueLabel,
  keyPlaceholder,
  valuePlaceholder,
  validateKey,
  validateValue,
  readOnly = false,
  addLabel,
  emptyLabel,
  maxEntries,
  className,
}: AppKeyValueEditorProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.keyValue
  const baseId = useId()
  const rowCounterRef = useRef(0)
  const keyInputRefs = useRef<Map<string, HTMLInputElement | null>>(new Map())

  const makeRow = (key: string, val: string): KeyValueRow => {
    rowCounterRef.current += 1
    return { id: `${baseId}-row-${rowCounterRef.current}`, key, value: val }
  }

  const [rows, setRows] = useState<KeyValueRow[]>(() => Object.entries(value).map(([k, v]) => makeRow(k, v)))
  const lastEmittedRef = useRef<string>(recordSignature(value))

  const externalSig = recordSignature(value)
  useEffect(() => {
    if (externalSig === lastEmittedRef.current) return
    lastEmittedRef.current = externalSig
    setRows(Object.entries(value).map(([k, v]) => makeRow(k, v)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSig])

  const emitRows = (nextRows: KeyValueRow[]) => {
    setRows(nextRows)
    const nextRecord = buildRecordFromRows(nextRows)
    const nextSig = recordSignature(nextRecord)
    if (nextSig !== lastEmittedRef.current) {
      lastEmittedRef.current = nextSig
      onChange(nextRecord)
    }
  }

  const resolvedKeyLabel = keyLabel ?? t.keyLabel
  const resolvedValueLabel = valueLabel ?? t.valueLabel
  const resolvedKeyPlaceholder = keyPlaceholder ?? t.keyPlaceholder
  const resolvedValuePlaceholder = valuePlaceholder ?? t.valuePlaceholder
  const resolvedAddLabel = addLabel ?? t.addEntry
  const resolvedEmptyLabel = emptyLabel ?? t.empty

  const validation = useMemo(() => {
    const trimmedKeys = rows.map((r) => r.key.trim())
    const counts = new Map<string, number>()
    for (const k of trimmedKeys) {
      if (!k) continue
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }

    return rows.map((row) => {
      const trimmed = row.key.trim()
      let keyError: string | null = null
      if (trimmed.length === 0) {
        keyError = row.value.length > 0 ? t.emptyKey : null
      } else if ((counts.get(trimmed) ?? 0) > 1) {
        keyError = formatUiMessage(t.duplicateKey, { key: trimmed })
      } else if (validateKey) {
        keyError = validateKey(trimmed, trimmedKeys) ?? null
      }

      const valueError = validateValue ? (validateValue(row.value, trimmed) ?? null) : null
      return { keyError, valueError }
    })
  }, [rows, t.duplicateKey, t.emptyKey, validateKey, validateValue])

  const canAdd = !readOnly && (maxEntries === undefined || rows.length < maxEntries)

  const handleAddRow = () => {
    if (!canAdd) return
    const created = makeRow('', '')
    setRows((prev) => [...prev, created])
    requestAnimationFrame(() => {
      keyInputRefs.current.get(created.id)?.focus()
    })
  }

  const handleUpdateRow = (id: string, field: 'key' | 'value', nextVal: string) => {
    const nextRows = rows.map((row) => (row.id === id ? { ...row, [field]: nextVal } : row))
    emitRows(nextRows)
  }

  const handleRemoveRow = (id: string) => {
    const nextRows = rows.filter((row) => row.id !== id)
    keyInputRefs.current.delete(id)
    emitRows(nextRows)
  }

  const handleValueKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key === 'Enter' && index === rows.length - 1 && canAdd) {
      event.preventDefault()
      handleAddRow()
    }
  }

  return (
    <div data-slot="key-value-editor" className={cn('space-y-2.5 min-w-0', className)}>
      {rows.length === 0 ? (
        <EmptyState
          title={resolvedEmptyLabel}
          size="sm"
          minimal
          action={
            canAdd ? (
              <Button type="button" variant="outline" size="sm" onClick={handleAddRow}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{resolvedAddLabel}</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 px-0.5 text-xs font-medium text-[var(--app-fg-muted)]">
            <span>{resolvedKeyLabel}</span>
            <span>{resolvedValueLabel}</span>
            {!readOnly && <span className="w-8" aria-hidden="true" />}
          </div>

          {rows.map((row, index) => {
            const rowValidation = validation[index] ?? { keyError: null, valueError: null }
            const rowError = rowValidation.keyError ?? rowValidation.valueError
            return (
              <div key={row.id} className="space-y-1.5">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
                  <Input
                    ref={(el) => {
                      if (el) keyInputRefs.current.set(row.id, el)
                      else keyInputRefs.current.delete(row.id)
                    }}
                    id={`${row.id}-key`}
                    value={row.key}
                    readOnly={readOnly}
                    disabled={readOnly}
                    aria-label={`${resolvedKeyLabel} ${index + 1}`}
                    aria-invalid={rowValidation.keyError ? true : undefined}
                    placeholder={resolvedKeyPlaceholder}
                    onChange={(event) => handleUpdateRow(row.id, 'key', event.target.value)}
                  />
                  <Input
                    id={`${row.id}-value`}
                    value={row.value}
                    readOnly={readOnly}
                    disabled={readOnly}
                    aria-label={`${resolvedValueLabel} ${index + 1}`}
                    aria-invalid={rowValidation.valueError ? true : undefined}
                    placeholder={resolvedValuePlaceholder}
                    onChange={(event) => handleUpdateRow(row.id, 'value', event.target.value)}
                    onKeyDown={(event) => handleValueKeyDown(event, index)}
                  />
                  {!readOnly && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      aria-label={`${t.removeEntry} ${row.key || index + 1}`}
                      onClick={() => handleRemoveRow(row.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[var(--app-fg-muted)]" aria-hidden="true" />
                    </Button>
                  )}
                </div>
                {rowError && (
                  <AppFormValidationFeedback
                    error={rowError}
                    fieldId={rowValidation.keyError ? `${row.id}-key` : `${row.id}-value`}
                  />
                )}
              </div>
            )
          })}

          {canAdd && (
            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={handleAddRow}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{resolvedAddLabel}</span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
