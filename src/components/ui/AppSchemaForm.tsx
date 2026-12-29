import { useEffect, useId, useMemo, useRef, type ReactNode } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { DEFAULT_EN_MESSAGES, type WorkbenchUiMessages } from '../../provider/messages.js'
import { formatUiMessage, useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { AppKeyValueEditor } from './AppKeyValueEditor.js'
import { AppSelect } from './AppSelect.js'
import { Button } from './Button.js'
import { Input, Switch } from './Controls.js'
import { FormField } from './FormField.js'

export type AppJsonSchemaType = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object'

export interface AppJsonSchema {
  type?: AppJsonSchemaType
  title?: string
  description?: string
  default?: unknown
  enum?: readonly (string | number)[]
  minimum?: number
  maximum?: number
  minLength?: number
  maxLength?: number
  placeholder?: string
  required?: readonly string[]
  properties?: Readonly<Record<string, AppJsonSchema>>
  additionalProperties?: boolean | AppJsonSchema
  items?: AppJsonSchema
  readOnly?: boolean
}

export interface AppSchemaFormProps {
  schema: AppJsonSchema
  value: Readonly<Record<string, unknown>>
  onChange: (value: Record<string, unknown>) => void
  onValidChange?: (valid: boolean, errors: Readonly<Record<string, string>>) => void
  readOnly?: boolean
  /** Optional labels for enum values, keyed by field path or property name. */
  enumLabels?: Readonly<Record<string, Readonly<Record<string, string>>>>
  className?: string
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
}

function toStringRecord(val: unknown): Record<string, string> {
  if (!isPlainRecord(val)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(val)) {
    out[k] = v === undefined || v === null ? '' : String(v)
  }
  return out
}

function validateFieldValue(
  schema: AppJsonSchema,
  value: unknown,
  path: string,
  required: boolean,
  messages: WorkbenchUiMessages['schemaForm'],
  errors: Record<string, string>,
): void {
  const isEmpty = value === undefined || value === null || value === ''
  if (required && isEmpty && schema.type !== 'boolean' && schema.type !== 'object') {
    errors[path] = messages.requiredField
    return
  }

  if (schema.enum && schema.enum.length > 0 && !isEmpty) {
    const matchesEnum = schema.enum.some((opt) => opt === value || String(opt) === String(value))
    if (!matchesEnum) {
      errors[path] = messages.invalidEnum
      return
    }
  }

  if (schema.type === 'number' || schema.type === 'integer') {
    if (isEmpty) return
    const num = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(num)) {
      errors[path] = messages.invalidNumber
      return
    }
    if (schema.type === 'integer' && !Number.isInteger(num)) {
      errors[path] = messages.invalidInteger
      return
    }
    if (schema.minimum !== undefined && num < schema.minimum) {
      errors[path] = formatUiMessage(messages.minValue, { min: schema.minimum })
      return
    }
    if (schema.maximum !== undefined && num > schema.maximum) {
      errors[path] = formatUiMessage(messages.maxValue, { max: schema.maximum })
      return
    }
    return
  }

  if (schema.type === 'string' || (!schema.type && typeof value === 'string')) {
    if (isEmpty) return
    const str = String(value)
    if (schema.minLength !== undefined && str.length < schema.minLength) {
      errors[path] = formatUiMessage(messages.minLength, { min: schema.minLength })
      return
    }
    if (schema.maxLength !== undefined && str.length > schema.maxLength) {
      errors[path] = formatUiMessage(messages.maxLength, { max: schema.maxLength })
      return
    }
    return
  }

  if (schema.type === 'array') {
    const arr = Array.isArray(value) ? value : []
    if (required && arr.length === 0) {
      errors[path] = messages.requiredField
    }
    return
  }

  if (schema.type === 'object' && schema.properties) {
    const obj = isPlainRecord(value) ? value : {}
    const reqSet = new Set(schema.required ?? [])
    for (const [childKey, childSchema] of Object.entries(schema.properties)) {
      const childPath = path ? `${path}.${childKey}` : childKey
      validateFieldValue(childSchema, obj[childKey], childPath, reqSet.has(childKey), messages, errors)
    }
  }
}

/**
 * Validates a plain object against an `AppJsonSchema`, returning a map of dotted
 * field paths to localized error messages.
 */
export function validateSchemaValue(
  schema: AppJsonSchema,
  value: Readonly<Record<string, unknown>>,
  messages: WorkbenchUiMessages['schemaForm'] = DEFAULT_EN_MESSAGES.schemaForm,
): Record<string, string> {
  const errors: Record<string, string> = {}
  const reqSet = new Set(schema.required ?? [])
  const props = schema.properties ?? {}
  for (const [key, propSchema] of Object.entries(props)) {
    validateFieldValue(propSchema, value[key], key, reqSet.has(key), messages, errors)
  }
  return errors
}

