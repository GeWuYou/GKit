import { Download, FileJson, FileSpreadsheet } from 'lucide-react'
import { useWorkbenchUi } from '../../provider/WorkbenchUiProvider.js'
import { Button } from '../ui/Button.js'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/DropdownMenu.js'
import { exportRowsAsCsv, exportRowsAsJson, type CsvExportColumn } from './export.js'

export type TableExportFormat = 'csv' | 'json'

export interface AppTableExportMenuProps<T extends Record<string, unknown>> {
  rows: readonly T[]
  columns?: readonly CsvExportColumn<T>[]
  /** Base filename without extension. Defaults to `'export'`. */
  filename?: string
  label?: string
  csvLabel?: string
  jsonLabel?: string
  formats?: readonly TableExportFormat[]
  includeBom?: boolean
  disabled?: boolean
  onExport?: (format: TableExportFormat, content: string) => void
  className?: string
}

/**
 * Dropdown menu triggering formula-safe CSV or formatted JSON exports for tabular data.
 */
export function AppTableExportMenu<T extends Record<string, unknown>>({
  rows,
  columns,
  filename = 'export',
  label,
  csvLabel,
  jsonLabel,
  formats = ['csv', 'json'],
  includeBom = false,
  disabled = false,
  onExport,
  className,
}: AppTableExportMenuProps<T>) {
  const { messages } = useWorkbenchUi()
  const t = messages.tableExport
  const isDisabled = disabled || rows.length === 0 || formats.length === 0

  const handleExport = (format: TableExportFormat) => {
    if (format === 'csv') {
      const content = exportRowsAsCsv(rows, { columns, filename, includeBom })
      onExport?.('csv', content)
    } else {
      const content = exportRowsAsJson(rows, { filename })
      onExport?.('json', content)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={isDisabled} className={className}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{label ?? t.exportLabel}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {formats.includes('csv') && (
          <DropdownMenuItem onSelect={() => handleExport('csv')}>
            <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--app-fg-muted)]" aria-hidden="true" />
            <span>{csvLabel ?? t.exportCsv}</span>
          </DropdownMenuItem>
        )}
        {formats.includes('json') && (
          <DropdownMenuItem onSelect={() => handleExport('json')}>
            <FileJson className="h-3.5 w-3.5 text-[var(--app-fg-muted)]" aria-hidden="true" />
            <span>{jsonLabel ?? t.exportJson}</span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
