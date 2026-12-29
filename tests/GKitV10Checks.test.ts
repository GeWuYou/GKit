import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ALL_CHECK_NAMES,
  GOVERNANCE_PRESETS,
  RESOURCE_ID_PATTERN,
  auditSelectLayoutSource,
  checkA11yFile,
  checkAcceptanceIdentifiersFile,
  checkBrowserCapabilityFile,
  checkDesignTokensFile,
  checkDialogFeedbackFile,
  checkI18nGovernance,
  checkIdentifiersFile,
  checkIdentifiersGovernance,
  checkNativeOverlayFile,
  checkSourceFile,
  checkThemeTokenGovernance,
  checkUtilityExtractionFile,
  comparePresentationSets,
  extractPresentationEntries,
  inspectIdentifierContract,
  runAllGovernanceChecks,
} from '../src/checks/index.js'
import { runCli } from '../src/checks/cli.js'

const tempDirs: string[] = []

function makeTempProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-v10-checks-'))
  tempDirs.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content, 'utf8')
  }
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('GKit v0.10.0: Identifiers Governance (ID101-ID104)', () => {
  it('ID101 validates OpenAPI ResourceID schema, references, reasoned exceptions, and ULID patterns', () => {
    const validDoc = {
      openapi: '3.1.0',
      components: {
        schemas: {
          ResourceID: {
            type: 'string',
            format: 'uuid',
            pattern: RESOURCE_ID_PATTERN,
          },
          Order: {
            type: 'object',
            properties: {
              id: { $ref: '#/components/schemas/ResourceID' },
              parent_id: {
                'x-identifier-kind': 'resource-or-empty',
                'x-identifier-reason': 'Empty string clears parent relation',
                oneOf: [{ $ref: '#/components/schemas/ResourceID' }, { const: '' }],
              },
              external_id: {
                type: 'string',
                'x-identifier-kind': 'third-party',
                'x-identifier-reason': 'Upstream webhook identifier',
              },
            },
          },
        },
      },
      paths: {
        '/orders/{order_id}': {
          get: {
            parameters: [
              {
                name: 'order_id',
                in: 'path',
                schema: { $ref: '#/components/schemas/ResourceID' },
              },
            ],
          },
        },
      },
    }
    expect(inspectIdentifierContract(validDoc)).toEqual([])

    const invalidDoc = {
      openapi: '3.1.0',
      components: {
        schemas: {
          ResourceID: { type: 'string', format: 'uuid', pattern: '^bad$' },
          Order: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              request_id: { type: 'string', 'x-identifier-kind': 'diagnostic' },
              unknown_id: { type: 'string', 'x-identifier-kind': 'custom-bad', 'x-identifier-reason': 'nope' },
              legacy_code: { type: 'string', pattern: '^[0-7][0-9A-HJKMNP-TV-Z]{25}$' },
            },
          },
        },
      },
      paths: {
        '/items/{item_id}': {
          get: {
            parameters: [{ name: 'item_id', in: 'path', schema: { type: 'string' } }],
          },
        },
      },
    }
    const findings = inspectIdentifierContract(invalidDoc)
    expect(findings.every((f) => f.rule === 'ID101')).toBe(true)
    expect(findings.length).toBeGreaterThanOrEqual(5)
    expect(findings.some((f) => f.file.includes('components.schemas.ResourceID'))).toBe(true)
    expect(findings.some((f) => f.file.includes('.properties.id'))).toBe(true)
    expect(findings.some((f) => f.file.includes('.properties.request_id'))).toBe(true)
    expect(findings.some((f) => f.file.includes('.properties.unknown_id'))).toBe(true)
    expect(findings.some((f) => f.file.includes('parameters[0].schema'))).toBe(true)
    expect(findings.some((f) => f.message.toLowerCase().includes('ulid'))).toBe(true)
  })

  it('ID101 loads YAML OpenAPI contracts and skips cleanly when openapiPath is omitted or missing', () => {
    const yamlContract = [
      'openapi: 3.1.0',
      'components:',
      '  schemas:',
      '    ResourceID:',
      '      type: string',
      '      format: uuid',
      `      pattern: '${RESOURCE_ID_PATTERN}'`,
      '    Task:',
      '      type: object',
      '      properties:',
      '        id:',
      "          $ref: '#/components/schemas/ResourceID'",
      '        owner_id:',
      '          type: string',
    ].join('\n')

    const root = makeTempProject({
      'openapi/openapi.yaml': yamlContract,
      'src/app.ts': 'export const ok = 1\n',
    })

    expect(checkIdentifiersGovernance(root)).toEqual([])
    expect(checkIdentifiersGovernance(root, { openapiPath: 'openapi/missing.yaml' })).toEqual([])
    expect(
      checkIdentifiersGovernance(root, { openapiPath: 'openapi/missing.yaml', requireOpenapi: true })[0]?.rule,
    ).toBe('ID101')

    const yamlViolations = checkIdentifiersGovernance(root, { openapiPath: 'openapi/openapi.yaml' })
    expect(yamlViolations).toHaveLength(1)
    expect(yamlViolations[0]?.rule).toBe('ID101')
    expect(yamlViolations[0]?.file).toContain('owner_id')
  })

  it('ID102 forbids client-side clock/random/randomUUID/uuid.v* ID allocation outside configured adapters', () => {
    const badSource = `
      import { v4 as uuidv4 } from 'uuid'
      const orderId = 'ord-' + Date.now()
      function generateTaskId() { return Math.random().toString(36) }
      const req = crypto.randomUUID()
      const alt = crypto['randomUUID']()
      const u = uuidv4()
    `
    const violations = checkIdentifiersFile('src/modules/orders.ts', badSource)
    expect(violations.filter((v) => v.rule === 'ID102')).toHaveLength(5)

    // Configured idempotency owner may use randomUUID and clock/random recipes
    expect(
      checkIdentifiersFile('src/platform/customIdempotency.ts', `export const makeKey = () => crypto.randomUUID()`, {
        idempotencyFiles: ['src/platform/customIdempotency.ts'],
      }),
    ).toEqual([])

    // Configured diagnostic owner allows uuid v7, forbids uuid v4
    expect(
      checkIdentifiersFile(
        'src/platform/customDiag.ts',
        `import { v7 } from 'uuid'\nexport const makeDiag = () => v7()`,
        { diagnosticIdFiles: ['src/platform/customDiag.ts'] },
      ),
    ).toEqual([])
    expect(
      checkIdentifiersFile(
        'src/platform/customDiag.ts',
        `import * as uuid from 'uuid'\nexport const makeDiag = () => uuid.v4()`,
        { diagnosticIdFiles: ['src/platform/customDiag.ts'] },
      )[0]?.rule,
    ).toBe('ID102')
  })

  it('ID103 forbids local 26/36-char length checks & copied ULID/UUIDv7 regexes outside validatorOwnerFiles', () => {
    const badSource = `
      export function validateOrderId(v: string) {
        return v.length === 36
      }
      export const COPY_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      export const COPY_ULID = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
    `
    const violations = checkIdentifiersFile('src/modules/validate.ts', badSource)
    expect(violations.filter((v) => v.rule === 'ID103')).toHaveLength(3)

    expect(
      checkIdentifiersFile('src/platform/idOwner.ts', badSource, {
        validatorOwnerFiles: ['src/platform/idOwner.ts'],
      }),
    ).toEqual([])
  })

  it('ID104 flags legacy ULID fixtures in acceptance/E2E files while allowing canonical UUIDv7', () => {
    const badSeed = `const id = '01J2ABCDEFGHJKMNPQRSTVWXYZ'\n`
    const goodSeed = `const id = '0190a1b2-c3d4-7e5f-8a9b-0123456789ab'\n`
    expect(checkAcceptanceIdentifiersFile('tests/e2e/seed.ts', badSeed)[0]?.rule).toBe('ID104')
    expect(checkAcceptanceIdentifiersFile('tests/e2e/seed.ts', goodSeed)).toEqual([])

    const root = makeTempProject({
      'src/app.ts': 'export const x = 1\n',
      'tests/e2e/seed.sql': `INSERT INTO items VALUES ('01J2ABCDEFGHJKMNPQRSTVWXYZ');\n`,
    })
    const gov = checkIdentifiersGovernance(root, { acceptanceDirs: ['tests/e2e'] })
    expect(gov).toHaveLength(1)
    expect(gov[0]?.rule).toBe('ID104')
    expect(gov[0]?.file).toBe('tests/e2e/seed.sql')
  })
})

