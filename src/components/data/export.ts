import { downloadBlob, downloadText } from '../../platform/browser.js'

export { downloadBlob, downloadText }

export interface CsvExportColumn<T> {
  key?: keyof T & string
  header: string
  value?: (row: T, index: number) => unknown
}

export interface CsvExportOptions<T> {
  columns?: readonly CsvExportColumn<T>[]
  /** When set (and `download !== false`), triggers a client-side CSV download. */
  filename?: string
  /** Prepend UTF-8 BOM (`\uFEFF`) for spreadsheet compatibility. Defaults to `false`. */
  includeBom?: boolean
  /** Line separator. Defaults to RFC-4180 `\r\n`. */
  lineEnding?: '\r\n' | '\n'
  /** Explicitly control whether a file download is triggered when `filename` is set. Defaults to `true`. */
  download?: boolean
}

export interface JsonExportOptions {
  /** When set (and `download !== false`), triggers a client-side JSON download. */
  filename?: string
  /** Pretty-print indentation spaces. Defaults to `2`. */
  indent?: number
  /** Explicitly control whether a file download is triggered when `filename` is set. Defaults to `true`. */
  download?: boolean
}

const FORMULA_TRIGGER_CHARS = new Set(['=', '+', '-', '@', '\t', '\r'])

/**
 * Neutralizes spreadsheet formula injection by prefixing values that begin
 * with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading single quote (`'`).
 */
export function neutralizeCsvFormula(text: string): string {
  if (text.length === 0) return text
  return FORMULA_TRIGGER_CHARS.has(text[0]!) ? `'${text}` : text
}

function stringifyCellValue(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  if (typeof raw === 'string') return raw
  if (typeof raw === 'number' || typeof raw === 'boolean' || typeof raw === 'bigint') {
    return String(raw)
  }
  if (raw instanceof Date) return raw.toISOString()
  try {
    return JSON.stringify(raw)
  } catch {
    return String(raw)
  }
}

/**
 * Applies formula-injection neutralization and RFC-4180 quoting/escaping to a single CSV cell.
 */
export function escapeCsvCell(raw: unknown): string {
  const safe = neutralizeCsvFormula(stringifyCellValue(raw))
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

function resolveColumns<T extends Record<string, unknown>>(
  rows: readonly T[],
  columns?: readonly CsvExportColumn<T>[],
): readonly CsvExportColumn<T>[] {
  if (columns && columns.length > 0) return columns
  const keys = new Set<string>()
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      keys.add(key)
    }
  }
  return [...keys].map((key) => ({ key: key as keyof T & string, header: key }))
}

function ensureExtension(filename: string, ext: string): string {
  return filename.toLowerCase().endsWith(ext) ? filename : `${filename}${ext}`
}

/**
 * Serializes tabular rows into RFC-4180 CSV with spreadsheet formula-injection
 * neutralization (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed with `'`) and optional download.
 */
export function exportRowsAsCsv<T extends Record<string, unknown>>(
  rows: readonly T[],
  options: CsvExportOptions<T> = {},
): string {
  const cols = resolveColumns(rows, options.columns)
  const lineEnding = options.lineEnding ?? '\r\n'
  const lines: string[] = []

  if (cols.length > 0) {
    lines.push(cols.map((col) => escapeCsvCell(col.header)).join(','))
    rows.forEach((row, rowIndex) => {
      const cells = cols.map((col) => {
        const val = col.value ? col.value(row, rowIndex) : col.key ? row[col.key] : ''
        return escapeCsvCell(val)
      })
      lines.push(cells.join(','))
    })
  }

  const body = lines.join(lineEnding)
  const content = options.includeBom ? `\uFEFF${body}` : body

  if (options.filename && options.download !== false) {
    downloadBlob(ensureExtension(options.filename, '.csv'), new Blob([content], { type: 'text/csv;charset=utf-8' }))
  }

  return content
}

/**
 * Serializes tabular rows into formatted JSON with optional client-side file download.
 */
export function exportRowsAsJson<T>(rows: readonly T[], options: JsonExportOptions = {}): string {
  const content = JSON.stringify(rows, null, options.indent ?? 2)
  if (options.filename && options.download !== false) {
    downloadBlob(
      ensureExtension(options.filename, '.json'),
      new Blob([content], { type: 'application/json;charset=utf-8' }),
    )
  }
  return content
}
