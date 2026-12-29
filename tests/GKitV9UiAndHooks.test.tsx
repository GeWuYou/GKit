import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ActivityQueueDrawer,
  AppDropzone,
  AppExpandableContent,
  AppKeyValueEditor,
  AppMarkdown,
  AppMeter,
  AppNotificationDrawer,
  AppNotificationTrigger,
  AppRadioGroup,
  AppRefreshActions,
  AppSchemaForm,
  AppTableExportMenu,
  AppTreeView,
  Button,
  FormField,
  Input,
  Textarea,
  WorkbenchUiProvider,
  escapeCsvCell,
  exportRowsAsCsv,
  exportRowsAsJson,
  getFormFieldAriaProps,
  neutralizeCsvFormula,
  parseMarkdownAst,
  resolveMeterTone,
  useAutoRefresh,
  useCollapsibleHeight,
  useDebouncedValue,
  useStickToBottom,
  useUploadQueue,
  validateDropzoneFiles,
  validateSchemaValue,
  type AppJsonSchema,
  type AppNotificationItem,
  type AppTreeNode,
} from '../src/index.js'

function wrap(ui: React.ReactNode, locale: 'en' | 'zh-CN' = 'en') {
  return render(<WorkbenchUiProvider locale={locale}>{ui}</WorkbenchUiProvider>)
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GKit v0.9.0 Form Foundation & Structured Editors', () => {
  it('Button loading disables control, sets aria-busy, and renders spinner', () => {
    const onClick = vi.fn()
    wrap(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    )
    const btn = screen.getByRole('button', { name: 'Save' })
    expect(btn).toBeDisabled()
    expect(btn).toHaveAttribute('aria-busy', 'true')
    expect(btn.querySelector('svg')).not.toBeNull()
    fireEvent.click(btn)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('Input, Textarea, FormField, and getFormFieldAriaProps wire accessible labels, hints, and danger invalid styling', () => {
    const aria = getFormFieldAriaProps('email', { hasHint: true, hasError: true, required: true })
    expect(aria).toEqual({
      id: 'email',
      'aria-describedby': 'email-hint email-error',
      'aria-invalid': true,
      'aria-required': true,
    })

    wrap(
      <div>
        <FormField id="project-name" label="Project Name" hint="Use lowercase slugs" error="Required field" required>
          {(props) => <Input {...props} defaultValue="" />}
        </FormField>
        <Textarea aria-label="Notes" aria-invalid="true" defaultValue="" />
      </div>,
    )

    const input = screen.getByLabelText(/Project Name/i)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-required', 'true')
    expect(input).toHaveAttribute('aria-describedby', 'project-name-hint project-name-error')
    expect(input.className).toContain('aria-[invalid=true]:border-[var(--app-danger)]')
    expect(screen.getByRole('alert')).toHaveTextContent('Required field')

    const textarea = screen.getByLabelText('Notes')
    expect(textarea.className).toContain('aria-[invalid=true]:border-[var(--app-danger)]')
  })

  it('AppRadioGroup supports keyboard arrow navigation, disabled skipping, and error alerts', () => {
    const onValueChange = vi.fn()
    wrap(
      <AppRadioGroup
        label="Deploy mode"
        name="deployMode"
        value="canary"
        onValueChange={onValueChange}
        error="Pick a valid mode"
        options={[
          { value: 'canary', label: 'Canary', description: 'Gradual rollout' },
          { value: 'locked', label: 'Locked', disabled: true },
          { value: 'bluegreen', label: 'Blue / Green' },
        ]}
      />,
    )

    const group = screen.getByRole('radiogroup', { name: 'Deploy mode' })
    expect(group).toHaveAttribute('aria-invalid', 'true')
    const radios = screen.getAllByRole('radio')
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(radios[1]).toBeDisabled()

    radios[0]!.focus()
    fireEvent.keyDown(radios[0]!, { key: 'ArrowDown' })
    expect(onValueChange).toHaveBeenCalledWith('bluegreen')

    fireEvent.keyDown(radios[2]!, { key: 'Home' })
    expect(onValueChange).toHaveBeenLastCalledWith('canary')
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a valid mode')
  })

  it('AppKeyValueEditor prevents duplicate keys, validates values, and adds rows on Enter', () => {
    const onChange = vi.fn()
    wrap(
      <AppKeyValueEditor
        value={{ ENV: 'prod' }}
        onChange={onChange}
        validateValue={(val) => (val.includes(' ') ? 'No spaces allowed' : null)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add entry' }))
    const keyInputs = screen.getAllByPlaceholderText('Enter key...')
    const valInputs = screen.getAllByPlaceholderText('Enter value...')
    expect(keyInputs).toHaveLength(2)

    // Duplicate key triggers inline error and does not emit invalid duplicate
    fireEvent.change(keyInputs[1]!, { target: { value: 'ENV' } })
    expect(screen.getAllByRole('alert').length).toBeGreaterThanOrEqual(1)

    // Unique key + value emits cleanly
    fireEvent.change(keyInputs[1]!, { target: { value: 'REGION' } })
    fireEvent.change(valInputs[1]!, { target: { value: 'us-east' } })
    expect(onChange).toHaveBeenLastCalledWith({ ENV: 'prod', REGION: 'us-east' })

    // Invalid value displays error
    fireEvent.change(valInputs[1]!, { target: { value: 'bad value' } })
    expect(screen.getByRole('alert')).toHaveTextContent('No spaces allowed')

    // Enter on last value input adds a third row
    fireEvent.keyDown(valInputs[1]!, { key: 'Enter' })
    expect(screen.getAllByPlaceholderText('Enter key...')).toHaveLength(3)
  })

  it('AppSchemaForm validates required, number/integer bounds, enum labels, arrays, nested objects, and additionalProperties', () => {
    const schema: AppJsonSchema = {
      type: 'object',
      required: ['name', 'retries'],
      properties: {
        name: { type: 'string', title: 'Service Name' },
        tier: { type: 'string', title: 'Tier', enum: ['std', 'pro'] },
        retries: { type: 'integer', title: 'Retries', minimum: 1, maximum: 5 },
        enabled: { type: 'boolean', title: 'Enabled' },
        tags: { type: 'array', title: 'Tags', items: { type: 'string' } },
        limits: {
          type: 'object',
          title: 'Limits',
          required: ['timeout'],
          properties: {
            timeout: { type: 'number', title: 'Timeout', minimum: 10 },
          },
        },
        headers: {
          type: 'object',
          title: 'Headers',
          additionalProperties: { type: 'string' },
        },
      },
    }

    const errors = validateSchemaValue(schema, {
      name: '',
      retries: 1.5,
      limits: { timeout: 2 },
    })
    expect(errors.name).toBe('This field is required')
    expect(errors.retries).toBe('Must be a whole number')
    expect(errors['limits.timeout']).toBe('Must be at least 10')

    const onChange = vi.fn()
    const onValidChange = vi.fn()
    wrap(
      <AppSchemaForm
        schema={schema}
        value={{
          name: 'worker',
          tier: 'pro',
          retries: 3,
          enabled: true,
          tags: ['v1'],
          limits: { timeout: 30 },
          headers: { 'x-a': '1' },
        }}
        onChange={onChange}
        onValidChange={onValidChange}
        enumLabels={{ tier: { std: 'Standard', pro: 'Professional' } }}
      />,
    )

    expect(onValidChange).toHaveBeenCalledWith(true, {})
    expect(screen.getByDisplayValue('worker')).toBeInTheDocument()
    expect(screen.getByText('Professional')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Service Name/i), { target: { value: 'api-worker' } })
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ name: 'api-worker' }))
  })
})

