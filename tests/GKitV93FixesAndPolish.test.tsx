import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Suspense, useState, type ComponentType } from 'react'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GOVERNANCE_PRESETS,
  checkI18nGovernance,
  checkThemeTokenGovernance,
  runSelectedGovernanceChecks,
} from '../src/checks/index.js'
import { AppCodeEditor } from '../src/editor/index.js'
import {
  ActivityQueueDrawer,
  AppCombobox,
  AppCommandPalette,
  AppDataTable,
  AppDropzone,
  AppErrorBoundary,
  AppFloatingBatchBar,
  AppListPanel,
  AppMarkdown,
  AppNotificationDrawer,
  AppResponsivePage,
  AppSchemaForm,
  AppSplitWorkbenchShell,
  AppTableColumnSettings,
  AppToaster,
  AppTreeView,
  AppWorkbenchShell,
  Button,
  Card,
  CardContent,
  CardHeader,
  ConfirmDialog,
  ConfirmDialogProvider,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  StickyFormSaveBar,
  ToastProvider,
  WorkbenchUiProvider,
  installChunkErrorRecovery,
  lazyWithChunkRecovery,
  resetChunkRecoveryState,
  sanitizeRichHtml,
  useConfirm,
  useConfirmWithReason,
  useDataTableSelection,
  useEventStreamInvalidation,
  useReleaseUpdateController,
  useTableColumnSettings,
  useToastActions,
  useUploadQueue,
  validateSchemaValue,
  type DataTableColumn,
} from '../src/index.js'
import { AppCompareLightbox, MediaViewportCanvas } from '../src/media/index.js'
import { ShortcutProvider } from '../src/platform/shortcuts/react.js'
import type { EventStreamClient, RealtimeConnectionStatus, RealtimeInvalidation } from '../src/realtime/index.js'
import { DEFAULT_CONTRAST_AUDIT_PAIRS } from '../src/theme/index.js'

const tempDirs: string[] = []

function makeTempProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-v093-'))
  tempDirs.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content, 'utf8')
  }
  return dir
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (idx: number) => Array.from(map.keys())[idx] ?? null,
    removeItem: (key: string) => {
      map.delete(key)
    },
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
  }
}

