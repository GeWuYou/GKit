#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPackageVersion, loadAiAssets } from './discovery.js'
import { runMcpServer } from './mcp.js'
import {
  formatListMarkdown,
  formatRecipeMarkdown,
  formatSearchMarkdown,
  formatShowMarkdown,
  formatTokensMarkdown,
  listGKitApi,
  searchGKitApi,
  searchGKitTokens,
  showGKitRecipe,
  showGKitSymbol,
} from './query.js'
import { syncAiContext } from './sync.js'
import type { TokenCategory, TokenLayer } from './types.js'

export function getGKitCliHelp(): string {
  return `Usage: gkit <command> [subcommand] [options]

Commands:
  api search <query>       Search capabilities, symbols, recipes, and tokens offline
  api show <symbol>        Inspect exact import path, props, useWhen/doNotUseWhen, and neverHandRoll
  api list                 List GKit capabilities and runtime exports (--subpath, --domain)
  api recipe [id]          List or print a verified runnable composition recipe
  api tokens [query]       Search --app-* / --gkit-* design tokens (--layer, --category)
  ai sync                  Sync <= 4 KB GKit AI index into AGENTS.md and mirror gkit-* skills
  check [checks...]        Run GKit governance checks (same options as gkit-check)
  mcp                      Start zero-dependency stdio MCP server (5 read-only tools)

Global Options:
  --root <dir>             Target project root (default: cwd)
  --ai-dir <dir>           Explicit path to GKit AI metadata directory
  --json                   Machine-readable JSON output
  -v, --version            Show @gewuyou/gkit-ui version
  -h, --help               Show this help message`
}

interface CommonFlags {
  root?: string
  aiDir?: string
  skillsSource?: string
  json: boolean
  help: boolean
  domain?: string
  subpath?: string
  layer?: TokenLayer
  category?: TokenCategory
  limit?: number
  agents?: string
  skillsDir?: string
  check: boolean
  offline: boolean
  positionals: string[]
}

