import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import {
  createTsSourceFile,
  extractAttributeStringFragments,
  getJsxAttribute,
  getJsxTagName,
  lineOfNode,
} from './astUtils.js'
import {
  collectScopedFiles,
  isExemptPath,
  isTestOrGeneratedFile,
  normalizeRelPath,
  type ScopedCheckOptions,
} from './shared.js'

export type ComponentAdoptionRuleId =
  | 'no-direct-radix-import'
  | 'no-handrolled-overlay'
  | 'no-duplicate-gkit-helper'
  | 'overlay-inset-required'
  | 'no-raw-form-elements'

export interface ComponentAdoptionViolation {
  rule: ComponentAdoptionRuleId
  file: string
  line?: number
  message: string
}

export interface ComponentAdoptionOptions extends ScopedCheckOptions {
  /** Directory prefixes treated as feature modules. Defaults to `['src/modules/']`. */
  moduleDirs?: readonly string[]
  /** Rule IDs to disable for this repository. */
  disabledRules?: readonly ComponentAdoptionRuleId[]
  /** Forbid direct `@radix-ui/react-*` imports in consumer source. Defaults to `true`. */
  forbidDirectRadixImports?: boolean
  /** Path prefixes allowed to import `@radix-ui/react-*` directly (e.g. custom wrapper dirs). */
  allowedRadixFiles?: readonly string[]
  /** Flag hand-rolled `fixed inset-0` overlay backdrops in moduleDirs. Defaults to `true`. */
  forbidHandRolledOverlays?: boolean
  /** Flag local declarations duplicating canonical GKit helpers/hooks. Defaults to `true`. */
  forbidDuplicateGKitHelpers?: boolean
  /** Path prefixes allowed to define/re-export helper names. */
  allowedHelperFiles?: readonly string[]
  /** Check DialogBody/AppDrawer inset and AppScrollArea max-h viewport pairing. Defaults to `true`. */
  checkOverlayInset?: boolean
  /** Opt-in: flag raw `<button>`, `<input>`, `<textarea>` in moduleDirs. Defaults to `false`. */
  forbidRawFormElements?: boolean
}

const RADIX_TO_GKIT_HINT: Readonly<Record<string, string>> = {
  '@radix-ui/react-dialog': '<Dialog> / <AppFormDialog> / <AppDrawer> from @gewuyou/gkit-ui/overlays',
  '@radix-ui/react-alert-dialog': '<ConfirmDialog> / useConfirm() from @gewuyou/gkit-ui/overlays',
  '@radix-ui/react-select': '<AppSelect layout="compact|field|inline"> from @gewuyou/gkit-ui/forms',
  '@radix-ui/react-dropdown-menu': '<DropdownMenu> / <AppActionMenu> from @gewuyou/gkit-ui/overlays',
  '@radix-ui/react-popover': '<Popover> / <AppHoverPopover> from @gewuyou/gkit-ui/overlays',
  '@radix-ui/react-scroll-area': '<AppScrollArea> from @gewuyou/gkit-ui/primitives',
  '@radix-ui/react-slider': '<AppSlider> from @gewuyou/gkit-ui/forms',
  '@radix-ui/react-checkbox': '<AppCheckbox> from @gewuyou/gkit-ui/forms',
  '@radix-ui/react-switch': '<Switch> from @gewuyou/gkit-ui/forms',
  '@radix-ui/react-tabs': '<Tabs> from @gewuyou/gkit-ui/primitives',
  '@radix-ui/react-tooltip': '<AppActionTooltip> / <Tooltip> from @gewuyou/gkit-ui/overlays',
}

const CANONICAL_GKIT_HELPERS: Readonly<Record<string, string>> = {
  formatBytes: '@gewuyou/gkit-ui/format',
  formatDuration: '@gewuyou/gkit-ui/format',
  formatElapsedSince: '@gewuyou/gkit-ui/format',
  abbreviateIdentifier: '@gewuyou/gkit-ui/primitives',
  exportRowsAsCsv: '@gewuyou/gkit-ui/data',
  exportRowsAsJson: '@gewuyou/gkit-ui/data',
  useDebouncedValue: '@gewuyou/gkit-ui/hooks',
  useCopyWithFeedback: '@gewuyou/gkit-ui/hooks',
  useDeferredPending: '@gewuyou/gkit-ui/hooks',
  usePageBounds: '@gewuyou/gkit-ui/hooks',
  useContainerDensity: '@gewuyou/gkit-ui/hooks',
}