describe('GKit v0.9.0 Notification Center & Stick-to-Bottom', () => {
  it('AppNotificationTrigger renders capped unread pill and count-aware aria-label', () => {
    const onOpen = vi.fn()
    const { container, rerender } = wrap(<AppNotificationTrigger count={128} maxCount={99} onOpen={onOpen} />)
    const btn = screen.getByRole('button', { name: 'Notifications (128 unread)' })
    expect(container.querySelector('[data-slot="notification-badge"]')).toHaveTextContent('99+')
    fireEvent.click(btn)
    expect(onOpen).toHaveBeenCalledTimes(1)

    rerender(
      <WorkbenchUiProvider locale="zh-CN">
        <AppNotificationTrigger count={3} onOpen={onOpen} active />
      </WorkbenchUiProvider>,
    )
    const zhBtn = screen.getByRole('button', { name: '通知（3 条未读）' })
    expect(zhBtn).toHaveAttribute('aria-expanded', 'true')
  })

  it('AppNotificationDrawer groups items by date, filters unread-only, and triggers mark-read actions', () => {
    const now = Date.now()
    const yesterday = now - 24 * 60 * 60 * 1000
    const earlier = now - 5 * 24 * 60 * 60 * 1000
    const items: AppNotificationItem[] = [
      { id: 'n1', title: 'Build passed', createdAt: now, read: false, category: 'CI', tone: 'success' },
      { id: 'n2', title: 'Old alert', createdAt: yesterday, read: true },
      { id: 'n3', title: 'Archive ready', createdAt: earlier, read: false },
    ]
    const onMarkRead = vi.fn()
    const onMarkAllRead = vi.fn()

    wrap(
      <AppNotificationDrawer
        open
        onOpenChange={() => {}}
        items={items}
        onMarkRead={onMarkRead}
        onMarkAllRead={onMarkAllRead}
      />,
    )

    expect(screen.getByText('Today')).toBeInTheDocument()
    expect(screen.getByText('Yesterday')).toBeInTheDocument()
    expect(screen.getByText('Earlier')).toBeInTheDocument()

    // Toggle unread-only filter
    fireEvent.click(screen.getByRole('switch', { name: 'Unread only' }))
    expect(screen.queryByText('Old alert')).not.toBeInTheDocument()
    expect(screen.getByText('Build passed')).toBeInTheDocument()

    // Mark single & mark all
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark read' })[0]!)
    expect(onMarkRead).toHaveBeenCalledWith('n1')

    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
    expect(onMarkAllRead).toHaveBeenCalledTimes(1)
  })

  it('useStickToBottom tracks bottom proximity, flags hasNew without yanking, and preserves prepend anchor', () => {
    const el = document.createElement('div')
    let scrollHeight = 500
    const clientHeight = 200
    let scrollTop = 300
    Object.defineProperties(el, {
      scrollHeight: { get: () => scrollHeight, configurable: true },
      clientHeight: { get: () => clientHeight, configurable: true },
      scrollTop: {
        get: () => scrollTop,
        set: (v: number) => {
          scrollTop = v
        },
        configurable: true,
      },
    })
    const ref = { current: el }

    const { result, rerender } = renderHook(
      ({ count }: { count: number }) => useStickToBottom(ref, { threshold: 40, contentDeps: [count] }),
      { initialProps: { count: 1 } },
    )

    expect(result.current.isNearBottom).toBe(true)
    expect(result.current.hasNew).toBe(false)

    // Scroll user up away from bottom
    act(() => {
      scrollTop = 50
      el.dispatchEvent(new Event('scroll'))
    })
    expect(result.current.isNearBottom).toBe(false)

    // Append content while scrolled up -> does NOT yank scrollTop, sets hasNew
    scrollHeight = 700
    rerender({ count: 2 })
    expect(scrollTop).toBe(50)
    expect(result.current.hasNew).toBe(true)

    // preserveAnchor restores scroll offset delta when prepending
    act(() => {
      result.current.preserveAnchor(() => {
        scrollHeight = 850
      })
    })
    expect(scrollTop).toBe(200)

    // scrollToBottom jumps to bottom and clears hasNew
    act(() => {
      result.current.scrollToBottom()
    })
    expect(scrollTop).toBe(850)
    expect(result.current.isNearBottom).toBe(true)
    expect(result.current.hasNew).toBe(false)
    expect(clientHeight).toBe(200)
  })

  it('ActivityQueueDrawer StreamingLogViewer opens logs and displays Jump to latest when scrolled up with new logs', () => {
    const { rerender } = wrap(
      <ActivityQueueDrawer
        open
        onOpenChange={() => {}}
        items={[
          {
            id: 'job-stream',
            title: 'Compile',
            status: 'running',
            logs: ['line 1', 'line 2'],
          },
        ]}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Logs' }))
    const viewport = document.querySelector(
      '[data-slot="streaming-log-viewer"] [data-radix-scroll-area-viewport]',
    ) as HTMLElement
    expect(viewport).not.toBeNull()

    Object.defineProperties(viewport, {
      scrollHeight: { value: 600, configurable: true },
      clientHeight: { value: 160, configurable: true },
      scrollTop: { value: 10, writable: true, configurable: true },
    })

    act(() => {
      viewport.dispatchEvent(new Event('scroll'))
    })

    rerender(
      <WorkbenchUiProvider locale="en">
        <ActivityQueueDrawer
          open
          onOpenChange={() => {}}
          items={[
            {
              id: 'job-stream',
              title: 'Compile',
              status: 'running',
              logs: ['line 1', 'line 2', 'line 3'],
            },
          ]}
        />
      </WorkbenchUiProvider>,
    )

    const scrollToSpy = vi.fn(({ top }: { top?: number }) => {
      if (typeof top === 'number') viewport.scrollTop = top
    })
    viewport.scrollTo = scrollToSpy as unknown as typeof viewport.scrollTo

    const jumpBtn = screen.getByRole('button', { name: 'Jump to latest' })
    expect(jumpBtn).toBeInTheDocument()
    fireEvent.click(jumpBtn)
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 600, behavior: 'smooth' })
    expect(viewport.scrollTop).toBe(600)
    expect(screen.queryByRole('button', { name: 'Jump to latest' })).not.toBeInTheDocument()
  })
})