function StringArrayField({
  id,
  label,
  items,
  readOnly,
  placeholder,
  ariaInvalid,
  ariaDescribedBy,
  onChange,
  addLabel,
  removeLabel,
}: {
  id: string
  label: string
  items: readonly string[]
  readOnly: boolean
  placeholder?: string
  ariaInvalid?: true
  ariaDescribedBy?: string
  onChange: (next: string[]) => void
  addLabel: string
  removeLabel: string
}) {
  return (
    <div id={id} className="space-y-2">
      {items.map((entry, idx) => (
        <div key={`${id}-${idx}`} className="flex items-center gap-2">
          <Input
            value={entry}
            readOnly={readOnly}
            disabled={readOnly}
            placeholder={placeholder}
            aria-label={`${label} ${idx + 1}`}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            onChange={(event) => {
              const next = [...items]
              next[idx] = event.target.value
              onChange(next)
            }}
          />
          {!readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              aria-label={`${removeLabel} ${idx + 1}`}
              onClick={() => onChange(items.filter((_, i) => i !== idx))}
            >
              <Trash2 className="h-3.5 w-3.5 text-[var(--app-fg-muted)]" aria-hidden="true" />
            </Button>
          )}
        </div>
      ))}
      {!readOnly && (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...items, ''])}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{addLabel}</span>
        </Button>
      )}
    </div>
  )
}

/**
 * Lightweight zero-dependency JSON-schema-driven form supporting string (including enum),
 * number/integer with min/max bounds, boolean switches, string arrays, nested objects,
 * additionalProperties key-value maps, and required validation.
 */