describe('GKit v0.10.0: i18n zh-latin & Presentation Parity Upgrades', () => {
  it('flags untranslated multi-word Latin prose in zh* catalogs only when checkZhUntranslatedLatin is true', () => {
    const root = makeTempProject({
      'src/locales/zh-CN.ts': `export const zhCN = {
        ok: '保存更改',
        mixed: 'OAuth 登录',
        allowedTech: 'Docker Compose',
        customTech: 'Custom Protocol',
        untranslated: 'Click here to continue',
      }`,
      'src/locales/en.ts': `export const en = {
        ok: 'Save changes',
        mixed: 'OAuth Login',
        allowedTech: 'Docker Compose',
        customTech: 'Custom Protocol',
        untranslated: 'Click here to continue',
      }`,
    })

    // Default false preserves backwards compatibility
    expect(checkI18nGovernance(root)).toEqual([])

    const violations = checkI18nGovernance(root, {
      checkZhUntranslatedLatin: true,
      latinAllowlist: ['Custom Protocol'],
    })
    expect(violations).toHaveLength(1)
    expect(violations[0]?.rule).toBe('i18n-value-locale-parity')
    expect(violations[0]?.message).toContain('untranslated')
  })

  it('extractPresentationEntries & comparePresentationSets audit object maps, switch cases, and if chains', () => {
    const mapSource = `
      export const STATUS_LABELS = {
        pending: () => t('status.pending'),
        done: () => t('status.done'),
      } as const
    `
    const switchSource = `
      export function renderTrigger(kind: string) {
        switch (kind) {
          case 'manual': return t('trigger.manual')
          case 'cron': return t('trigger.cron')
        }
      }
    `
    const ifSource = `
      export function renderDomain(domain: string) {
        if (domain === 'auth') return t('domain.auth')
        else if (domain === 'storage') return t('domain.storage')
        return ''
      }
    `
    expect([...extractPresentationEntries(mapSource, 'STATUS_LABELS').keys()]).toEqual(['pending', 'done'])
    expect([...extractPresentationEntries(switchSource, 'renderTrigger').keys()]).toEqual(['manual', 'cron'])
    expect([...extractPresentationEntries(ifSource, 'renderDomain').keys()]).toEqual(['auth', 'storage'])

    const dynamicSource = `export const BAD = { a: () => t(dynamicKey) }`
    expect(() => extractPresentationEntries(dynamicSource, 'BAD')).toThrow(/static string key/i)

    const diff = comparePresentationSets('statuses', ['pending', 'failed'], ['pending', 'legacy'], 'src/labels.ts')
    expect(diff).toHaveLength(2)
    expect(diff.every((v) => v.rule === 'i18n-presentation-parity')).toBe(true)
    expect(diff[0]?.message).toContain('failed')
    expect(diff[1]?.message).toContain('legacy')
  })

  it('runs declarative presentationParity inside checkI18nGovernance', () => {
    const root = makeTempProject({
      'src/locales/zh-CN.ts': `export const zhCN = { errors: { 'error.NOT_FOUND': '未找到' } }`,
      'src/locales/en.ts': `export const en = { errors: { 'error.NOT_FOUND': 'Not found' } }`,
      'src/labels.ts': `export const TASK_LABELS = { sync: () => t('tasks.sync') }`,
      'checks/presentation.json': JSON.stringify({
        tasks: ['sync', 'prune'],
        errorCodes: ['NOT_FOUND', 'CONFLICT'],
      }),
    })

    const violations = checkI18nGovernance(root, {
      presentationParity: {
        snapshotPath: 'checks/presentation.json',
        surfaces: [
          { label: 'tasks', frontendFile: 'src/labels.ts', symbol: 'TASK_LABELS' },
          { label: 'errorCodes', catalogKey: 'errors', backendPrefix: 'error.' },
        ],
      },
    })
    expect(violations).toHaveLength(2)
    expect(violations.every((v) => v.rule === 'i18n-presentation-parity')).toBe(true)
    expect(violations.some((v) => v.message.includes('prune'))).toBe(true)
    expect(violations.some((v) => v.message.includes('error.CONFLICT'))).toBe(true)
  })
})