function parseCommonFlags(args: readonly string[]): CommonFlags {
  const out: CommonFlags = {
    json: false,
    help: false,
    check: false,
    offline: false,
    positionals: [],
  }
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!
    if (arg === '-h' || arg === '--help') out.help = true
    else if (arg === '--json') out.json = true
    else if (arg === '--check') out.check = true
    else if (arg === '--offline') out.offline = true
    else if (arg === '--root' && args[i + 1]) {
      out.root = args[i + 1]
      i += 1
    } else if (arg === '--ai-dir' && args[i + 1]) {
      out.aiDir = args[i + 1]
      i += 1
    } else if (arg === '--skills-source' && args[i + 1]) {
      out.skillsSource = args[i + 1]
      i += 1
    } else if (arg === '--domain' && args[i + 1]) {
      out.domain = args[i + 1]
      i += 1
    } else if (arg === '--subpath' && args[i + 1]) {
      out.subpath = args[i + 1]
      i += 1
    } else if (arg === '--layer' && args[i + 1]) {
      out.layer = args[i + 1] as TokenLayer
      i += 1
    } else if (arg === '--category' && args[i + 1]) {
      out.category = args[i + 1] as TokenCategory
      i += 1
    } else if (arg === '--limit' && args[i + 1]) {
      out.limit = Number.parseInt(args[i + 1]!, 10)
      i += 1
    } else if (arg === '--agents' && args[i + 1]) {
      out.agents = args[i + 1]
      i += 1
    } else if (arg === '--skills-dir' && args[i + 1]) {
      out.skillsDir = args[i + 1]
      i += 1
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: "${arg}"`)
    } else {
      out.positionals.push(arg)
    }
  }
  return out
}

function handleApiCommand(rest: readonly string[]): number {
  const sub = rest[0]
  if (!sub || sub === '-h' || sub === '--help') {
    console.log(getGKitCliHelp())
    return 0
  }

  const parsed = parseCommonFlags(rest.slice(1))
  if (parsed.help) {
    console.log(getGKitCliHelp())
    return 0
  }

  const assets = loadAiAssets({ root: parsed.root, aiDir: parsed.aiDir, skillsDir: parsed.skillsSource })

  if (sub === 'search') {
    const query = parsed.positionals.join(' ') || '*'
    const res = searchGKitApi(assets, query, { domain: parsed.domain, limit: parsed.limit })
    console.log(parsed.json ? JSON.stringify(res, null, 2) : formatSearchMarkdown(res))
    return 0
  }

  if (sub === 'show') {
    const target = parsed.positionals[0]
    if (!target) {
      console.error('✗ Usage: gkit api show <SymbolOrCapability>')
      return 1
    }
    const res = showGKitSymbol(assets, target)
    console.log(parsed.json ? JSON.stringify(res, null, 2) : formatShowMarkdown(res))
    return res.found ? 0 : 1
  }

  if (sub === 'list') {
    const res = listGKitApi(assets, { subpath: parsed.subpath, domain: parsed.domain })
    console.log(parsed.json ? JSON.stringify(res, null, 2) : formatListMarkdown(res))
    return 0
  }

  if (sub === 'recipe') {
    const res = showGKitRecipe(assets, parsed.positionals[0])
    console.log(parsed.json ? JSON.stringify(res, null, 2) : formatRecipeMarkdown(res))
    return res.found ? 0 : 1
  }

  if (sub === 'tokens') {
    const query = parsed.positionals.join(' ')
    const res = searchGKitTokens(assets, query, {
      layer: parsed.layer,
      category: parsed.category,
      limit: parsed.limit,
    })
    console.log(parsed.json ? JSON.stringify(res, null, 2) : formatTokensMarkdown(res))
    return 0
  }

  // Shorthand: `gkit api AppDataTable` acts like `gkit api show AppDataTable`
  const shorthandFlags = parseCommonFlags(rest.slice(1))
  const res = showGKitSymbol(assets, sub)
  console.log(shorthandFlags.json ? JSON.stringify(res, null, 2) : formatShowMarkdown(res))
  return res.found ? 0 : 1
}

function handleAiCommand(rest: readonly string[]): number {
  const sub = rest[0]
  if (sub !== 'sync') {
    console.error(`✗ Unknown ai subcommand "${sub ?? ''}". Expected: sync`)
    return 1
  }
  const parsed = parseCommonFlags(rest.slice(1))
  if (parsed.help) {
    console.log(getGKitCliHelp())
    return 0
  }

  const res = syncAiContext({
    root: parsed.root,
    agentsFile: parsed.agents,
    skillsDir: parsed.skillsDir,
    checkOnly: parsed.check,
    offline: parsed.offline,
    aiDir: parsed.aiDir,
    skillsSource: parsed.skillsSource,
  })

  if (parsed.json) {
    console.log(JSON.stringify(res, null, 2))
  } else {
    for (const w of res.warnings) console.error(`WARNING: ${w}`)
    if (res.checkOnly) {
      if (res.inSync) {
        console.log(
          `✓ GKit AI sync check passed: ${res.agentsFile} (${res.blockBytes}/${res.maxBytes} B) and ${res.skillsUnchanged.length} skill(s) match v${res.version ?? 'unknown'}.`,
        )
      } else {
        for (const d of res.drifts) console.error(`DRIFT: ${d}`)
        console.error(`✗ GKit AI sync check failed (${res.drifts.length} drift item(s)). Run \`bunx gkit ai sync\`.`)
      }
    } else {
      console.log(
        `✓ GKit AI sync complete: ${res.agentsFile} (${res.blockBytes}/${res.maxBytes} B, ${res.agentsChanged ? 'updated' : 'unchanged'}), skills +${res.skillsAdded.length} ~${res.skillsUpdated.length} -${res.skillsRemoved.length}.`,
      )
    }
  }
  return res.checkOnly && !res.inSync ? 1 : 0
}

export async function runGKitCli(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
  const cmd = argv[0]
  if (!cmd || cmd === '-h' || cmd === '--help') {
    console.log(getGKitCliHelp())
    return 0
  }
  if (cmd === '-v' || cmd === '--version') {
    console.log(getPackageVersion())
    return 0
  }

  try {
    if (cmd === 'api') return handleApiCommand(argv.slice(1))
    if (cmd === 'ai') return handleAiCommand(argv.slice(1))
    if (cmd === 'check') {
      const checksCli = await import('../checks/cli.js')
      return await checksCli.runCli(argv.slice(1))
    }
    if (cmd === 'mcp') {
      const parsed = parseCommonFlags(argv.slice(1))
      if (parsed.help) {
        console.log(getGKitCliHelp())
        return 0
      }
      return await runMcpServer({ root: parsed.root, aiDir: parsed.aiDir })
    }
    console.error(`✗ Unknown command "${cmd}". Run \`gkit --help\` for usage.`)
    return 1
  } catch (err) {
    console.error(`✗ ${err instanceof Error ? err.message : String(err)}`)
    return 1
  }
}

function resolveRealpath(p: string): string {
  try {
    return fs.realpathSync(p)
  } catch {
    return path.resolve(p)
  }
}

const isMain =
  typeof process !== 'undefined' &&
  Boolean(process.argv[1]) &&
  resolveRealpath(process.argv[1]) === resolveRealpath(fileURLToPath(import.meta.url))

if (isMain) {
  runGKitCli()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error('✗ gkit crashed:', err)
      process.exit(1)
    })
}