afterEach(() => {
  resetChunkRecoveryState()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('GKit v0.9.3 P0 Fixes', () => {
  it('P0-1: resolves cross-file split locale sub-catalogs with cycle guard and deduplicates i18n-key-parity in pre-build', async () => {
    const root = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';\n@import '@gewuyou/gkit-ui/styles.css';`,
      'src/locales/zh/common.ts': `export const zhCommon = { ok: '确定', cancel: '取消' } as const`,
      'src/locales/zh/nav.ts': `import { zhCommon } from './common.js'\nexport default { home: '首页', back: zhCommon.cancel } as const`,
      'src/locales/zh/nested/index.ts': `export const zhNested = { deep: '深层 {count}' } as const`,
      'src/locales/zh/reexport.ts': `export { zhNested as nestedGroup } from './nested'`,
      'src/locales/zh/cycleA.ts': `import { cycleB } from './cycleB'\nexport const cycleA = { a: '甲', ...cycleB } as const`,
      'src/locales/zh/cycleB.ts': `import { cycleA } from './cycleA'\nexport const cycleB = { b: '乙', ...cycleA } as const`,
      'src/locales/zh-CN.ts': `
        import { zhCommon } from './zh/common'
        import zhNav from './zh/nav.js'
        import * as reexp from './zh/reexport'
        import { cycleA } from './zh/cycleA'
        export const zhCN = {
          ...zhCommon,
          nav: zhNav,
          nested: reexp.nestedGroup,
          cycle: cycleA,
          onlyInZh: '仅中文',
        } as const
      `,
      'src/locales/en/common.ts': `export const enCommon = { ok: 'OK', cancel: 'Cancel' } as const`,
      'src/locales/en/nav.ts': `import { enCommon } from './common'\nexport default { home: 'Home', back: enCommon.cancel } as const`,
      'src/locales/en/nested/index.ts': `export const enNested = { deep: 'Deep {count}' } as const`,
      'src/locales/en/cycle.ts': `export const enCycle = { a: 'A', b: 'B' } as const`,
      'src/locales/en.ts': `
        import { enCommon } from './en/common'
        import enNav from './en/nav'
        import { enNested } from './en/nested'
        import { enCycle } from './en/cycle'
        export const en = {
          ...enCommon,
          nav: enNav,
          nested: enNested,
          cycle: enCycle,
        } as const
      `,
    })

    const i18nViolations = checkI18nGovernance(root)
    expect(i18nViolations).toHaveLength(1)
    expect(i18nViolations[0]?.rule).toBe('i18n-key-parity')
    expect(i18nViolations[0]?.message).toContain('onlyInZh')

    const preBuild = await runSelectedGovernanceChecks(root, GOVERNANCE_PRESETS['pre-build'])
    expect(preBuild.i18n.filter((v) => v.rule === 'i18n-key-parity')).toHaveLength(1)
    expect(preBuild.ui.filter((v) => v.rule === 'i18n-key-parity')).toHaveLength(0)
  })

  it('P0-2: expands DEFAULT_CONTRAST_AUDIT_PAIRS and audits all accent presets across light/dark/calibrated surfaces', () => {
    const pairNames = DEFAULT_CONTRAST_AUDIT_PAIRS.map((p) => p.name)
    expect(pairNames).toContain('danger on danger-soft-hover')
    expect(pairNames).toContain('primary-text on primary-soft')
    expect(pairNames).toContain('primary-text on primary-soft-strong')
    expect(pairNames).toContain('success on success-soft')
    expect(pairNames).toContain('warning on warning-soft')
    expect(pairNames).toContain('info on info-soft')

    const cleanRoot = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';`,
    })
    expect(checkThemeTokenGovernance(cleanRoot)).toEqual([])

    const brokenAccentRoot = makeTempProject({
      'src/styles/tokens.css': `
        :root[data-accent='sakura'] {
          --app-primary-text: #e2809d;
        }
      `,
    })
    const violations = checkThemeTokenGovernance(brokenAccentRoot)
    const contrastFails = violations.filter((v) => v.rule === 'contrast-aa-violation')
    expect(contrastFails.some((v) => v.message.includes('light/sakura'))).toBe(true)
    expect(contrastFails.some((v) => v.message.includes('light-calibrated/sakura'))).toBe(true)
  })

  it('P0-3: AppCodeEditor stops Mod+S propagation, supports Shift+Tab outdent, indentWithTab=false, and Escape-releases-Tab', () => {
    const onSave = vi.fn()
    const parentKeyDown = vi.fn()

    function Harness({ indentWithTab = true }: { indentWithTab?: boolean }) {
      const [val, setVal] = useState('  hello')
      return (
        <div onKeyDown={parentKeyDown}>
          <AppCodeEditor value={val} onChange={setVal} onSave={onSave} indentWithTab={indentWithTab} />
        </div>
      )
    }

    const { rerender } = render(
      <WorkbenchUiProvider>
        <Harness />
      </WorkbenchUiProvider>,
    )

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement

    // Mod+S calls onSave and does not leak to parent listener
    fireEvent.keyDown(textarea, { key: 's', ctrlKey: true })
    expect(onSave).toHaveBeenCalledWith('  hello')
    expect(parentKeyDown).not.toHaveBeenCalled()

    // Shift+Tab outdents 2 spaces
    textarea.setSelectionRange(7, 7)
    fireEvent.keyDown(textarea, { key: 'Tab', shiftKey: true })
    expect(textarea.value).toBe('hello')

    // Escape releases Tab focus mode
    expect(screen.getByTestId('code-editor-tab-hint')).toHaveAttribute('data-tab-released', 'false')
    fireEvent.keyDown(textarea, { key: 'Escape' })
    expect(screen.getByTestId('code-editor-tab-hint')).toHaveAttribute('data-tab-released', 'true')

    // Tab while released is NOT prevented and does not insert spaces
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    textarea.dispatchEvent(tabEvent)
    expect(tabEvent.defaultPrevented).toBe(false)
    expect(textarea.value).toBe('hello')

    // Blur resets released state
    fireEvent.blur(textarea)
    expect(screen.getByTestId('code-editor-tab-hint')).toHaveAttribute('data-tab-released', 'false')

    // indentWithTab={false} hides hint and lets Tab pass through
    rerender(
      <WorkbenchUiProvider>
        <Harness indentWithTab={false} />
      </WorkbenchUiProvider>,
    )
    expect(screen.queryByTestId('code-editor-tab-hint')).not.toBeInTheDocument()
    const tabEvent2 = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    textarea.dispatchEvent(tabEvent2)
    expect(tabEvent2.defaultPrevented).toBe(false)
  })

  it('P0-4: sanitizeRichHtml prevents nested raw-text escape, strips class by default, supports opt-in classes, and keeps AppMarkdown intact', () => {
    expect(sanitizeRichHtml('<svg><script>alert(1)</svg>leaked</script></svg>')).toBe('')
    expect(sanitizeRichHtml('<math><style>x</math>leaked</style></math>')).toBe('')
    expect(sanitizeRichHtml('<svg><script>x</svg>leak</script></svg><p>safe</p>')).toBe('<p>safe</p>')

    // Blanket class stripped by default
    expect(sanitizeRichHtml('<p class="evil-class prose-lg">Hello</p>')).toBe('<p>Hello</p>')

    // Opt-in allowClasses preserves classes
    expect(sanitizeRichHtml('<p class="custom-a custom-b">Hello</p>', { allowClasses: true })).toBe(
      '<p class="custom-a custom-b">Hello</p>',
    )

    // allowedClassPrefixes filters tokens cleanly
    expect(
      sanitizeRichHtml('<p class="evil prose-sm language-ts">Code</p>', {
        allowedClassPrefixes: ['prose-', 'language-'],
      }),
    ).toBe('<p class="prose-sm language-ts">Code</p>')
    expect(
      sanitizeRichHtml('<p class="evil-only">Text</p>', {
        allowedClassPrefixes: ['prose-'],
      }),
    ).toBe('<p>Text</p>')

    // AppMarkdown keeps its own internal prose/code/table classes intact
    const { container } = render(
      <WorkbenchUiProvider>
        <AppMarkdown content={'# Title\n\nUse `inline` code.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |'} />
      </WorkbenchUiProvider>,
    )
    expect(container.querySelector('h1')?.className).toContain('font-semibold')
    expect(container.querySelector('code')?.className).toContain('font-mono')
    expect(container.querySelector('table')?.className).toContain('border-collapse')
  })
})

