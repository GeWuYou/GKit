#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  checkA11yGovernance,
  checkSkeletonGovernance,
  checkThemeTokenGovernance,
  runScrollbarGovernance,
  runSelectLayoutGovernance,
  runUiGovernance,
  type GKitChecksConfig,
} from './index.js'

type CheckName = 'scrollbar' | 'select-layout' | 'skeleton' | 'ui' | 'theme-tokens' | 'a11y'

const ALL_CHECKS: readonly CheckName[] = ['scrollbar', 'select-layout', 'skeleton', 'ui', 'theme-tokens', 'a11y']

interface ParsedArgs {
  checks: CheckName[]
  root: string
  configPath: string | null
  json: boolean
  help: boolean
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const checks: CheckName[] = []
  let root = process.cwd()
  let configPath: string | null = null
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
    } else if (arg === 'all') {
      checks.push(...ALL_CHECKS)
    } else if ((ALL_CHECKS as readonly string[]).includes(arg)) {
      checks.push(arg as CheckName)
    } else {
      throw new Error(`Unknown argument or check name: "${arg}"`)
    }
  }

  const deduped = checks.length > 0 ? [...new Set(checks)] : [...ALL_CHECKS]
  return { checks: deduped, root, configPath, json, help }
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

function printHelp(): void {
  console.log(`Usage: gkit-check [checks...] [options]

Checks:
  all             Run all governance checks (default)
  scrollbar       Enforce root overflow lock and <AppScrollArea> usage
  select-layout   Enforce explicit bounded layout on <AppSelect>
  skeleton        Enforce shared <Skeleton data-slot="skeleton"> usage
  ui              Enforce UI, a11y, control, and module hygiene rules
  theme-tokens    Enforce light/dark tokens, accent presets, and var(--app-*) validity
  a11y            Enforce TypeScript AST accessibility rules (button labels, nested interactive, clickable non-interactive, native title)

Options:
  --root <dir>    Frontend project root (default: cwd)
  --config <path> Path to JSON config file (default: <root>/gkit.checks.json if present)
  --json          Output machine-readable JSON report
  -h, --help      Show this help message`)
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

  const sharedExempt = config.exemptFiles ?? []
  const results: Record<string, Array<{ rule: string; file: string; line?: number; message: string }>> = {}
  let totalViolations = 0

  for (const check of parsed.checks) {
    if (check === 'scrollbar') {
      results.scrollbar = runScrollbarGovernance(parsed.root, {
        exemptFiles: [...sharedExempt, ...(config.scrollbar?.exemptFiles ?? [])],
        ...config.scrollbar,
      })
    } else if (check === 'select-layout') {
      results['select-layout'] = runSelectLayoutGovernance(parsed.root, {
        exemptFiles: [...sharedExempt, ...(config.selectLayout?.exemptFiles ?? [])],
        ...config.selectLayout,
      })
    } else if (check === 'skeleton') {
      results.skeleton = checkSkeletonGovernance(parsed.root, {
        requireLocalSkeletonFile: config.requireLocalSkeletonFile,
        exemptFiles: [...sharedExempt, ...(config.skeleton?.exemptFiles ?? [])],
        ...config.skeleton,
      })
    } else if (check === 'ui') {
      results.ui = await runUiGovernance(parsed.root, {
        allowInputTypes: config.allowInputTypes,
        exemptColorDirs: config.exemptColorDirs,
        exemptFiles: [...sharedExempt, ...(config.ui?.exemptFiles ?? [])],
        ...config.ui,
      })
    } else if (check === 'theme-tokens') {
      results['theme-tokens'] = checkThemeTokenGovernance(parsed.root, {
        includeGKitBaseTokens: config.includeGKitBaseTokens,
        exemptFiles: [...sharedExempt, ...(config.themeTokens?.exemptFiles ?? [])],
        ...config.themeTokens,
      })
    } else if (check === 'a11y') {
      results.a11y = checkA11yGovernance(parsed.root, {
        exemptFiles: [...sharedExempt, ...(config.a11y?.exemptFiles ?? [])],
        ...config.a11y,
      })
    }
    totalViolations += results[check]?.length ?? 0
  }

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

const isMain =
  typeof process !== 'undefined' &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  runCli()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error('✗ gkit-check crashed:', err)
      process.exit(1)
    })
}