export function AppSchemaForm({
  schema,
  value,
  onChange,
  onValidChange,
  readOnly = false,
  enumLabels,
  className,
}: AppSchemaFormProps) {
  const { messages } = useWorkbenchUi()
  const t = messages.schemaForm
  const formId = useId()

  const errors = useMemo(() => validateSchemaValue(schema, value, t), [schema, value, t])
  const errorSignature = useMemo(() => JSON.stringify(errors), [errors])
  const isValid = Object.keys(errors).length === 0
  const onValidChangeRef = useRef(onValidChange)
  onValidChangeRef.current = onValidChange
  const errorsRef = useRef(errors)
  errorsRef.current = errors

  useEffect(() => {
    onValidChangeRef.current?.(isValid, errorsRef.current)
  }, [isValid, errorSignature])

  const renderProperties = (
    objectSchema: AppJsonSchema,
    objectValue: Readonly<Record<string, unknown>>,
    onObjectChange: (next: Record<string, unknown>) => void,
    prefix: string,
  ): ReactNode => {
    const props = objectSchema.properties ?? {}
    const requiredSet = new Set(objectSchema.required ?? [])

    return (
      <div className="space-y-4">
        {Object.entries(props).map(([key, propSchema]) => {
          const fieldPath = prefix ? `${prefix}.${key}` : key
          const fieldId = `${formId}-${fieldPath.replace(/[^a-zA-Z0-9_-]/g, '_')}`
          const isRequired = requiredSet.has(key)
          const isFieldReadOnly = readOnly || Boolean(propSchema.readOnly)
          const fieldError = errors[fieldPath]
          const label = propSchema.title ?? key
          const currentVal = objectValue[key]

          const updateProp = (nextVal: unknown) => {
            onObjectChange({ ...objectValue, [key]: nextVal })
          }

          if (propSchema.type === 'boolean') {
            return (
              <div
                key={fieldPath}
                className="flex items-start justify-between gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <label htmlFor={fieldId} className="block text-xs font-medium text-[var(--app-fg)]">
                    {label}
                  </label>
                  {propSchema.description && (
                    <p className="m-0 text-xs text-[var(--app-fg-muted)]">{propSchema.description}</p>
                  )}
                </div>
                <Switch
                  id={fieldId}
                  checked={Boolean(currentVal ?? propSchema.default ?? false)}
                  disabled={isFieldReadOnly}
                  onCheckedChange={(checked) => updateProp(checked)}
                />
              </div>
            )
          }

          if (propSchema.type === 'object' && propSchema.properties) {
            const nestedVal = isPlainRecord(currentVal) ? currentVal : {}
            return (
              <fieldset
                key={fieldPath}
                className="space-y-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)]/35 p-3.5"
              >
                <legend className="px-1 text-xs font-semibold text-[var(--app-fg)]">{label}</legend>
                {propSchema.description && (
                  <p className="m-0 text-xs text-[var(--app-fg-muted)]">{propSchema.description}</p>
                )}
                {renderProperties(propSchema, nestedVal, (nextNested) => updateProp(nextNested), fieldPath)}
              </fieldset>
            )
          }

          if (propSchema.type === 'object' && propSchema.additionalProperties) {
            return (
              <FormField
                key={fieldPath}
                id={fieldId}
                label={label}
                hint={propSchema.description}
                error={fieldError}
                required={isRequired}
              >
                <AppKeyValueEditor
                  value={toStringRecord(currentVal)}
                  onChange={(nextMap) => updateProp(nextMap)}
                  readOnly={isFieldReadOnly}
                />
              </FormField>
            )
          }

          if (propSchema.type === 'array') {
            const arr = Array.isArray(currentVal) ? currentVal.map((item) => String(item ?? '')) : []
            return (
              <FormField
                key={fieldPath}
                id={fieldId}
                label={label}
                hint={propSchema.description}
                error={fieldError}
                required={isRequired}
              >
                {(ariaProps) => (
                  <StringArrayField
                    id={ariaProps.id}
                    label={label}
                    items={arr}
                    readOnly={isFieldReadOnly}
                    placeholder={propSchema.items?.placeholder ?? propSchema.placeholder}
                    ariaInvalid={ariaProps['aria-invalid']}
                    ariaDescribedBy={ariaProps['aria-describedby']}
                    onChange={(nextArr) => updateProp(nextArr)}
                    addLabel={t.addItem}
                    removeLabel={t.removeItem}
                  />
                )}
              </FormField>
            )
          }

          if (propSchema.enum && propSchema.enum.length > 0) {
            const labelMap = enumLabels?.[fieldPath] ?? enumLabels?.[key]
            const options = propSchema.enum.map((opt) => {
              const strVal = String(opt)
              return { value: strVal, label: labelMap?.[strVal] ?? strVal }
            })
            const strVal = currentVal === undefined || currentVal === null ? '' : String(currentVal)
            return (
              <FormField
                key={fieldPath}
                id={fieldId}
                label={label}
                hint={propSchema.description}
                error={fieldError}
                required={isRequired}
              >
                {(ariaProps) => (
                  <AppSelect
                    id={ariaProps.id}
                    layout="field"
                    value={strVal}
                    disabled={isFieldReadOnly}
                    ariaLabel={label}
                    ariaInvalid={ariaProps['aria-invalid']}
                    ariaDescribedBy={ariaProps['aria-describedby']}
                    placeholder={propSchema.placeholder}
                    options={options}
                    onValueChange={(nextStr) => {
                      const matched = propSchema.enum?.find((item) => String(item) === nextStr)
                      updateProp(matched ?? nextStr)
                    }}
                  />
                )}
              </FormField>
            )
          }

          if (propSchema.type === 'number' || propSchema.type === 'integer') {
            const displayVal = currentVal === undefined || currentVal === null ? '' : String(currentVal)
            return (
              <FormField
                key={fieldPath}
                id={fieldId}
                label={label}
                hint={propSchema.description}
                error={fieldError}
                required={isRequired}
              >
                {(ariaProps) => (
                  <Input
                    {...ariaProps}
                    type="number"
                    step={propSchema.type === 'integer' ? 1 : 'any'}
                    min={propSchema.minimum}
                    max={propSchema.maximum}
                    value={displayVal}
                    readOnly={isFieldReadOnly}
                    disabled={isFieldReadOnly}
                    placeholder={propSchema.placeholder}
                    onChange={(event) => {
                      const raw = event.target.value
                      if (raw === '') {
                        updateProp(undefined)
                        return
                      }
                      const parsed = Number(raw)
                      updateProp(Number.isNaN(parsed) ? raw : parsed)
                    }}
                  />
                )}
              </FormField>
            )
          }

          return (
            <FormField
              key={fieldPath}
              id={fieldId}
              label={label}
              hint={propSchema.description}
              error={fieldError}
              required={isRequired}
            >
              {(ariaProps) => (
                <Input
                  {...ariaProps}
                  type="text"
                  value={currentVal === undefined || currentVal === null ? '' : String(currentVal)}
                  readOnly={isFieldReadOnly}
                  disabled={isFieldReadOnly}
                  placeholder={propSchema.placeholder}
                  minLength={propSchema.minLength}
                  maxLength={propSchema.maxLength}
                  onChange={(event) => updateProp(event.target.value)}
                />
              )}
            </FormField>
          )
        })}
      </div>
    )
  }

  return (
    <div data-slot="schema-form" className={cn('space-y-4 min-w-0', className)}>
      {renderProperties(schema, value, onChange, '')}
    </div>
  )
}