describe('GKit v0.10.0: browser-capability, native-overlay & utility-extraction', () => {
  it('browser-capability detects all capability & notification APIs, honors approvedAdapters, and strips comments', () => {
    const badCode = `
      // window.open('https://example.com')
      /* new Notification('commented') */
      window.open('https://example.com')
      window['print']()
      showOpenFilePicker()
      input.showPicker()
      navigator.share({ title: 'x' })
      el.requestPointerLock()
      video.requestPictureInPicture()
      navigator.geolocation.getCurrentPosition(() => {})
      queryLocalFonts()
      el.requestFullscreen()
      new Notification('hi')
      Notification.requestPermission()
      const N = window.Notification
      registration.showNotification('hi')
    `
    const violations = checkBrowserCapabilityFile('src/modules/Feature.ts', badCode)
    const rules = new Set(violations.map((v) => v.rule))
    expect(rules).toEqual(
      new Set([
        'window-ui',
        'file-picker',
        'native-picker',
        'system-share',
        'pointer-lock',
        'picture-in-picture',
        'permission-api',
        'local-fonts',
        'fullscreen',
        'notification-constructor',
        'notification-permission',
        'notification-global',
        'service-worker-notification',
      ]),
    )
    // Commented lines 2 & 3 should NOT be flagged
    expect(violations.every((v) => v.line >= 4)).toBe(true)

    // checkNotifications: false skips notification rules
    const withoutNotif = checkBrowserCapabilityFile('src/modules/Feature.ts', badCode, {
      checkNotifications: false,
    })
    expect(withoutNotif.some((v) => v.rule.includes('notification'))).toBe(false)

    // Default approvedAdapter permits fullscreen in src/platform/browser.ts
    expect(
      checkBrowserCapabilityFile('src/platform/browser.ts', `el.requestFullscreen(); doc.exitFullscreen()`),
    ).toEqual([])
    // Custom approvedAdapters supports rule list and wildcard
    expect(
      checkBrowserCapabilityFile('src/adapters/print.ts', `window.print()`, {
        approvedAdapters: { 'src/adapters/print.ts': ['window-ui'] },
      }),
    ).toEqual([])
  })

  it('native-overlay catches popover JSX/HTML attributes and methods while ignoring comments & Radix Popover', () => {
    const tsxBad = `
      // el.showPopover()
      export const Demo = () => (
        <div>
          <div popover="auto" id="p" />
          <button popoverTarget="p" popoverTargetAction="toggle" onClick={() => el.togglePopover()}>Open</button>
        </div>
      )
    `
    const tsxViolations = checkNativeOverlayFile('src/modules/Demo.tsx', tsxBad)
    expect(tsxViolations.filter((v) => v.rule === 'native-popover-attribute')).toHaveLength(3)
    expect(tsxViolations.filter((v) => v.rule === 'native-popover-method')).toHaveLength(1)

    const tsxClean = `
      export const Good = () => <Popover open><PopoverContent className="popover">Hi</PopoverContent></Popover>
    `
    expect(checkNativeOverlayFile('src/modules/Good.tsx', tsxClean)).toEqual([])

    const htmlBad = `<!-- <div popover></div> --><div popovertarget="a"></div><script>el.hidePopover()</script>`
    const htmlViolations = checkNativeOverlayFile('src/widget.html', htmlBad)
    expect(htmlViolations.map((v) => v.rule)).toEqual(['native-popover-attribute', 'native-popover-method'])
  })

  it('utility-extraction flags dynamic utility concatenation and optional dead breakpoint prefixes', () => {
    const dynamicBad = `
      export const Box = ({ color, size, tone }: { color: string; size: number; tone: string }) => (
        <div className={'p-' + size}>
          <span className={\`bg-\${color} hover:text-\${tone}\`} />
        </div>
      )
    `
    const dynViolations = checkUtilityExtractionFile('src/modules/Box.tsx', dynamicBad)
    expect(dynViolations.filter((v) => v.rule === 'dynamic-utility-concat')).toHaveLength(2)

    const cleanDynamic = `
      export const Safe = ({ active, idx }: { active: boolean; idx: number }) => (
        <div key={\`h-\${idx}\`} className={\`flex \${active ? 'bg-primary' : 'bg-muted'}\`} />
      )
    `
    expect(checkUtilityExtractionFile('src/modules/Safe.tsx', cleanDynamic)).toEqual([])

    const bpSource = `export const Grid = () => <div className="md:flex max-sm:hidden m:grid" />`
    // Default forbiddenBreakpoints is empty (standard Tailwind projects unaffected)
    expect(checkUtilityExtractionFile('src/modules/Grid.tsx', bpSource)).toEqual([])
    const bpViolations = checkUtilityExtractionFile('src/modules/Grid.tsx', bpSource, {
      forbiddenBreakpoints: ['sm', 'md', 'lg', '2xl'],
    })
    expect(bpViolations.map((v) => v.rule)).toEqual(['dead-breakpoint-prefix', 'dead-breakpoint-prefix'])
  })
})

