#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ALL_CHECK_NAMES,
  GOVERNANCE_PRESETS,
  runSelectedGovernanceChecks,
  type CheckName,
  type GKitChecksConfig,
  type GovernancePresetName,
} from './index.js'

export const CHECK_ALIASES: Readonly<Record<string, CheckName>> = {
  'form-validation': 'form-validation',
}

interface ParsedArgs {
  checks: CheckName[]
  root: string
  configPath: string | null
  filesJsonPath: string | null
  files: string[]
  json: boolean
  help: boolean
}

function isCheckToken(arg: string): boolean {
  return arg === 'all' || (ALL_CHECK_NAMES as readonly string[]).includes(arg) || arg in CHECK_ALIASES
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const checks: CheckName[] = []
  const files: string[] = []
  let root = process.cwd()
  let configPath: string | null = null
  let filesJsonPath: string | null = null
  let json = false
  let help = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      help = true
    } else if (arg === '--json') {
      json = true
    } else if (arg === '--root' && argv[i + 1]) {
      root = path.resolve(argv[i + 1])
      i += 1
    } else if (arg === '--config' && argv[i + 1]) {
      configPath = path.resolve(argv[i + 1])
      i += 1
    } else if (arg === '--files-json' && argv[i + 1]) {
      filesJsonPath = path.resolve(argv[i + 1])
      i += 1
    } else if (arg === '--files') {
      const collected: string[] = []
      while (i + 1 < argv.length) {
        const next = argv[i + 1]!
        if (next.startsWith('-') || isCheckToken(next)) break
        collected.push(next)
        i += 1
      }
      if (collected.length === 0) {
        throw new Error('Option "--files" requires at least one file path')
      }
      files.push(...collected)
    } else if (arg === '--preset' && argv[i + 1]) {
      const presetName = argv[i + 1] as GovernancePresetName
      if (!(presetName in GOVERNANCE_PRESETS)) {
        throw new Error(`Unknown preset "${presetName}". Expected one of: pre-build, post-build, all`)
      }
      checks.push(...GOVERNANCE_PRESETS[presetName])
      i += 1
    } else if (arg === 'all') {
      checks.push(...ALL_CHECK_NAMES)
    } else if ((ALL_CHECK_NAMES as readonly string[]).includes(arg)) {
      checks.push(arg as CheckName)
    } else if (arg in CHECK_ALIASES) {
      checks.push(CHECK_ALIASES[arg])
    } else {
      throw new Error(`Unknown argument or check name: "${arg}"`)
    }
  }

  const deduped = checks.length > 0 ? [...new Set(checks)] : [...ALL_CHECK_NAMES]
  return { checks: deduped, root, configPath, filesJsonPath, files, json, help }
}

function loadConfig(root: string, explicitPath: string | null): GKitChecksConfig {
  const candidate = explicitPath ?? path.join(root, 'gkit.checks.json')
  if (!fs.existsSync(candidate)) {
    if (explicitPath) {
      throw new Error(`Config file not found: ${explicitPath}`)
    }
    return {}
  }
  const raw = fs.readFileSync(candidate, 'utf8')
  return JSON.parse(raw) as GKitChecksConfig
}

function loadFilesJson(filesJsonPath: string): string[] {
  if (!fs.existsSync(filesJsonPath)) {
    throw new Error(`Files JSON not found: ${filesJsonPath}`)
  }
  const parsed = JSON.parse(fs.readFileSync(filesJsonPath, 'utf8')) as unknown
  if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
    return parsed
  }
  if (
    parsed &&
    typeof parsed === 'object' &&
    'files' in parsed &&
    Array.isArray((parsed as { files: unknown }).files) &&
    (parsed as { files: unknown[] }).files.every((item) => typeof item === 'string')
  ) {
    return (parsed as { files: string[] }).files
  }
  throw new Error(`Invalid --files-json format in ${filesJsonPath}: expected a JSON array of relative file paths`)
}