const RAW_FORM_TAG_HINT: Readonly<Record<string, string>> = {
  button: '<Button> from @gewuyou/gkit-ui/primitives',
  input: '<Input> or <AppNumericInput> from @gewuyou/gkit-ui/forms',
  textarea: '<Textarea> or <AppResizableTextarea> from @gewuyou/gkit-ui/forms',
}

const FIXED_CLASS_RE = /(?:^|\s)fixed(?=\s|$)/
const INSET_ZERO_CLASS_RE = /(?:^|\s)inset-0(?=\s|$)/
const HIGH_Z_CLASS_RE = /(?:^|\s)z-(?:40|50|\[(?:50|60|70|80|90|99|100|var\(--app-z-(?:overlay|modal)\))\])(?=\s|$)/
const STRIPPED_PADDING_RE = /(?:^|\s)(?:p-0|px-0)(?=\s|$)/
const TOKENIZED_INSET_RE =
  /\b(?:px-[1-9]\d*|p-[1-9]\d*|px-\[var\(--app-[a-z0-9-]+\)\]|padding(?:-inline)?\s*:[^;{}]*var\(--app-)/
const MAX_H_CLASS_RE = /(?:^|\s)(?:[a-z0-9-]+:)*max-h-(?!none\b|\[inherit\])[a-z0-9[\]./%-]+(?=\s|$)/

function joinAttributeFragments(attr: ts.JsxAttribute | undefined): string {
  if (!attr) return ''
  return extractAttributeStringFragments(attr).join(' ')
}

export function checkComponentAdoptionFile(
  relPath: string,
  content: string,
  options: ComponentAdoptionOptions = {},
): ComponentAdoptionViolation[] {
  const normalized = normalizeRelPath(relPath)
  if (!/\.(?:[cm]?[jt]sx?)$/.test(normalized)) return []
  if (isTestOrGeneratedFile(normalized) || isExemptPath(normalized, options.exemptFiles ?? [])) return []

  const disabled = new Set<ComponentAdoptionRuleId>(options.disabledRules ?? [])
  const moduleDirs = (options.moduleDirs ?? ['src/modules/']).map((d) => normalizeRelPath(d))
  const inModules = moduleDirs.some((dir) => normalized.startsWith(dir))
  const allowedRadix = options.allowedRadixFiles ?? []
  const allowedHelpers = options.allowedHelperFiles ?? []

  const forbidRadix = (options.forbidDirectRadixImports ?? true) && !disabled.has('no-direct-radix-import')
  const forbidOverlay = (options.forbidHandRolledOverlays ?? true) && !disabled.has('no-handrolled-overlay')
  const forbidDupHelpers = (options.forbidDuplicateGKitHelpers ?? true) && !disabled.has('no-duplicate-gkit-helper')
  const checkInset = (options.checkOverlayInset ?? true) && !disabled.has('overlay-inset-required')
  const forbidRawForm = (options.forbidRawFormElements ?? false) && !disabled.has('no-raw-form-elements')

  const sf = createTsSourceFile(normalized, content)
  const violations: ComponentAdoptionViolation[] = []
  const fileHasTokenizedInset = TOKENIZED_INSET_RE.test(content)

  function inspectJsx(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement) {
    const tag = getJsxTagName(node.tagName)
    const attrs = node.attributes
    const line = lineOfNode(sf, node)

    if (forbidOverlay && inModules && (tag === 'div' || tag === 'section' || tag === 'aside')) {
      const cls = joinAttributeFragments(getJsxAttribute(attrs, 'className'))
      if (FIXED_CLASS_RE.test(cls) && INSET_ZERO_CLASS_RE.test(cls) && HIGH_Z_CLASS_RE.test(cls)) {
        violations.push({
          rule: 'no-handrolled-overlay',
          file: normalized,
          line,
          message:
            'Hand-rolled fixed inset-0 overlay detected; use <Dialog>, <AppDrawer>, or <ConfirmDialog> from @gewuyou/gkit-ui/overlays (run `bunx gkit api search overlay`).',
        })
      }
    }

    if (checkInset) {
      if (tag === 'AppScrollArea') {
        const cls = joinAttributeFragments(getJsxAttribute(attrs, 'className'))
        const hasViewportClass = Boolean(getJsxAttribute(attrs, 'viewportClassName'))
        if (MAX_H_CLASS_RE.test(cls) && !hasViewportClass) {
          violations.push({
            rule: 'overlay-inset-required',
            file: normalized,
            line,
            message:
              '<AppScrollArea> sets max-h-* on className without viewportClassName; pass max-h-* on viewportClassName so the inner Radix viewport scrolls reliably.',
          })
        }
      }
      if (tag === 'DialogBody' || tag === 'AppDrawer') {
        const cls = joinAttributeFragments(getJsxAttribute(attrs, tag === 'AppDrawer' ? 'bodyClassName' : 'className'))
        if (STRIPPED_PADDING_RE.test(cls) && !fileHasTokenizedInset) {
          violations.push({
            rule: 'overlay-inset-required',
            file: normalized,
            line,
            message: `<${tag}> strips default padding (${cls.trim()}) without a tokenized inline inset (px-* or --app-* padding) in this file.`,
          })
        }
      }
    }

    if (forbidRawForm && inModules && tag in RAW_FORM_TAG_HINT) {
      violations.push({
        rule: 'no-raw-form-elements',
        file: normalized,
        line,
        message: `Raw <${tag}> element in feature module; prefer ${RAW_FORM_TAG_HINT[tag]}.`,
      })
    }
  }

  function visit(node: ts.Node) {
    if (forbidRadix && ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text
      if (spec.startsWith('@radix-ui/react-') && !isExemptPath(normalized, allowedRadix)) {
        const hint = RADIX_TO_GKIT_HINT[spec] ?? '@gewuyou/gkit-ui wrapper components'
        violations.push({
          rule: 'no-direct-radix-import',
          file: normalized,
          line: lineOfNode(sf, node),
          message: `Direct import "${spec}" bypasses GKit shortcut boundaries, press feedback, and tokens; use ${hint} (run \`bunx gkit api search "${spec.replace('@radix-ui/react-', '')}"\`).`,
        })
      }
    }

    if (forbidDupHelpers && !isExemptPath(normalized, allowedHelpers)) {
      if (ts.isFunctionDeclaration(node) && node.name && node.name.text in CANONICAL_GKIT_HELPERS) {
        const name = node.name.text
        violations.push({
          rule: 'no-duplicate-gkit-helper',
          file: normalized,
          line: lineOfNode(sf, node),
          message: `Local helper "${name}" duplicates ${CANONICAL_GKIT_HELPERS[name]}; import it from GKit (run \`bunx gkit api show ${name}\`).`,
        })
      } else if (ts.isVariableStatement(node) && node.parent === sf && node.declarationList.declarations.length > 0) {
        for (const decl of node.declarationList.declarations) {
          if (
            ts.isIdentifier(decl.name) &&
            decl.name.text in CANONICAL_GKIT_HELPERS &&
            decl.initializer &&
            (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))
          ) {
            const name = decl.name.text
            violations.push({
              rule: 'no-duplicate-gkit-helper',
              file: normalized,
              line: lineOfNode(sf, decl),
              message: `Local helper "${name}" duplicates ${CANONICAL_GKIT_HELPERS[name]}; import it from GKit (run \`bunx gkit api show ${name}\`).`,
            })
          }
        }
      }
    }

    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      inspectJsx(node)
    }

    ts.forEachChild(node, visit)
  }

  visit(sf)
  return violations
}

export function checkComponentAdoptionGovernance(
  frontendRoot: string,
  options: ComponentAdoptionOptions = {},
): ComponentAdoptionViolation[] {
  const files = collectScopedFiles(frontendRoot, 'src', {
    extensions: ['.ts', '.tsx'],
    files: options.files,
  })
  const violations: ComponentAdoptionViolation[] = []
  for (const abs of files) {
    const rel = normalizeRelPath(path.relative(frontendRoot, abs))
    violations.push(...checkComponentAdoptionFile(rel, fs.readFileSync(abs, 'utf8'), options))
  }
  return violations
}