describe('GKit v0.10.0: dialogFeedback & Existing Blind-Spot Fixes', () => {
  it('dialogFeedback flags dialog footer onClick confirm buttons disabled by validation without visible feedback', () => {
    const badDialog = `
      export function EditDialog({ isValid, onSave }: { isValid: boolean; onSave: () => void }) {
        return (
          <Dialog open>
            <DialogContent>
              <DialogFooter>
                <Button onClick={onSave} disabled={!isValid}>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )
      }
    `
    const badViolations = checkDialogFeedbackFile('src/modules/EditDialog.tsx', badDialog)
    expect(badViolations.map((v) => v.rule)).toEqual(['form-unsurfaced-validation-feedback'])

    const goodDialog = `
      export function EditDialog({ isValid, onSave }: { isValid: boolean; onSave: () => void }) {
        const validationError = !isValid ? 'Invalid input' : null
        return (
          <Dialog open>
            <DialogContent>
              {validationError && <p role="alert">{validationError}</p>}
              <DialogFooter>
                <Button onClick={onSave} disabled={!isValid}>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )
      }
    `
    expect(checkDialogFeedbackFile('src/modules/EditDialog.tsx', goodDialog)).toEqual([])
  })

  it('a11y checks title= on interactive primitives, allows semantic titles, expands clickable tags, and ignores stopPropagation-only', () => {
    const titleSource = `
      export const View = () => (
        <AppDrawer title="Settings">
          <PageHeader title="Profile" />
          <AppStatCard title="Users" />
          <Button title="Save now">Save</Button>
          <Badge title="Status info">Active</Badge>
          <Link title="Go home" to="/">Home</Link>
        </AppDrawer>
      )
    `
    const titleViolations = checkA11yFile('src/modules/View.tsx', titleSource, { forbidNativeTitle: true })
    expect(titleViolations.filter((v) => v.rule === 'no-native-title')).toHaveLength(3)

    const clickableSource = `
      export const List = () => (
        <div>
          <section onClick={open}>A</section>
          <article onClick={open}>B</article>
          <p onClick={open}>C</p>
          <header onClick={open}>D</header>
          <td onClick={open}>E</td>
          <td onClick={(e) => { e.stopPropagation() }}><button type="button">F</button></td>
        </div>
      )
    `
    const clickViolations = checkA11yFile('src/modules/List.tsx', clickableSource)
    expect(clickViolations.filter((v) => v.rule === 'no-clickable-non-interactive')).toHaveLength(5)
  })

  it('designTokens supports ruleExemptFiles, 4-digit #RGBA hex, z-index !important, and lch/lab/hwb/color()', () => {
    const tsSource = `
      export const a = '#f0a8'
      export const b = 'lch(50% 40 20)'
      export const c = 'lab(50% 20 10)'
      export const d = 'hwb(120 10% 20%)'
      export const e = 'color(display-p3 1 0 0)'
      export const ok = 'color-mix(in srgb, var(--app-fg) 50%, transparent)'
    `
    const tsViolations = checkDesignTokensFile('src/modules/Swatch.ts', tsSource)
    expect(tsViolations.filter((v) => v.rule === 'no-raw-hex')).toHaveLength(1)
    expect(tsViolations.filter((v) => v.rule === 'no-raw-color-fn')).toHaveLength(4)

    // Per-rule exemption exempts only no-raw-hex while still reporting no-raw-color-fn
    const partial = checkDesignTokensFile('src/modules/Swatch.ts', tsSource, {
      ruleExemptFiles: { 'no-raw-hex': ['src/modules/Swatch.ts'] },
    })
    expect(partial.filter((v) => v.rule === 'no-raw-hex')).toHaveLength(0)
    expect(partial.filter((v) => v.rule === 'no-raw-color-fn')).toHaveLength(4)

    const cssSource = `.modal { z-index: 999 !important; }`
    const cssViolations = checkDesignTokensFile('src/modules/modal.css', cssSource)
    expect(cssViolations.map((v) => v.rule)).toEqual(['no-magic-z-index'])
  })

  it('uiGovernance strips comments, catches self.alert/showModal, non-breakpoint dangling variants, and variant-prefixed Badge truncate', () => {
    const commentedClean = `
      // d.toLocaleString()
      /* fetch('/api/foo') #ff00aa */
      export const ok = 1
    `
    expect(checkSourceFile('src/modules/Clean.ts', commentedClean)).toEqual([])

    const badSource = `
      export function Bad({ ref }: { ref: { current: HTMLDialogElement | null } }) {
        self.alert('hi')
        self.confirm('sure?')
        self.prompt('name?')
        ref.current?.showModal()
        return (
          <div className="hover: text-sm dark: bg-red focus-visible: ring-1 group-hover: opacity-80">
            <Badge className="sm:truncate">Label</Badge>
            <Badge className="md:truncate">Label 2</Badge>
          </div>
        )
      }
    `
    const violations = checkSourceFile('src/modules/Bad.tsx', badSource)
    expect(violations.filter((v) => v.rule === 'no-native-dialogs')).toHaveLength(4)
    expect(violations.filter((v) => v.rule === 'no-dangling-tailwind-variant')).toHaveLength(1)
    expect(violations.filter((v) => v.rule === 'no-badge-raw-truncate')).toHaveLength(2)
  })

  it('themeTokens reports accurate line numbers, strips comments, and audits --gkit-* token references', () => {
    const root = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';`,
      'src/modules/Media.tsx': [
        '// var(--app-commented-out)',
        '/* var(--gkit-commented-out) */',
        'export const Media = () => (',
        '  <div',
        '    style={{',
        "      backgroundColor: 'var(--gkit-media-backdrop-dark)',",
        "      borderColor: 'var(--gkit-undefined-media-token)',",
        "      color: 'var(--app-missing-token)',",
        '    }}',
        '  />',
        ')',
      ].join('\n'),
    })

    const violations = checkThemeTokenGovernance(root)
    expect(violations).toHaveLength(2)
    expect(violations.every((v) => v.rule === 'undefined-token-reference')).toBe(true)
    expect(violations.find((v) => v.message.includes('--gkit-undefined-media-token'))?.line).toBe(7)
    expect(violations.find((v) => v.message.includes('--app-missing-token'))?.line).toBe(8)
  })

  it('selectLayout accepts dynamic layout={layout} wrappers while catching missing or invalid layouts', () => {
    const dynamicWrapper = `
      export const Wrapper = (props: { layout: 'compact' | 'field' | 'inline'; dense: boolean }) => {
        const { layout, dense } = props
        return (
          <>
            <AppSelect layout={layout} value="a" onValueChange={() => {}} options={[]} />
            <AppSelect layout={props.layout} value="a" onValueChange={() => {}} options={[]} />
            <AppSelect layout={dense ? 'compact' : 'field'} value="a" onValueChange={() => {}} options={[]} />
          </>
        )
      }
    `
    expect(auditSelectLayoutSource(dynamicWrapper, 'src/components/Wrapper.tsx')).toEqual([])

    const invalidCases = `
      export const Bad = ({ dense }: { dense: boolean }) => (
        <>
          <AppSelect value="a" onValueChange={() => {}} options={[]} />
          <AppSelect layout={undefined} value="a" onValueChange={() => {}} options={[]} />
          <AppSelect layout={dense ? 'compact' : 'wide'} value="a" onValueChange={() => {}} options={[]} />
        </>
      )
    `
    const violations = auditSelectLayoutSource(invalidCases, 'src/components/Bad.tsx')
    expect(violations.filter((v) => v.rule === 'missing-or-invalid-layout')).toHaveLength(3)
  })
})

