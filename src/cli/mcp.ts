import fs from 'node:fs'
import path from 'node:path'
import { getPackageVersion, loadAiAssets } from './discovery.js'
import {
  formatRecipeMarkdown,
  formatSearchMarkdown,
  formatShowMarkdown,
  formatTokensMarkdown,
  searchGKitApi,
  searchGKitTokens,
  showGKitRecipe,
  showGKitSymbol,
} from './query.js'
import type { TokenCategory, TokenLayer } from './types.js'

export interface McpToolDefinition {
  readonly name: string
  readonly description: string
  readonly inputSchema: Readonly<Record<string, unknown>>
}

export const MCP_PROTOCOL_VERSION = '2024-11-05'

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'gkit_search',
    description: 'Search @gewuyou/gkit-ui capabilities, components, hooks, recipes, and tokens offline.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keyword or symbol fragment (use "*" for overview)' },
        domain: { type: 'string', description: 'Optional domain filter (Data, Forms, Overlays, Shell, Theme)' },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'gkit_show',
    description:
      'Inspect exact import path, props, signature, useWhen/doNotUseWhen, and neverHandRoll for a GKit symbol or capability.',
    inputSchema: {
      type: 'object',
      properties: {
        symbol: { type: 'string', description: 'Component, hook, function, or capability ID' },
      },
      required: ['symbol'],
      additionalProperties: false,
    },
  },
  {
    name: 'gkit_recipe',
    description: 'List or fetch a verified runnable GKit composition recipe.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Recipe ID; omit to list available recipes' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'gkit_tokens',
    description: 'Query @gewuyou/gkit-ui --app-* and --gkit-* design tokens with light/dark values.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        layer: { type: 'string', enum: ['primitive', 'semantic', 'component'] },
        category: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'gkit_check',
    description: 'Run read-only GKit static governance checks against a frontend project root.',
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string' },
        preset: { type: 'string', enum: ['pre-build', 'post-build', 'all'] },
        checks: { type: 'array', items: { type: 'string' } },
        files: { type: 'array', items: { type: 'string' } },
        config: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
] as const

export interface JsonRpcRequest {
  readonly jsonrpc?: string
  readonly id?: string | number | null
  readonly method?: string
  readonly params?: Readonly<Record<string, unknown>>
}

export interface JsonRpcResponse {
  readonly jsonrpc: '2.0'
  readonly id: string | number | null
  readonly result?: unknown
  readonly error?: { readonly code: number; readonly message: string }
}

export interface McpHandlerOptions {
  readonly root?: string
  readonly aiDir?: string | null
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function textResult(
  text: string,
  isError = false,
): { content: Array<{ type: 'text'; text: string }>; isError?: boolean } {
  return isError ? { content: [{ type: 'text', text }], isError: true } : { content: [{ type: 'text', text }] }
}

async function runCheckTool(
  args: Readonly<Record<string, unknown>>,
  defaultRoot: string,
): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  const root = path.resolve(asString(args.root) ?? defaultRoot)
  const configArg = asString(args.config)
  const configPath = configArg ? path.resolve(root, configArg) : path.join(root, 'gkit.checks.json')
  let config: Record<string, unknown> = {}
  if (fs.existsSync(configPath)) {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, unknown>
  } else if (configArg) {
    return textResult(`Config file not found: ${configPath}`, true)
  }

  const files = asStringArray(args.files)
  if (files && files.length > 0) {
    config = { ...config, files }
  }

  const runner = await import('../checks/runner.js')
  const requestedChecks = asStringArray(args.checks)
  const preset = asString(args.preset) as 'pre-build' | 'post-build' | 'all' | undefined
  const selected =
    requestedChecks && requestedChecks.length > 0
      ? requestedChecks.filter((c): c is (typeof runner.ALL_CHECK_NAMES)[number] =>
          (runner.ALL_CHECK_NAMES as readonly string[]).includes(c),
        )
      : preset && preset in runner.GOVERNANCE_PRESETS
        ? [...runner.GOVERNANCE_PRESETS[preset]]
        : [...runner.GOVERNANCE_PRESETS['pre-build']]

  if (selected.length === 0) {
    return textResult('No valid governance check names provided.', true)
  }

  const results = await runner.runSelectedGovernanceChecks(root, selected, config)
  const totalViolations = selected.reduce((sum, name) => sum + (results[name]?.length ?? 0), 0)
  const lines = [
    `## GKit Check (${root})`,
    `- Checks run: ${selected.length}`,
    `- Total violations: ${totalViolations}`,
  ]
  for (const name of selected) {
    const list = results[name] ?? []
    if (list.length === 0) continue
    lines.push(`\n### ${name} (${list.length})`)
    for (const v of list.slice(0, 20)) {
      const loc = v.line ? `${v.file}:${v.line}` : v.file
      lines.push(`- [${v.rule}] ${loc} — ${v.message}`)
    }
    if (list.length > 20) lines.push(`- ... (+${list.length - 20} more)`)
  }
  return textResult(lines.join('\n'), false)
}

