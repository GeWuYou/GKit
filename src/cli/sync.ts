import fs from 'node:fs'
import path from 'node:path'
import { loadAiAssets } from './discovery.js'
import type { CapabilityEntry, LoadedAiAssets } from './types.js'

export const AI_INDEX_START = '<!-- gkit:ai-index:start -->'
export const AI_INDEX_END = '<!-- gkit:ai-index:end -->'
export const AI_INDEX_MAX_BYTES = 4096
export const SKILL_DIR_PREFIX = 'gkit-'

const SKIP_SKILL_ENTRIES = new Set(['.DS_Store', '__pycache__'])
const AI_INDEX_HEADER_VERSION_RE = /^##\s+GKit AI Index \((?:v(?<ver>[0-9]+\.[0-9]+\.[0-9]+[^)]*)|(?<state>unknown))\)/m

function compactCell(text: string, maxLen: number): string {
  const cleaned = text.replace(/\s+/g, ' ').replace(/\|/g, '/').trim()
  if (cleaned.length <= maxLen) return cleaned
  return `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`
}

function utf8ByteLength(text: string): number {
  return Buffer.byteLength(text, 'utf8')
}

function listSourceSkillDirs(skillsSourceDir: string | null): string[] {
  if (!skillsSourceDir || !fs.existsSync(skillsSourceDir)) return []
  return fs
    .readdirSync(skillsSourceDir, { withFileTypes: true })
    .filter((entry) => !entry.isSymbolicLink() && entry.isDirectory() && entry.name.startsWith(SKILL_DIR_PREFIX))
    .map((entry) => entry.name)
    .sort()
}

export function renderAiIndexBlock(
  assets: LoadedAiAssets,
  skillNames: readonly string[],
  skillsDirDisplay = '.agents/skills',
): string {
  const versionLabel = assets.locations.packageVersion ? `v${assets.locations.packageVersion}` : 'unknown'
  const capabilities: readonly CapabilityEntry[] = assets.capabilityMap?.capabilities ?? []
  const subpathCount = assets.apiIndex?.subpaths.length ?? 0

  const headerLines = [
    AI_INDEX_START,
    `## GKit AI Index (${versionLabel})`,
    `- Package: \`@gewuyou/gkit-ui\` (${versionLabel}${subpathCount > 0 ? `, ${subpathCount} subpaths` : ''})`,
    '- Mandatory discovery rule: Before hand-rolling UI components, dialogs, tables, filters, date pickers, tokens, or hooks, run `bunx gkit api search <query>`, `bunx gkit api show <Symbol>`, `bunx gkit api tokens <query>`, or `bunx gkit api recipe <id>` (or use `gkit mcp`).',
    '',
    '| Need | Entrypoints (Subpath) | Never Hand-Roll |',
    '| :--- | :--- | :--- |',
  ]

  const skillLines: string[] = []
  if (skillNames.length > 0) {
    skillLines.push('', '### Synced GKit Skills')
    const normalizedDisplay = skillsDirDisplay.replace(/\\/g, '/').replace(/\/+$/, '')
    for (const name of [...skillNames].sort().slice(0, 8)) {
      skillLines.push(`- \`${name}\`: \`${normalizedDisplay}/${name}/SKILL.md\``)
    }
  }

  const assemble = (rows: readonly string[], sk: readonly string[]) =>
    [...headerLines, ...rows, ...sk, AI_INDEX_END].join('\n')

  while (skillLines.length > 0 && utf8ByteLength(assemble([], skillLines)) > AI_INDEX_MAX_BYTES - 256) {
    skillLines.pop()
    if (skillLines.length <= 2) skillLines.length = 0
  }

  const ordered = [...capabilities].sort(
    (a, b) => Number(Boolean(a.optional)) - Number(Boolean(b.optional)) || a.domain.localeCompare(b.domain),
  )

  const rows: string[] = []
  let omitted = 0
  for (let idx = 0; idx < ordered.length; idx += 1) {
    const cap = ordered[idx]!
    const need = compactCell(cap.intent || cap.id, 42)
    const syms = cap.entrySymbols.slice(0, 2).join(', ') || cap.id
    const subShort = cap.subpath.replace('@gewuyou/gkit-ui', '.')
    const ep = compactCell(`\`${syms}\` (${subShort})`, 52)
    const never = compactCell(cap.neverHandRoll[0] ?? '-', 44)
    const row = `| ${need} | ${ep} | ${never} |`
    const remaining = ordered.length - (idx + 1)
    const moreRow = remaining > 0 ? `| ... | Run \`bunx gkit api search <query>\` (+${remaining} more) | - |` : null
    const candidate = moreRow ? [...rows, row, moreRow] : [...rows, row]
    if (utf8ByteLength(assemble(candidate, skillLines)) <= AI_INDEX_MAX_BYTES) {
      rows.push(row)
    } else {
      omitted = ordered.length - idx
      break
    }
  }

  if (rows.length === 0 && ordered.length === 0) {
    rows.push('| Discover GKit APIs | `bunx gkit api search <query>` | Hand-rolled UI primitives |')
  } else if (omitted > 0) {
    const moreRow = `| ... | Run \`bunx gkit api search <query>\` (+${omitted} more) | - |`
    if (utf8ByteLength(assemble([...rows, moreRow], skillLines)) <= AI_INDEX_MAX_BYTES) {
      rows.push(moreRow)
    }
  }

  let rendered = assemble(rows, skillLines)
  if (utf8ByteLength(rendered) > AI_INDEX_MAX_BYTES) {
    const suffix = `\n${AI_INDEX_END}`
    const budget = AI_INDEX_MAX_BYTES - utf8ByteLength(suffix)
    const body = Buffer.from(rendered.slice(0, -AI_INDEX_END.length).trimEnd(), 'utf8')
      .subarray(0, Math.max(0, budget))
      .toString('utf8')
      .trimEnd()
    rendered = `${body}${suffix}`
  }
  return rendered
}