describe('GKit v0.9.0 Tree, Dropzone, UploadQueue, Meter, Markdown, Expandable, Refresh & Export', () => {
  it('AppTreeView implements WAI-ARIA keyboard navigation and search filtering', () => {
    const nodes: AppTreeNode[] = [
      {
        id: 'src',
        label: 'src',
        children: [
          { id: 'ui', label: 'components' },
          { id: 'hooks', label: 'hooks' },
        ],
      },
      { id: 'readme', label: 'README.md' },
    ]
    const onSelect = vi.fn()
    wrap(<AppTreeView nodes={nodes} searchable onSelect={onSelect} />)

    const tree = screen.getByRole('tree', { name: 'Tree view' })
    expect(tree).toBeInTheDocument()

    const srcItem = screen.getByRole('treeitem', { name: 'src' })
    expect(srcItem).toHaveAttribute('aria-expanded', 'false')
    expect(srcItem).toHaveAttribute('aria-level', '1')

    // ArrowRight expands collapsed branch
    srcItem.focus()
    fireEvent.keyDown(srcItem, { key: 'ArrowRight' })
    expect(srcItem).toHaveAttribute('aria-expanded', 'true')
    const uiItem = screen.getByRole('treeitem', { name: 'components' })
    expect(uiItem).toHaveAttribute('aria-level', '2')

    // ArrowDown + Enter selects child
    fireEvent.keyDown(srcItem, { key: 'ArrowDown' })
    fireEvent.keyDown(uiItem, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledWith('ui', expect.objectContaining({ id: 'ui' }))

    // Search filters tree and auto-expands matches
    fireEvent.change(screen.getByPlaceholderText('Filter nodes...'), { target: { value: 'hooks' } })
    expect(screen.getByRole('treeitem', { name: 'hooks' })).toBeInTheDocument()
    expect(screen.queryByRole('treeitem', { name: 'README.md' })).not.toBeInTheDocument()
  })

  it('AppDropzone & validateDropzoneFiles report structured rejections and accept valid drops', () => {
    const smallPng = new File(['abc'], 'icon.png', { type: 'image/png' })
    const bigPng = new File([new Uint8Array(200)], 'huge.png', { type: 'image/png' })
    const badTxt = new File(['hi'], 'note.txt', { type: 'text/plain' })
    const extraPng = new File(['xyz'], 'second.png', { type: 'image/png' })

    const validated = validateDropzoneFiles([smallPng, bigPng, badTxt, extraPng], {
      accept: 'image/png',
      maxSizeBytes: 50,
      maxFiles: 1,
    })
    expect(validated.accepted).toEqual([smallPng])
    expect(validated.rejected.map((r) => r.reason)).toEqual(['too-large', 'invalid-type', 'too-many'])

    const onFiles = vi.fn()
    const onReject = vi.fn()
    wrap(<AppDropzone accept=".png" maxSizeBytes={50} onFiles={onFiles} onReject={onReject} />)
    const dropzone = screen.getByRole('button', { name: /Drop files here or click to browse/i })
    fireEvent.drop(dropzone, { dataTransfer: { files: [smallPng, badTxt] } })
    expect(onFiles).toHaveBeenCalledWith([smallPng])
    expect(onReject).toHaveBeenCalledWith([expect.objectContaining({ reason: 'invalid-type' })])
  })

  it('useUploadQueue enforces concurrency, tracks progress/retry, and cancels via AbortController', async () => {
    const resolvers: Array<() => void> = []
    let failFirst = true
    const seenSignals: AbortSignal[] = []

    const { result } = renderHook(() =>
      useUploadQueue<string>({
        concurrency: 1,
        upload: (file, { signal, setProgress }) =>
          new Promise<string>((resolve, reject) => {
            seenSignals.push(signal)
            setProgress(50)
            signal.addEventListener('abort', () => reject(new Error('aborted')))
            resolvers.push(() => {
              if (failFirst && file.name === 'a.txt') {
                failFirst = false
                reject(new Error('network'))
              } else {
                resolve(`ok:${file.name}`)
              }
            })
          }),
      }),
    )

    const f1 = new File(['1'], 'a.txt', { type: 'text/plain' })
    const f2 = new File(['2'], 'b.txt', { type: 'text/plain' })
    const f3 = new File(['3'], 'c.txt', { type: 'text/plain' })

    act(() => {
      result.current.enqueue([f1, f2, f3])
    })

    expect(result.current.pendingCount).toBe(3)
    expect(result.current.items.map((i) => i.status)).toEqual(['uploading', 'queued', 'queued'])

    // Fail first item -> second starts automatically
    await act(async () => {
      resolvers.shift()?.()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.failedCount).toBe(1)
    })

    // Complete second item -> third starts
    await act(async () => {
      resolvers.shift()?.()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.items.find((i) => i.file.name === 'b.txt')?.status).toBe('ready')
    })

    // Cancel active third item via remove -> aborts signal
    const thirdId = result.current.items.find((i) => i.file.name === 'c.txt')!.id
    act(() => {
      result.current.remove(thirdId)
    })
    expect(seenSignals[2]?.aborted).toBe(true)

    // Retry failed first item -> succeeds
    const firstId = result.current.items.find((i) => i.file.name === 'a.txt')!.id
    act(() => {
      result.current.retry(firstId)
    })
    await act(async () => {
      resolvers.pop()?.()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.items.find((i) => i.file.name === 'a.txt')?.status).toBe('ready')
    })

    act(() => {
      result.current.clearCompleted()
    })
    expect(result.current.items).toHaveLength(0)
  })

  it('AppMeter renders accessible role=meter and threshold-based tones', () => {
    expect(resolveMeterTone(30, { warn: 70, danger: 90 })).toBe('default')
    expect(resolveMeterTone(75, { warn: 70, danger: 90 })).toBe('warning')
    expect(resolveMeterTone(95, { warn: 70, danger: 90 })).toBe('danger')

    wrap(
      <AppMeter
        label="Disk usage"
        value={92}
        max={100}
        thresholds={{ warn: 70, danger: 90 }}
        formatValue={(v, m) => `${v}/${m} GB`}
      />,
    )
    const meter = screen.getByRole('meter', { name: 'Disk usage' })
    expect(meter).toHaveAttribute('aria-valuenow', '92')
    expect(meter).toHaveAttribute('aria-valuemax', '100')
    expect(meter).toHaveAttribute('aria-valuetext', '92/100 GB')
    expect(meter.closest('[data-slot="meter"]')).toHaveAttribute('data-tone', 'danger')
  })

  it('AppMarkdown renders safe AST nodes (headings, lists, code, GFM table, safe links) and blocks unsafe protocols', () => {
    const md = [
      '# Title',
      '',
      'Paragraph with **bold**, *italic*, ~~strike~~, and `inline`.',
      '',
      '[Safe](https://example.com/docs) and [Evil](javascript:alert(1)) and [Mail](mailto:hi@example.com)',
      '',
      '> Quoted note',
      '',
      '- Item A',
      '- Item B',
      '',
      '1. First',
      '2. Second',
      '',
      '---',
      '',
      '| Name | Score |',
      '| :--- | ---: |',
      '| Alpha | 98 |',
      '',
      '```ts',
      'const ok = true',
      '```',
    ].join('\n')

    expect(parseMarkdownAst(md).some((b) => b.type === 'table')).toBe(true)
    const { container } = wrap(<AppMarkdown content={md} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Title' })).toBeInTheDocument()
    const safeLink = screen.getByRole('link', { name: 'Safe' })
    expect(safeLink).toHaveAttribute('href', 'https://example.com/docs')
    expect(safeLink).toHaveAttribute('rel', 'noopener noreferrer')

    // Unsafe javascript: URL rendered as plain text, not an <a>
    expect(screen.queryByRole('link', { name: 'Evil' })).not.toBeInTheDocument()
    expect(container.textContent).toContain('Evil')
    expect(container.querySelector('table')).not.toBeNull()
    expect(container.querySelector('blockquote')).not.toBeNull()
    expect(container.querySelector('hr')).not.toBeNull()
    expect(screen.getByText('ts')).toBeInTheDocument()
  })

  it('AppExpandableContent and useCollapsibleHeight toggle clamped height cleanly', () => {
    const el = document.createElement('div')
    Object.defineProperty(el, 'scrollHeight', { value: 420, configurable: true })
    const ref = { current: el }

    const { result } = renderHook(() => useCollapsibleHeight(ref, { maxHeight: 120 }))
    expect(result.current.overflowing).toBe(true)
    expect(result.current.expanded).toBe(false)

    act(() => {
      result.current.toggle()
    })
    expect(result.current.expanded).toBe(true)

    const origScrollHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight')
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { value: 400, configurable: true })
    try {
      wrap(
        <AppExpandableContent maxHeight={100}>
          <p>Long body</p>
        </AppExpandableContent>,
      )
      const toggleBtn = screen.getByRole('button', { name: 'Show more' })
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(toggleBtn)
      expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
    } finally {
      if (origScrollHeight) {
        Object.defineProperty(HTMLElement.prototype, 'scrollHeight', origScrollHeight)
      }
    }
  })

  it('useAutoRefresh pauses when hidden, useDebouncedValue delays updates, and AppRefreshActions wires autoRefresh', () => {
    vi.useFakeTimers()
    const onRefresh = vi.fn()
    let visibility: DocumentVisibilityState = 'visible'
    Object.defineProperty(document, 'visibilityState', {
      get: () => visibility,
      configurable: true,
    })

    renderHook(() => useAutoRefresh({ enabled: true, intervalMs: 1000, pauseWhenHidden: true, onRefresh }))

    vi.advanceTimersByTime(1000)
    expect(onRefresh).toHaveBeenCalledTimes(1)

    // Hide document -> timer pauses
    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(3000)
    expect(onRefresh).toHaveBeenCalledTimes(1)

    // Show document -> timer resumes
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(1000)
    expect(onRefresh).toHaveBeenCalledTimes(2)

    // useDebouncedValue
    const { result: debounced, rerender } = renderHook(({ val }: { val: string }) => useDebouncedValue(val, 250), {
      initialProps: { val: 'a' },
    })
    rerender({ val: 'ab' })
    expect(debounced.current).toBe('a')
    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(debounced.current).toBe('ab')

    // AppRefreshActions autoRefresh selector
    const onIntervalChange = vi.fn()
    wrap(
      <AppRefreshActions
        loading={false}
        onRefresh={onRefresh}
        autoRefresh={{ intervalMs: 10_000, onIntervalChange }}
      />,
    )
    expect(screen.getByRole('combobox', { name: 'Auto refresh' })).toBeInTheDocument()
  })

  it('exportRowsAsCsv neutralizes formula injection and escapes RFC-4180 cells; exportRowsAsJson & AppTableExportMenu work', () => {
    expect(neutralizeCsvFormula('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
    expect(neutralizeCsvFormula('+cmd')).toBe("'+cmd")
    expect(neutralizeCsvFormula('-1+1')).toBe("'-1+1")
    expect(neutralizeCsvFormula('@evil')).toBe("'@evil")
    expect(neutralizeCsvFormula('\tcmd')).toBe("'\tcmd")
    expect(neutralizeCsvFormula('\rcmd')).toBe("'\rcmd")
    expect(escapeCsvCell('Hello, "world"')).toBe('"Hello, ""world"""')

    const rows = [
      { name: '=HYPERLINK("http://x")', note: 'line1, "quoted"' },
      { name: 'normal', note: '+123' },
    ]
    const csv = exportRowsAsCsv(rows, {
      columns: [
        { key: 'name', header: 'Name' },
        { key: 'note', header: 'Note' },
      ],
      download: false,
    })
    expect(csv).toBe('Name,Note\r\n"\'=HYPERLINK(""http://x"")","line1, ""quoted"""\r\nnormal,\'+123')

    const json = exportRowsAsJson(rows, { download: false })
    expect(JSON.parse(json)).toEqual(rows)

    const onExport = vi.fn()
    wrap(<AppTableExportMenu rows={rows} filename="metrics" onExport={onExport} />)
    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled()
  })
})