export async function handleMcpMessage(
  msg: JsonRpcRequest,
  options: McpHandlerOptions = {},
): Promise<JsonRpcResponse | null> {
  const id = msg.id ?? null
  const method = msg.method
  if (!method) {
    return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid Request: missing method' } }
  }

  if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
    return null
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} }
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'gkit', version: getPackageVersion() },
      },
    }
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } }
  }

  if (method === 'tools/call') {
    const params = msg.params ?? {}
    const toolName = asString(params.name)
    const args = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Readonly<
      Record<string, unknown>
    >
    const root = path.resolve(options.root ?? process.cwd())

    try {
      if (toolName === 'gkit_search') {
        const assets = loadAiAssets({ root, aiDir: options.aiDir })
        const query = asString(args.query) ?? '*'
        const res = searchGKitApi(assets, query, { domain: asString(args.domain), limit: asNumber(args.limit) })
        return { jsonrpc: '2.0', id, result: textResult(formatSearchMarkdown(res)) }
      }
      if (toolName === 'gkit_show') {
        const symbol = asString(args.symbol)
        if (!symbol) return { jsonrpc: '2.0', id, result: textResult('Missing required parameter "symbol".', true) }
        const assets = loadAiAssets({ root, aiDir: options.aiDir })
        const res = showGKitSymbol(assets, symbol)
        return { jsonrpc: '2.0', id, result: textResult(formatShowMarkdown(res), !res.found) }
      }
      if (toolName === 'gkit_recipe') {
        const assets = loadAiAssets({ root, aiDir: options.aiDir })
        const res = showGKitRecipe(assets, asString(args.id))
        return { jsonrpc: '2.0', id, result: textResult(formatRecipeMarkdown(res), !res.found) }
      }
      if (toolName === 'gkit_tokens') {
        const assets = loadAiAssets({ root, aiDir: options.aiDir })
        const res = searchGKitTokens(assets, asString(args.query) ?? '', {
          layer: asString(args.layer) as TokenLayer | undefined,
          category: asString(args.category) as TokenCategory | undefined,
          limit: asNumber(args.limit),
        })
        return { jsonrpc: '2.0', id, result: textResult(formatTokensMarkdown(res)) }
      }
      if (toolName === 'gkit_check') {
        return { jsonrpc: '2.0', id, result: await runCheckTool(args, root) }
      }
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName ?? '<empty>'}` },
      }
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: textResult(`Tool execution failed: ${err instanceof Error ? err.message : String(err)}`, true),
      }
    }
  }

  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }
}

export async function runMcpServer(options: McpHandlerOptions = {}): Promise<number> {
  return await new Promise<number>((resolve) => {
    let buffer = ''
    let useContentLength = false
    let pending = Promise.resolve()

    const writeResponse = (response: JsonRpcResponse) => {
      const payload = JSON.stringify(response)
      if (useContentLength) {
        const bytes = Buffer.byteLength(payload, 'utf8')
        process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${payload}`)
      } else {
        process.stdout.write(`${payload}\n`)
      }
    }

    const dispatchRaw = (raw: string) => {
      pending = pending.then(async () => {
        let parsed: JsonRpcRequest
        try {
          parsed = JSON.parse(raw) as JsonRpcRequest
        } catch {
          writeResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
          return
        }
        const reply = await handleMcpMessage(parsed, options)
        if (reply) writeResponse(reply)
      })
    }

    const processBuffer = () => {
      while (buffer.length > 0) {
        const trimmedStart = buffer.trimStart()
        if (!trimmedStart) {
          buffer = ''
          return
        }
        if (/^content-length:/i.test(trimmedStart)) {
          useContentLength = true
          const headerEnd = buffer.indexOf('\r\n\r\n')
          if (headerEnd === -1) return
          const header = buffer.slice(0, headerEnd)
          const match = header.match(/content-length:\s*(\d+)/i)
          if (!match) {
            buffer = buffer.slice(headerEnd + 4)
            continue
          }
          const len = Number.parseInt(match[1]!, 10)
          const bodyStart = headerEnd + 4
          if (Buffer.byteLength(buffer.slice(bodyStart), 'utf8') < len) return
          const bodyBuf = Buffer.from(buffer.slice(bodyStart), 'utf8')
          const raw = bodyBuf.subarray(0, len).toString('utf8')
          buffer = bodyBuf.subarray(len).toString('utf8')
          dispatchRaw(raw)
        } else {
          const newlineIdx = buffer.indexOf('\n')
          if (newlineIdx === -1) return
          const line = buffer.slice(0, newlineIdx).trim()
          buffer = buffer.slice(newlineIdx + 1)
          if (line) dispatchRaw(line)
        }
      }
    }

    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk: string) => {
      buffer += chunk
      processBuffer()
    })
    process.stdin.on('end', () => {
      if (buffer.trim()) dispatchRaw(buffer.trim())
      pending.then(() => resolve(0))
    })
    process.stdin.resume()
  })
}