export function mergeAgentsContent(existing: string | null, block: string): string {
  if (existing === null) return `${block}\n`
  const startIdx = existing.indexOf(AI_INDEX_START)
  const endIdx = existing.indexOf(AI_INDEX_END)
  if ((startIdx === -1) !== (endIdx === -1)) {
    throw new Error(`Unbalanced GKit AI index markers: expected both "${AI_INDEX_START}" and "${AI_INDEX_END}".`)
  }
  if (startIdx !== -1 && endIdx !== -1) {
    if (endIdx < startIdx) {
      throw new Error('Invalid GKit AI index marker order: end marker appears before start marker.')
    }
    return `${existing.slice(0, startIdx)}${block}${existing.slice(endIdx + AI_INDEX_END.length)}`
  }
  if (!existing) return `${block}\n`
  const sep = existing.endsWith('\n\n') ? '' : existing.endsWith('\n') ? '\n' : '\n\n'
  return `${existing}${sep}${block}\n`
}

function commonAncestorDir(a: string, b: string): string {
  const resolvedA = path.resolve(a)
  const resolvedB = path.resolve(b)
  const partsA = resolvedA.split(path.sep)
  const partsB = resolvedB.split(path.sep)
  const shared: string[] = []
  for (let i = 0; i < Math.min(partsA.length, partsB.length); i += 1) {
    if (partsA[i] !== partsB[i]) break
    shared.push(partsA[i]!)
  }
  if (shared.length === 0) return path.parse(resolvedA).root
  const joined = shared.join(path.sep)
  return joined || path.parse(resolvedA).root
}

function assertNoSymlinkComponents(targetPath: string, stopAt: string): void {
  const normStop = path.resolve(stopAt)
  let current = path.resolve(targetPath)
  const chain: string[] = []
  while (true) {
    chain.push(current)
    const parent = path.dirname(current)
    if (current === normStop || parent === current) break
    current = parent
  }
  for (const node of chain.reverse()) {
    if (fs.existsSync(node) && fs.lstatSync(node).isSymbolicLink()) {
      throw new Error(`Refusing symlink path component: ${node}`)
    }
  }
}

