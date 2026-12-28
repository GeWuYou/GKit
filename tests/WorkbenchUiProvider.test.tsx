import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EN_MESSAGES,
  DEFAULT_ZH_CN_MESSAGES,
  WorkbenchUiProvider,
  formatUiMessage,
  useWorkbenchUi,
} from '../src/index.js'

function Probe() {
  const { locale, messages } = useWorkbenchUi()
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="close">{messages.common.close}</span>
      <span data-testid="copy">{messages.common.copy}</span>
      <span data-testid="identifier-view">{messages.identifier.view}</span>
      <span data-testid="error-details">{messages.error.details}</span>
      <span data-testid="batch-clear">{messages.batchBar.clear}</span>
      <span data-testid="refresh-pending">{messages.refresh.pending}</span>
      <span data-testid="columns">{messages.dataTable.columnsButton}</span>
      <span data-testid="total">{formatUiMessage(messages.pagination.total, { total: 42 })}</span>
    </div>
  )
}

describe('WorkbenchUiProvider', () => {
  it('falls back gracefully to English defaults without a Provider', () => {
    render(<Probe />)
    expect(screen.getByTestId('locale')).toHaveTextContent('en')
    expect(screen.getByTestId('close')).toHaveTextContent(DEFAULT_EN_MESSAGES.common.close)
    expect(screen.getByTestId('columns')).toHaveTextContent(DEFAULT_EN_MESSAGES.dataTable.columnsButton)
    expect(screen.getByTestId('total')).toHaveTextContent('42 total')
  })

  it('switches to zh-CN messages when configured', () => {
    render(
      <WorkbenchUiProvider locale="zh-CN">
        <Probe />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    expect(screen.getByTestId('close')).toHaveTextContent(DEFAULT_ZH_CN_MESSAGES.common.close)
    expect(screen.getByTestId('columns')).toHaveTextContent(DEFAULT_ZH_CN_MESSAGES.dataTable.columnsButton)
    expect(screen.getByTestId('total')).toHaveTextContent('共 42 条')
  })

  it('merges partial message overrides over the active locale defaults', () => {
    render(
      <WorkbenchUiProvider
        locale="en"
        messages={{
          common: { close: 'Dismiss' },
          identifier: { view: 'Inspect ID' },
          error: { details: 'Diagnostics' },
          batchBar: { clear: 'Deselect' },
          refresh: { pending: 'Syncing...' },
        }}
      >
        <Probe />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('close')).toHaveTextContent('Dismiss')
    expect(screen.getByTestId('copy')).toHaveTextContent(DEFAULT_EN_MESSAGES.common.copy)
    expect(screen.getByTestId('identifier-view')).toHaveTextContent('Inspect ID')
    expect(screen.getByTestId('error-details')).toHaveTextContent('Diagnostics')
    expect(screen.getByTestId('batch-clear')).toHaveTextContent('Deselect')
    expect(screen.getByTestId('refresh-pending')).toHaveTextContent('Syncing...')
    expect(screen.getByTestId('columns')).toHaveTextContent('Columns')
  })
})