describe('GKit v0.9.3 P1 Component, Shell & Media Fixes', () => {
  it('P1-5: AppWorkbenchShell supports render-prop brand/sidebarFooter and passes effective collapsed to renderLink', () => {
    const seenCollapsed: boolean[] = []
    render(
      <WorkbenchUiProvider>
        <AppWorkbenchShell
          navGroups={[{ id: 'main', items: [{ id: 'home', to: '/', label: 'Home' }] }]}
          pathname="/"
          pageTitle="Overview"
          sidebarCollapsed
          brand={({ collapsed }) => <span data-testid="brand-slot">{collapsed ? 'MINI' : 'FULL'}</span>}
          sidebarFooter={({ collapsed }) => <span data-testid="footer-slot">{collapsed ? 'F-COL' : 'F-EXP'}</span>}
          renderLink={({ to, collapsed, className, children }) => {
            if (collapsed !== undefined) seenCollapsed.push(collapsed)
            return (
              <a href={to} className={className} data-collapsed-prop={String(collapsed)}>
                {children}
              </a>
            )
          }}
        >
          <div>Body</div>
        </AppWorkbenchShell>
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('brand-slot')).toHaveTextContent('MINI')
    expect(screen.getByTestId('footer-slot')).toHaveTextContent('F-COL')
    expect(seenCollapsed).toContain(true)
  })

  it('P1-6: AppTableColumnSettings syncs visibility with AppDataTable measured mode inside AppListPanel', () => {
    interface Row {
      id: string
      name: string
    }
    const cols: readonly DataTableColumn<Row>[] = [
      { key: 'id', label: 'ID', render: (r) => r.id },
      { key: 'name', label: 'Name', render: (r) => r.name },
    ]
    const rows: Row[] = [{ id: '1', name: 'Alpha' }]

    function PanelHarness({ viewMode }: { viewMode: 'table' | 'cards' }) {
      const ctrl = useTableColumnSettings('v093-sync-test', cols)
      return (
        <AppListPanel toolbar={<AppTableColumnSettings controller={ctrl} hideBelow="lg" />}>
          <AppDataTable
            columns={cols}
            columnSettings={ctrl}
            rows={rows}
            rowKey={(r) => r.id}
            viewMode={viewMode}
            mobileCardsTestId="sync-cards"
            renderMobileCard={(r) => <div>{r.name}</div>}
          />
        </AppListPanel>
      )
    }

    const { rerender } = render(
      <WorkbenchUiProvider>
        <PanelHarness viewMode="cards" />
      </WorkbenchUiProvider>,
    )
    expect(screen.queryByRole('button', { name: 'Columns' })).not.toBeInTheDocument()

    rerender(
      <WorkbenchUiProvider>
        <PanelHarness viewMode="table" />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('button', { name: 'Columns' })).toBeInTheDocument()
  })

  it('P1-7: StickyFormSaveBar supports form and submitType="submit" for native form validation', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    render(
      <WorkbenchUiProvider>
        <form id="settings-form" onSubmit={onSubmit}>
          <input name="name" defaultValue="Studio" />
        </form>
        <StickyFormSaveBar visible form="settings-form" submitType="submit" saveLabel="Save Changes" />
      </WorkbenchUiProvider>,
    )
    const btn = screen.getByRole('button', { name: 'Save Changes' })
    expect(btn).toHaveAttribute('type', 'submit')
    expect(btn).toHaveAttribute('form', 'settings-form')
    fireEvent.click(btn)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('P1-8: ActivityQueueDrawer renders topSlot, loading skeletons, and error alert', () => {
    render(
      <WorkbenchUiProvider>
        <ActivityQueueDrawer
          open
          onOpenChange={() => {}}
          items={[]}
          topSlot={<div data-testid="launcher-slot">Quick Launch</div>}
          loading
          error="Queue backend unreachable"
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('launcher-slot')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Queue backend unreachable')
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThanOrEqual(3)
  })

  it('P1-9: MediaViewportCanvas controlled fitMode, AppCompareLightbox pin sync + dailies nav, and media styles light reset', () => {
    const onFitModeChange = vi.fn()
    render(
      <WorkbenchUiProvider>
        <MediaViewportCanvas fitMode={true} onFitModeChange={onFitModeChange}>
          <img src="/a.png" alt="sample" />
        </MediaViewportCanvas>
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('media-viewport-stage')).toHaveAttribute('data-fit-mode', 'true')
    fireEvent.click(screen.getByRole('button', { name: '100%' }))
    expect(onFitModeChange).toHaveBeenCalledWith(false)

    const onPinSelect = vi.fn()
    const onPrev = vi.fn()
    const onNext = vi.fn()
    render(
      <WorkbenchUiProvider>
        <AppCompareLightbox
          open
          onOpenChange={() => {}}
          asset={{ name: 'Hero Walk', afterUrl: '/after.png', beforeUrl: '/before.png' }}
          pins={[
            { id: 'p1', x: 0.2, y: 0.3 },
            { id: 'p2', x: 0.7, y: 0.5 },
          ]}
          activePinId="p2"
          onPinSelect={onPinSelect}
          onPrevAsset={onPrev}
          onNextAsset={onNext}
          positionLabel="2 / 8"
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('compare-position-label')).toHaveTextContent('2 / 8')
    fireEvent.click(screen.getByRole('button', { name: 'Previous asset' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next asset' }))
    expect(onPrev).toHaveBeenCalledTimes(1)
    expect(onNext).toHaveBeenCalledTimes(1)

    const pin1 = document.querySelector('[data-pin-id="p1"]') as HTMLButtonElement
    const pin2 = document.querySelector('[data-pin-id="p2"]') as HTMLButtonElement
    expect(pin1).toHaveAttribute('aria-pressed', 'false')
    expect(pin2).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(pin1)
    expect(onPinSelect).toHaveBeenCalledWith('p1')

    const mediaCss = fs.readFileSync(path.resolve(process.cwd(), 'src/media/styles.css'), 'utf8')
    expect(mediaCss).toContain("[data-appearance-scope][data-theme='light']")
  })

  it('P1-10: AppSplitWorkbenchShell persists leftOpen/rightOpen under storageKey', () => {
    window.localStorage.removeItem('split-v093:leftOpen')
    window.localStorage.removeItem('split-v093:rightOpen')

    const { unmount } = render(
      <WorkbenchUiProvider>
        <AppSplitWorkbenchShell
          title="Studio"
          storageKey="split-v093"
          leftRail={<div>Left</div>}
          rightInspector={<div>Right</div>}
        >
          <div>Center</div>
        </AppSplitWorkbenchShell>
      </WorkbenchUiProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Toggle left rail' }))
    expect(window.localStorage.getItem('split-v093:leftOpen')).toBe('false')
    unmount()

    render(
      <WorkbenchUiProvider>
        <AppSplitWorkbenchShell
          title="Studio"
          storageKey="split-v093"
          leftRail={<div>Left</div>}
          rightInspector={<div>Right</div>}
        >
          <div>Center</div>
        </AppSplitWorkbenchShell>
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('button', { name: 'Toggle left rail' })).toHaveAttribute('aria-pressed', 'false')
    window.localStorage.removeItem('split-v093:leftOpen')
    window.localStorage.removeItem('split-v093:rightOpen')
  })

  it('P1-11: ConfirmDialog shows loading & reason validation hint, unique shortcut boundaries, and useConfirmWithReason async flow', async () => {
    const onConfirmSpy = vi.fn()
    render(
      <WorkbenchUiProvider>
        <ShortcutProvider>
          <Dialog open onOpenChange={() => {}}>
            <DialogContent>
              <DialogTitle>Outer</DialogTitle>
              <DialogDescription>Outer desc</DialogDescription>
            </DialogContent>
          </Dialog>
          <ConfirmDialog
            open
            onOpenChange={() => {}}
            title="Confirm Delete"
            description="Irreversible"
            loading={false}
            reasonField={{ label: 'Reason', required: true, minLength: 4 }}
            onConfirm={onConfirmSpy}
          />
        </ShortcutProvider>
      </WorkbenchUiProvider>,
    )

    expect(screen.getByTestId('confirm-reason-hint')).toHaveTextContent('at least 4 characters')

    // Imperative useConfirmWithReason + async loading
    let resolveAsync!: () => void
    let resultPromise!: Promise<{ confirmed: boolean; reason: string }>
    let boolPromise!: Promise<boolean>

    function Trigger() {
      const confirmWithReason = useConfirmWithReason()
      const confirm = useConfirm()
      return (
        <>
          <button
            type="button"
            onClick={() => {
              resultPromise = confirmWithReason({
                title: 'Archive?',
                description: 'Confirm archive',
                reasonField: { label: 'Archive reason', required: true },
                onConfirm: () =>
                  new Promise<void>((res) => {
                    resolveAsync = res
                  }),
              })
            }}
          >
            Ask Reason
          </button>
          <button
            type="button"
            onClick={() => {
              boolPromise = confirm({ title: 'Simple?', description: 'Just bool' })
            }}
          >
            Ask Bool
          </button>
        </>
      )
    }

    render(
      <WorkbenchUiProvider>
        <ConfirmDialogProvider>
          <Trigger />
        </ConfirmDialogProvider>
      </WorkbenchUiProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Ask Reason' }))
    const input = await screen.findByLabelText('Archive reason')
    fireEvent.change(input, { target: { value: 'Old release' } })
    const confirmBtns = screen.getAllByRole('button', { name: 'Confirm' })
    const activeConfirmBtn = confirmBtns[confirmBtns.length - 1]!
    fireEvent.click(activeConfirmBtn)

    // Loading state is active on the button while async promise is pending
    expect(activeConfirmBtn).toHaveAttribute('aria-busy', 'true')
    await act(async () => {
      resolveAsync()
    })
    await expect(resultPromise).resolves.toEqual({ confirmed: true, reason: 'Old release' })

    // Backwards-compatible useConfirm still returns Promise<boolean>
    fireEvent.click(screen.getByRole('button', { name: 'Ask Bool' }))
    const okBtns = await screen.findAllByRole('button', { name: 'Confirm' })
    fireEvent.click(okBtns[okBtns.length - 1]!)
    await expect(boolPromise).resolves.toBe(true)
  })

  it('P1-12 & P1-13: AppNotificationDrawer removes double sm:px padding + supports listTestId; AppCombobox viewport max-h-60 & allowCustomValue', () => {
    render(
      <WorkbenchUiProvider>
        <AppNotificationDrawer open onOpenChange={() => {}} items={[]} listTestId="notif-list" />
      </WorkbenchUiProvider>,
    )
    const body = document.querySelector('[data-slot="dialog-body"]')
    expect(body?.className).toContain('sm:px-0')
    expect(screen.getByTestId('notif-list')).toBeInTheDocument()

    const onValueChange = vi.fn()
    render(
      <WorkbenchUiProvider>
        <AppCombobox
          value=""
          onValueChange={onValueChange}
          allowCustomValue
          options={[{ value: 'alpha', label: 'Alpha' }]}
          ariaLabel="Model picker"
        />
      </WorkbenchUiProvider>,
    )

    const combo = screen.getByRole('combobox', { name: 'Model picker' })
    fireEvent.focus(combo)
    fireEvent.change(combo, { target: { value: 'custom-model' } })
    const viewport = screen.getByRole('listbox').closest('[data-radix-scroll-area-viewport]')
    expect(viewport?.className).toContain('max-h-60')
    fireEvent.keyDown(combo, { key: 'Enter' })
    expect(onValueChange).toHaveBeenCalledWith('custom-model')
  })
})

describe('GKit v0.9.3 P1 Platform, Hooks & Polish', () => {
  it('P1-14a: chunkRecovery keeps same-page lazyWithChunkRecovery pending when reload is already in-flight', async () => {
    const storage = createMemoryStorage()
    const onReload = vi.fn()
    const cleanup = installChunkErrorRecovery({ storage, onReload, cooldownMs: 30_000 })

    // Trigger preloadError first (same page lifetime)
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))
    expect(onReload).toHaveBeenCalledTimes(1)

    const chunkErr = new TypeError('Failed to fetch dynamically imported module: /assets/Lazy-old.js')
    const SameTickLazy = lazyWithChunkRecovery(() => Promise.reject<{ default: ComponentType }>(chunkErr), {
      storage,
      onReload,
    })

    render(
      <AppErrorBoundary title="Unexpected Flash">
        <Suspense fallback={<div data-testid="still-loading">Loading...</div>}>
          <SameTickLazy />
        </Suspense>
      </AppErrorBoundary>,
    )

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.getByTestId('still-loading')).toBeInTheDocument()
    expect(screen.queryByText('Unexpected Flash')).not.toBeInTheDocument()
    expect(onReload).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it('P1-14b: useUploadQueue skips onError when upload is cancelled/aborted', async () => {
    const onError = vi.fn()
    const { result } = renderHook(() =>
      useUploadQueue({
        upload: (_file, { signal }) =>
          new Promise<string>((_res, rej) => {
            signal.addEventListener('abort', () => rej(new DOMException('Aborted', 'AbortError')))
          }),
        onError,
      }),
    )

    let id = ''
    act(() => {
      const created = result.current.enqueue([new File(['hello'], 'a.txt', { type: 'text/plain' })])
      id = created[0]!.id
    })

    await act(async () => {
      result.current.cancel(id)
      await Promise.resolve()
    })

    expect(onError).not.toHaveBeenCalled()
  })

  it('P1-14c: useDataTableSelection updates selectedRows when snapshot cache changes', () => {
    const page1 = [{ id: '1', name: 'One' }]
    const page2 = [{ id: '2', name: 'Two' }]
    const onSelectionChange = vi.fn()

    const { result, rerender } = renderHook(
      ({ rows, selected }: { rows: { id: string; name: string }[]; selected: string[] }) =>
        useDataTableSelection(rows, (r) => r.id, {
          selectedKeys: selected,
          onSelectionChange,
          preserveOffPage: true,
        }),
      { initialProps: { rows: page1, selected: ['1'] } },
    )
    expect(result.current?.selectedRows).toEqual([{ id: '1', name: 'One' }])

    rerender({ rows: page2, selected: ['1'] })
    expect(result.current?.selectedRows).toEqual([{ id: '1', name: 'One' }])
  })

  it('P1-14d: useEventStreamInvalidation caps paused events buffer and tracks overflow', () => {
    const listeners = new Set<(inv: RealtimeInvalidation) => void>()
    const statusListeners = new Set<(s: RealtimeConnectionStatus) => void>()
    const mockClient: EventStreamClient = {
      start: vi.fn(),
      stop: vi.fn(),
      reconnect: vi.fn(),
      destroy: vi.fn(),
      getStatus: () => 'connected',
      getLastEventId: () => undefined,
      subscribeStatus: (fn) => {
        statusListeners.add(fn)
        return () => statusListeners.delete(fn)
      },
      subscribeEvent: () => () => {},
      subscribeInvalidation: (fn) => {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
    }

    const onInvalidate = vi.fn()
    const { result } = renderHook(() =>
      useEventStreamInvalidation({
        client: mockClient,
        paused: true,
        maxBufferedEvents: 3,
        onInvalidate,
      }),
    )

    act(() => {
      for (let i = 1; i <= 5; i += 1) {
        const inv: RealtimeInvalidation = {
          topics: ['jobs'],
          scopes: [],
          events: [{ event: 'job', data: String(i), parsed: { id: i }, topics: ['jobs'], scopes: [] }],
        }
        for (const fn of listeners) fn(inv)
      }
    })

    expect(result.current.bufferedEventsOverflowed).toBe(true)
    expect(result.current.droppedBufferedEventCount).toBe(2)

    act(() => {
      result.current.flush()
    })

    expect(onInvalidate).toHaveBeenCalledTimes(1)
    const flushedInv = onInvalidate.mock.calls[0]![1] as RealtimeInvalidation
    expect(flushedInv.events.map((e) => e.data)).toEqual(['3', '4', '5'])
  })

  it('P1-14e: useReleaseUpdateController passes active channel as second arg to apply()', async () => {
    const apply = vi.fn(async () => ({ awaitArrival: false }))
    const check = vi.fn(async () => ({ status: 'available' as const, latestVersion: '1.2.3' }))
    const { result } = renderHook(() => useReleaseUpdateController({ check, apply, initialChannel: 'beta' }))

    await act(async () => {
      await result.current.checkNow()
    })
    await act(async () => {
      await result.current.applyNow()
    })

    expect(apply).toHaveBeenCalledWith('1.2.3', 'beta')
  })

  it('P1-15: Button block/asChild+loading, CommandPalette preservation, SchemaForm validation, ToastProvider, TreeView, Dropzone, Density & Dock z-index', () => {
    // 1. Button block & asChild + loading
    const linkClick = vi.fn()
    render(
      <WorkbenchUiProvider>
        <Button block data-testid="block-btn">
          Full
        </Button>
        <Button asChild loading>
          <a href="#test" onClick={linkClick} data-testid="loading-link">
            Go
          </a>
        </Button>
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('block-btn').className).toContain('w-full')
    const loadingLink = screen.getByTestId('loading-link')
    expect(loadingLink).toHaveAttribute('aria-busy', 'true')
    expect(loadingLink).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(loadingLink)
    expect(linkClick).not.toHaveBeenCalled()

    // 2. AppCommandPalette tabIndex={-1} & preserve active item by ID across items updates
    const itemsA = [
      { id: 'first', group: 'Nav', label: 'First', onSelect: () => {} },
      { id: 'second', group: 'Nav', label: 'Second', onSelect: () => {} },
    ]
    const itemsB = [
      { id: 'first', group: 'Nav', label: 'First', onSelect: () => {} },
      { id: 'second', group: 'Nav', label: 'Second', onSelect: () => {} },
    ]
    const { rerender: rerenderPalette } = render(
      <WorkbenchUiProvider>
        <AppCommandPalette open onOpenChange={() => {}} items={itemsA} />
      </WorkbenchUiProvider>,
    )
    const input = screen.getByRole('combobox')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const secondOpt = screen.getByRole('option', { name: 'Second' })
    expect(secondOpt).toHaveAttribute('tabindex', '-1')
    expect(secondOpt).toHaveAttribute('aria-selected', 'true')

    rerenderPalette(
      <WorkbenchUiProvider>
        <AppCommandPalette open onOpenChange={() => {}} items={itemsB} />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('option', { name: 'Second' })).toHaveAttribute('aria-selected', 'true')

    // 3. AppSchemaForm minLength/maxLength/enum & human-readable aria-label
    const schema = {
      type: 'object' as const,
      properties: {
        name: { type: 'string' as const, title: 'Project Name', minLength: 3, maxLength: 5 },
        mode: { type: 'string' as const, title: 'Mode', enum: ['fast', 'accurate'] },
        tags: { type: 'array' as const, title: 'Tags' },
      },
    }
    expect(validateSchemaValue(schema, { name: 'ab', mode: 'invalid' })).toEqual({
      name: 'Must be at least 3 characters',
      mode: 'Must be one of the allowed options',
    })
    expect(validateSchemaValue(schema, { name: 'abcdef', mode: 'fast' })).toEqual({
      name: 'Must be at most 5 characters',
    })
    render(
      <WorkbenchUiProvider>
        <AppSchemaForm schema={schema} value={{ name: 'abc', mode: 'fast', tags: ['v1'] }} onChange={() => {}} />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByLabelText('Tags 1')).toBeInTheDocument()

    // 4. Standalone AppToaster null-safety + ToastProvider focus-within blur check
    render(
      <WorkbenchUiProvider>
        <AppToaster data-testid="standalone-toaster" />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('standalone-toaster')).toBeInTheDocument()

    function ToastTest() {
      const actions = useToastActions()
      return (
        <button
          type="button"
          onClick={() => actions.info('Heads up', { action: { label: 'Undo', onClick: () => {} }, durationMs: 1000 })}
        >
          Trigger Toast
        </button>
      )
    }
    render(
      <WorkbenchUiProvider>
        <ToastProvider renderToaster>
          <ToastTest />
        </ToastProvider>
      </WorkbenchUiProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Trigger Toast' }))
    expect(screen.getByText('Heads up')).toBeInTheDocument()

    // 5. AppTreeView aria-setsize & aria-posinset
    render(
      <WorkbenchUiProvider>
        <AppTreeView
          defaultExpandedIds={['root']}
          nodes={[
            {
              id: 'root',
              label: 'Root',
              children: [
                { id: 'c1', label: 'Child 1' },
                { id: 'c2', label: 'Child 2' },
              ],
            },
            { id: 'sibling', label: 'Sibling' },
          ]}
        />
      </WorkbenchUiProvider>,
    )
    expect(screen.getByRole('treeitem', { name: 'Root' })).toHaveAttribute('aria-setsize', '2')
    expect(screen.getByRole('treeitem', { name: 'Root' })).toHaveAttribute('aria-posinset', '1')
    expect(screen.getByRole('treeitem', { name: 'Child 2' })).toHaveAttribute('aria-setsize', '2')
    expect(screen.getByRole('treeitem', { name: 'Child 2' })).toHaveAttribute('aria-posinset', '2')

    // 6. AppDropzone custom children nested-button guard
    const childBtnClick = vi.fn()
    const { container: dzContainer } = render(
      <WorkbenchUiProvider>
        <AppDropzone onFiles={() => {}}>
          <div>
            <button type="button" onClick={childBtnClick}>
              Custom Action
            </button>
          </div>
        </AppDropzone>
      </WorkbenchUiProvider>,
    )
    const dz = dzContainer.querySelector('[data-slot="dropzone"]')!
    expect(dz).toHaveAttribute('role', 'region')
    const fileInput = dzContainer.querySelector('input[type="file"]') as HTMLInputElement
    const clickSpy = vi.spyOn(fileInput, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Custom Action' }))
    expect(childBtnClick).toHaveBeenCalledTimes(1)
    expect(clickSpy).not.toHaveBeenCalled()

    // 7. Density tokens & AppFloatingBatchBar z-[var(--app-z-dock)]
    const { container: polishContainer } = render(
      <WorkbenchUiProvider>
        <AppResponsivePage>
          <Card>
            <CardHeader>H</CardHeader>
            <CardContent>C</CardContent>
          </Card>
          <AppFloatingBatchBar selectionLabel="2 selected" onClear={() => {}} data-testid="batch-bar" />
        </AppResponsivePage>
      </WorkbenchUiProvider>,
    )
    expect(screen.getByTestId('batch-bar').className).toContain('z-[var(--app-z-dock)]')
    expect(polishContainer.innerHTML).toContain('var(--app-density-pad)')
    expect(polishContainer.innerHTML).toContain('var(--app-density-gap)')
  })
})