function assertContainedRealPath(targetPath: string, boundaryReal: string): void {
  const resolved = fs.existsSync(targetPath)
    ? fs.realpathSync(targetPath)
    : path.resolve(fs.realpathSync(path.dirname(targetPath)), path.basename(targetPath))
  const rel = path.relative(boundaryReal, resolved)
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Refusing path outside managed boundary "${boundaryReal}": ${targetPath}`)
  }
}

function collectTreeFiles(dir: string, rejectSymlinks: boolean, boundaryReal?: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>()
  const walk = (cur: string) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (SKIP_SKILL_ENTRIES.has(entry.name)) continue
      const full = path.join(cur, entry.name)
      const stat = fs.lstatSync(full)
      if (stat.isSymbolicLink()) {
        if (rejectSymlinks) throw new Error(`Refusing symlink inside managed skills directory: ${full}`)
        continue
      }
      if (boundaryReal) assertContainedRealPath(full, boundaryReal)
      if (stat.isDirectory()) {
        walk(full)
      } else if (stat.isFile()) {
        files.set(path.relative(dir, full).replace(/\\/g, '/'), fs.readFileSync(full))
      }
    }
  }
  if (fs.existsSync(dir)) walk(dir)
  return files
}

export interface SyncAiOptions {
  readonly root?: string
  readonly agentsFile?: string
  readonly skillsDir?: string
  readonly checkOnly?: boolean
  readonly offline?: boolean
  readonly aiDir?: string | null
  readonly skillsSource?: string | null
}

export interface SyncAiResult {
  readonly inSync: boolean
  readonly checkOnly: boolean
  readonly offline: boolean
  readonly changed: boolean
  readonly version: string | null
  readonly blockBytes: number
  readonly maxBytes: number
  readonly agentsFile: string
  readonly agentsChanged: boolean
  readonly skillsDir: string
  readonly skillsAdded: readonly string[]
  readonly skillsUpdated: readonly string[]
  readonly skillsRemoved: readonly string[]
  readonly skillsUnchanged: readonly string[]
  readonly drifts: readonly string[]
  readonly warnings: readonly string[]
}

export function checkOfflineLockfileSync(
  assets: LoadedAiAssets,
  resolvedAgents: string,
  resolvedSkills: string,
): SyncAiResult {
  const drifts: string[] = []
  let blockBytes = 0
  if (!fs.existsSync(resolvedAgents)) {
    drifts.push(`agents_file_missing: ${resolvedAgents}`)
  } else {
    const text = fs.readFileSync(resolvedAgents, 'utf8')
    const s = text.indexOf(AI_INDEX_START)
    const e = text.indexOf(AI_INDEX_END)
    if (s === -1 && e === -1) {
      drifts.push(`agents_ai_index_missing: ${resolvedAgents}`)
    } else if (s === -1 || e === -1 || e < s) {
      drifts.push(`agents_markers_unbalanced: ${resolvedAgents}`)
    } else {
      const block = text.slice(s, e + AI_INDEX_END.length)
      blockBytes = utf8ByteLength(block)
      if (blockBytes > AI_INDEX_MAX_BYTES) {
        drifts.push(`agents_block_too_large: ${blockBytes} B > ${AI_INDEX_MAX_BYTES} B (${resolvedAgents})`)
      }
      const m = AI_INDEX_HEADER_VERSION_RE.exec(block)
      if (!m) {
        drifts.push(`agents_header_missing: ${resolvedAgents}`)
      } else if (assets.locations.packageVersion && m.groups?.ver !== assets.locations.packageVersion) {
        drifts.push(
          `agents_version_drift: header=v${m.groups?.ver ?? 'unknown'} expected=v${assets.locations.packageVersion}`,
        )
      }
    }
  }

  const unchanged: string[] = []
  if (fs.existsSync(resolvedSkills) && fs.statSync(resolvedSkills).isDirectory()) {
    for (const entry of fs.readdirSync(resolvedSkills).sort()) {
      if (!entry.startsWith(SKILL_DIR_PREFIX)) continue
      const full = path.join(resolvedSkills, entry)
      if (fs.lstatSync(full).isSymbolicLink()) {
        throw new Error(`Refusing symlink inside managed skills directory: ${full}`)
      }
      if (!fs.existsSync(path.join(full, 'SKILL.md'))) {
        drifts.push(`skill_invalid: ${full}`)
      } else {
        unchanged.push(entry)
      }
    }
  }

  return {
    inSync: drifts.length === 0,
    checkOnly: true,
    offline: true,
    changed: drifts.length > 0,
    version: assets.locations.packageVersion,
    blockBytes,
    maxBytes: AI_INDEX_MAX_BYTES,
    agentsFile: resolvedAgents,
    agentsChanged: false,
    skillsDir: resolvedSkills,
    skillsAdded: [],
    skillsUpdated: [],
    skillsRemoved: [],
    skillsUnchanged: unchanged,
    drifts,
    warnings: assets.locations.warnings,
  }
}

export function syncAiContext(options: SyncAiOptions = {}): SyncAiResult {
  const root = path.resolve(options.root ?? process.cwd())
  const assets = loadAiAssets({ root, aiDir: options.aiDir, skillsDir: options.skillsSource })
  const resolvedAgents = path.resolve(root, options.agentsFile ?? 'AGENTS.md')
  const resolvedSkills = path.resolve(root, options.skillsDir ?? '.agents/skills')
  const checkOnly = Boolean(options.checkOnly)
  const offline = Boolean(options.offline)

  assertNoSymlinkComponents(resolvedAgents, commonAncestorDir(root, resolvedAgents))
  assertNoSymlinkComponents(resolvedSkills, commonAncestorDir(root, resolvedSkills))

  const metadataMissing = !assets.capabilityMap && !assets.skillsDir
  if (checkOnly && offline && metadataMissing) {
    return checkOfflineLockfileSync(assets, resolvedAgents, resolvedSkills)
  }
  if (metadataMissing) {
    throw new Error(
      'No GKit AI metadata found (neither dist/ai/capability-map.json nor dist/skills was discovered). Run `bun install` or pass --ai-dir.',
    )
  }

  const skillNames = listSourceSkillDirs(assets.skillsDir)
  const relSkills = path.relative(path.dirname(resolvedAgents), resolvedSkills).replace(/\\/g, '/')
  const skillsDisplay = relSkills || '.'
  const block = renderAiIndexBlock(assets, skillNames, skillsDisplay)
  const blockBytes = utf8ByteLength(block)

  const drifts: string[] = []
  const agentsExists = fs.existsSync(resolvedAgents)
  const rawExistingText = agentsExists ? fs.readFileSync(resolvedAgents, 'utf8') : null
  const existingText = rawExistingText === null ? null : rawExistingText.replace(/\r\n/g, '\n')
  const desiredText = mergeAgentsContent(existingText, block)
  const agentsChanged = !agentsExists || existingText !== desiredText
  if (agentsChanged) {
    drifts.push(agentsExists ? `agents_block_out_of_date: ${resolvedAgents}` : `agents_file_missing: ${resolvedAgents}`)
  }

  const skillsAdded: string[] = []
  const skillsUpdated: string[] = []
  const skillsRemoved: string[] = []
  const skillsUnchanged: string[] = []

  if (assets.skillsDir) {
    const desiredSet = new Set(skillNames)
    const skillsBoundary = fs.existsSync(resolvedSkills) ? fs.realpathSync(resolvedSkills) : null
    if (fs.existsSync(resolvedSkills) && fs.statSync(resolvedSkills).isDirectory()) {
      for (const entry of fs.readdirSync(resolvedSkills).sort()) {
        if (!entry.startsWith(SKILL_DIR_PREFIX)) continue
        const dest = path.join(resolvedSkills, entry)
        if (fs.lstatSync(dest).isSymbolicLink()) {
          throw new Error(`Refusing symlink inside managed skills directory: ${dest}`)
        }
        if (skillsBoundary) assertContainedRealPath(dest, skillsBoundary)
        if (!desiredSet.has(entry)) {
          skillsRemoved.push(entry)
          drifts.push(`skill_stale_dir: ${dest}`)
        }
      }
    }

    for (const name of skillNames) {
      const srcDir = path.join(assets.skillsDir, name)
      const destDir = path.join(resolvedSkills, name)
      const srcFiles = collectTreeFiles(srcDir, false)
      if (!fs.existsSync(destDir)) {
        skillsAdded.push(name)
        drifts.push(`skill_missing: ${destDir}`)
        continue
      }
      if (fs.lstatSync(destDir).isSymbolicLink()) {
        throw new Error(`Refusing symlink inside managed skills directory: ${destDir}`)
      }
      const destFiles = collectTreeFiles(destDir, true, skillsBoundary ?? undefined)
      const sameKeys = srcFiles.size === destFiles.size && [...srcFiles.keys()].every((k) => destFiles.has(k))
      const sameBytes = sameKeys && [...srcFiles.entries()].every(([k, buf]) => destFiles.get(k)?.equals(buf))
      if (sameBytes) {
        skillsUnchanged.push(name)
      } else {
        skillsUpdated.push(name)
        drifts.push(`skill_out_of_date: ${destDir}`)
      }
    }

    if (!checkOnly) {
      fs.mkdirSync(resolvedSkills, { recursive: true })
      const realBoundary = fs.realpathSync(resolvedSkills)
      for (const stale of skillsRemoved) {
        const target = path.join(resolvedSkills, stale)
        assertContainedRealPath(target, realBoundary)
        fs.rmSync(target, { recursive: true, force: true })
      }
      for (const name of [...skillsAdded, ...skillsUpdated]) {
        const srcDir = path.join(assets.skillsDir, name)
        const destDir = path.join(resolvedSkills, name)
        const srcFiles = collectTreeFiles(srcDir, false)
        if (fs.existsSync(destDir)) {
          assertContainedRealPath(destDir, realBoundary)
          fs.rmSync(destDir, { recursive: true, force: true })
        }
        fs.mkdirSync(destDir, { recursive: true })
        for (const [rel, buf] of srcFiles.entries()) {
          const outFile = path.join(destDir, rel)
          fs.mkdirSync(path.dirname(outFile), { recursive: true })
          assertContainedRealPath(outFile, realBoundary)
          fs.writeFileSync(outFile, buf)
        }
      }
    }
  }

  if (!checkOnly && agentsChanged) {
    fs.mkdirSync(path.dirname(resolvedAgents), { recursive: true })
    fs.writeFileSync(resolvedAgents, desiredText, 'utf8')
  }

  return {
    inSync: checkOnly ? drifts.length === 0 : true,
    checkOnly,
    offline,
    changed: drifts.length > 0,
    version: assets.locations.packageVersion,
    blockBytes,
    maxBytes: AI_INDEX_MAX_BYTES,
    agentsFile: resolvedAgents,
    agentsChanged,
    skillsDir: resolvedSkills,
    skillsAdded,
    skillsUpdated,
    skillsRemoved,
    skillsUnchanged,
    drifts,
    warnings: assets.locations.warnings,
  }
}