describe('GKit v0.10.0: Registry, Runner & CLI Integration', () => {
  it('registers all 4 new checks in ALL_CHECK_NAMES, pre-build preset, runAllGovernanceChecks, and CLI', async () => {
    for (const name of ['identifiers', 'browser-capability', 'native-overlay', 'utility-extraction'] as const) {
      expect(ALL_CHECK_NAMES).toContain(name)
      expect(GOVERNANCE_PRESETS['pre-build']).toContain(name)
    }

    const root = makeTempProject({
      'src/index.css': `@import '@gewuyou/gkit-ui/tokens.css';\n@import '@gewuyou/gkit-ui/styles.css';`,
      'src/modules/Demo.tsx': `export const Demo = () => <div className="bg-[var(--app-surface)]" />`,
    })

    const report = await runAllGovernanceChecks(root)
    expect(report.totalViolations).toBe(0)
    expect(report.identifiers).toEqual([])
    expect(report.browserCapability).toEqual([])
    expect(report.nativeOverlay).toEqual([])
    expect(report.utilityExtraction).toEqual([])

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const code = await runCli([
      'identifiers',
      'browser-capability',
      'native-overlay',
      'utility-extraction',
      '--root',
      root,
    ])
    logSpy.mockRestore()
    expect(code).toBe(0)
  })
})
