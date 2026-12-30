import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildAiArtifacts } from '../scripts/build-ai-artifacts.js'
import { handleMcpMessage, MCP_PROTOCOL_VERSION, MCP_TOOLS } from '../src/cli/mcp.js'

const REPO_ROOT = path.resolve(import.meta.dirname, '..')
let fixtureOutDir = ''

beforeAll(() => {
  fixtureOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gkit-mcp-fixture-'))
  buildAiArtifacts(REPO_ROOT, fixtureOutDir)
}, 30_000)

afterAll(() => {
  if (fixtureOutDir) {
    fs.rmSync(fixtureOutDir, { recursive: true, force: true })
  }
})

describe('GKit Lean Stdio MCP Server', () => {
  it('exposes <= 5 tools with total schema strictly under 2500 bytes', () => {
    expect(MCP_TOOLS.length).toBe(5)
    const serializedBytes = Buffer.byteLength(JSON.stringify(MCP_TOOLS), 'utf8')
    expect(serializedBytes).toBeLessThan(2500)
  })

  it('handles initialize, tools/list, ping, and all 5 tools/call invocations cleanly', async () => {
    const opts = { root: REPO_ROOT, aiDir: path.join(fixtureOutDir, 'ai') }

    const init = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' }, opts)
    expect(init?.result).toMatchObject({ protocolVersion: MCP_PROTOCOL_VERSION })

    const notif = await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, opts)
    expect(notif).toBeNull()

    const ping = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'ping' }, opts)
    expect(ping?.result).toEqual({})

    const list = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, opts)
    const listResult = list?.result as { tools: typeof MCP_TOOLS }
    expect(listResult.tools.map((t) => t.name)).toEqual([
      'gkit_search',
      'gkit_show',
      'gkit_recipe',
      'gkit_tokens',
      'gkit_check',
    ])

    const search = await handleMcpMessage(
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'gkit_search', arguments: { query: 'Dialog' } } },
      opts,
    )
    const searchText = (search?.result as { content: Array<{ text: string }> }).content[0]!.text
    expect(searchText).toContain('Dialog')

    const show = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'gkit_show', arguments: { symbol: 'AppSelect' } },
      },
      opts,
    )
    const showText = (show?.result as { content: Array<{ text: string }> }).content[0]!.text
    expect(showText).toContain('AppSelect')
    expect(showText).toContain('layout')

    const recipe = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'gkit_recipe', arguments: { id: 'app-root-bootstrap' } },
      },
      opts,
    )
    const recipeText = (recipe?.result as { content: Array<{ text: string }> }).content[0]!.text
    expect(recipeText).toContain('WorkbenchProviders')

    const tokens = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: { name: 'gkit_tokens', arguments: { query: 'primary', limit: 10 } },
      },
      opts,
    )
    const tokensText = (tokens?.result as { content: Array<{ text: string }> }).content[0]!.text
    expect(tokensText).toContain('--app-primary')

    const check = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 8,
        method: 'tools/call',
        params: { name: 'gkit_check', arguments: { root: REPO_ROOT, checks: ['select-layout'] } },
      },
      opts,
    )
    const checkText = (check?.result as { content: Array<{ text: string }> }).content[0]!.text
    expect(checkText).toContain('Total violations: 0')

    const unknown = await handleMcpMessage(
      { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'gkit_unknown', arguments: {} } },
      opts,
    )
    expect(unknown?.error?.code).toBe(-32601)
  })
})