export function getCliHelpText(): string {
  return `Usage: gkit-check [checks...] [options]

Checks:
  all                 Run all governance checks (default)
  scrollbar           Enforce root overflow lock, logical overflow, and <AppScrollArea> usage
  select-layout       Enforce explicit bounded layout on <AppSelect>
  skeleton            Enforce shared <Skeleton data-slot="skeleton"> and optional deferred pending
  ui                  Enforce UI, control, dialog, table, and module hygiene rules
  theme-tokens        Enforce light/dark tokens, accent presets, var(--app-*) validity, and WCAG AA contrast
  a11y                Enforce AST accessibility rules (button labels, nested interactive, clickable focusability, native title)
  design-tokens       Enforce semantic tokens (no raw hex/color fns/Tailwind palette colors/100vh/magic z-index)
  boundaries          Enforce declarative layer import rules, Tarjan SCC cycle detection, and generated-dir guards
  file-size           Enforce physical line-count budgets with optional baseline/ratchet overrides
  i18n                Enforce AST locale catalog parity (primary + additionalCatalogs), snapshot parity, and i18n source hygiene
  performance-budget  Enforce Vite manifest gzip JS/CSS/async budgets and entry chunk hygiene
  mock-exclusion      Forbid mock/fixture files and test imports in runtime src/ (and optional dist/)
  interaction         Forbid CSS :active, Tailwind active:scale-*, and non-canonical press attributes
  button-layout       Forbid accidental button stretching and enforce <AppRefreshActions> child hygiene
  dialog-feedback     Enforce dialog error-state surfacing and modal submission feedback visibility
  identifiers         Enforce UUIDv7 ResourceID OpenAPI contract (ID101), no client ID allocation (ID102), shared validators (ID103), and no legacy ULID fixtures (ID104)
  browser-capability  Forbid direct browser capability/notification APIs outside approved adapters
  native-overlay      Forbid native HTML popover attributes and showPopover/hidePopover/togglePopover methods
  utility-extraction  Forbid dynamic Tailwind/UnoCSS utility concatenation and optional dead breakpoint prefixes
  datetime            Enforce shared date/time formatting utilities and forbid hardcoded regional timezones
  responsive          Enforce responsive view manifest registration and forbid page-local media queries / viewport APIs
  form-validation     Forbid submit buttons silently disabled by validation predicates without visible error feedback
  auto-load           Opt-in guard replacing manual load-more triggers with automatic incremental loading primitives
  route-tab-budget    Opt-in check verifying declared route titleKey entries are registered as 'tab' in i18n.compactBudgets
  component-adoption  Anti-hand-roll guard (no direct @radix-ui/* imports, hand-rolled overlays, duplicate GKit helpers, or missing overlay/scroll inset)
  ai-sync             Opt-in drift check ensuring AGENTS.md GKit AI index and .agents/skills/gkit-* match installed version

Options:
  --preset <name>     Check preset: pre-build, post-build, or all
  --root <dir>        Frontend project root (default: cwd)
  --config <path>     Path to JSON config file (default: <root>/gkit.checks.json if present)
  --files <paths...>  Positional relative file paths to scope checks to (merged with --files-json)
  --files-json <path> Path to JSON array of relative file paths to scope checks to
  --json              Output machine-readable JSON report
  -h, --help          Show this help message`
}

function printHelp(): void {
  console.log(getCliHelpText())
}

export async function runCli(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
  let parsed: ParsedArgs
  try {
    parsed = parseArgs(argv)
  } catch (err) {
    console.error(`✗ ${(err as Error).message}`)
    return 1
  }

  if (parsed.help) {
    printHelp()
    return 0
  }

  let config: GKitChecksConfig
  try {
    config = loadConfig(parsed.root, parsed.configPath)
  } catch (err) {
    console.error(`✗ Failed to load config: ${(err as Error).message}`)
    return 1
  }

  const hasExplicitFiles = Boolean(parsed.filesJsonPath) || parsed.files.length > 0
  if (hasExplicitFiles) {
    const mergedFiles: string[] = []
    if (parsed.filesJsonPath) {
      try {
        mergedFiles.push(...loadFilesJson(parsed.filesJsonPath))
      } catch (err) {
        console.error(`✗ Failed to load --files-json: ${(err as Error).message}`)
        return 1
      }
    }
    if (parsed.files.length > 0) {
      mergedFiles.push(...parsed.files)
    }
    config = { ...config, files: [...new Set(mergedFiles)] }
  }

  const results = await runSelectedGovernanceChecks(parsed.root, parsed.checks, config)
  const totalViolations = parsed.checks.reduce((sum, check) => sum + (results[check]?.length ?? 0), 0)

  if (parsed.json) {
    console.log(JSON.stringify({ root: parsed.root, totalViolations, results }, null, 2))
    return totalViolations === 0 ? 0 : 1
  }

  for (const check of parsed.checks) {
    const violations = results[check] ?? []
    if (violations.length === 0) {
      console.log(`✓ [${check}] passed (0 violations)`)
    } else {
      console.error(`✗ [${check}] failed (${violations.length} violation(s)):`)
      for (const v of violations) {
        const loc = v.line ? `${v.file}:${v.line}` : v.file
        console.error(`  [${v.rule}] ${loc} — ${v.message}`)
      }
    }
  }

  return totalViolations === 0 ? 0 : 1
}

export function resolveEntrypointRealpath(targetPath: string): string {
  try {
    return fs.realpathSync(targetPath)
  } catch {
    return path.resolve(targetPath)
  }
}

const isMain =
  typeof process !== 'undefined' &&
  Boolean(process.argv[1]) &&
  resolveEntrypointRealpath(process.argv[1]) === resolveEntrypointRealpath(fileURLToPath(import.meta.url))

if (isMain) {
  runCli()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error('✗ gkit-check crashed:', err)
      process.exit(1)
    })
}
