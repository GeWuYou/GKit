import { BUSINESS_ID_SOURCE } from '../platform/identifiers.js'

export const RESOURCE_ID_PATTERN = `^${BUSINESS_ID_SOURCE}$`

export type IdentifierRuleId = 'ID101' | 'ID102' | 'ID103' | 'ID104'

export interface IdentifierViolation {
  rule: IdentifierRuleId
  file: string
  line: number
  message: string
}

export interface InspectIdentifierContractOptions {
  /** Expected regex pattern on `components.schemas.ResourceID`. Defaults to `RESOURCE_ID_PATTERN`. */
  resourceIdPattern?: string
  /** Optional label prefix for violation `file` paths. Defaults to `'openapi'`. */
  sourceLabel?: string
}

type DocRecord = Record<string, unknown>

const EXCEPTION_KINDS = new Set([
  'natural',
  'security',
  'idempotency',
  'client',
  'diagnostic',
  'historical',
  'third-party',
])

export function isRecord(value: unknown): value is DocRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function isIdentifierFieldName(name: string): boolean {
  return name === 'id' || name === 'ids' || /_ids?$/.test(name) || /[a-z]Ids?$/.test(name)
}

function resolveJsonPointer(document: DocRecord, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined
  const segments = ref
    .slice(2)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
  let current: unknown = document
  for (const seg of segments) {
    if (!isRecord(current) || !(seg in current)) return undefined
    current = current[seg]
  }
  return current
}

function parseYamlScalar(raw: string): unknown {
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed === 'null' || trimmed === '~') return null
  if (trimmed === 'true') return true
  if (trimmed === 'false') return false
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2)
  ) {
    if (trimmed.startsWith("'")) {
      return trimmed.slice(1, -1).replace(/''/g, "'")
    }
    try {
      return JSON.parse(trimmed)
    } catch {
      return trimmed.slice(1, -1)
    }
  }
  if ((trimmed.startsWith('[') && trimmed.endsWith(']')) || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
    try {
      return JSON.parse(trimmed)
    } catch {
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        const inner = trimmed.slice(1, -1).trim()
        if (!inner) return []
        return inner.split(',').map((item) => parseYamlScalar(item))
      }
    }
  }
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed)
  return trimmed
}

function stripYamlInlineComment(line: string): string {
  let quote: string | null = null
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!
    if (quote) {
      if (ch === '\\' && quote === '"') {
        i += 1
        continue
      }
      if (ch === quote) quote = null
    } else if (ch === "'" || ch === '"') {
      quote = ch
    } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]!))) {
      return line.slice(0, i).trimEnd()
    }
  }
  return line.trimEnd()
}

function splitYamlKeyValue(text: string): { key: string; rest: string } | null {
  let quote: string | null = null
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (quote) {
      if (ch === '\\' && quote === '"') {
        i += 1
        continue
      }
      if (ch === quote) quote = null
    } else if (ch === "'" || ch === '"') {
      quote = ch
    } else if (ch === ':' && (i + 1 === text.length || /\s/.test(text[i + 1]!))) {
      const rawKey = text.slice(0, i).trim()
      const key = String(parseYamlScalar(rawKey))
      const rest = text.slice(i + 1).trim()
      return { key, rest }
    }
  }
  return null
}

/**
 * Lightweight zero-dependency parser for JSON or standard OpenAPI YAML documents.
 */
export function parseContractDocument(raw: string): DocRecord {
  const trimmed = raw.trim()
  if (!trimmed) return {}
  if (trimmed.startsWith('{')) {
    const parsed: unknown = JSON.parse(trimmed)
    if (!isRecord(parsed)) throw new Error('Expected OpenAPI contract root to be an object')
    return parsed
  }

  interface YamlLine {
    indent: number
    text: string
  }

  const lines: YamlLine[] = []
  for (const rawLine of raw.replace(/\r\n/g, '\n').split('\n')) {
    const cleaned = stripYamlInlineComment(rawLine)
    if (!cleaned.trim() || cleaned.trim() === '---' || cleaned.trim() === '...') continue
    const indent = cleaned.length - cleaned.trimStart().length
    lines.push({ indent, text: cleaned.trimStart() })
  }

  let index = 0

  function parseBlock(minIndent: number): unknown {
    if (index >= lines.length) return null
    const current = lines[index]!
    if (current.indent < minIndent) return null
    if (current.text.startsWith('- ') || current.text === '-') {
      return parseSequence(current.indent)
    }
    return parseMapping(current.indent)
  }

  function parseSequence(seqIndent: number): unknown[] {
    const arr: unknown[] = []
    while (index < lines.length) {
      const line = lines[index]!
      if (line.indent < seqIndent) break
      if (line.indent > seqIndent || (!line.text.startsWith('- ') && line.text !== '-')) break
      const afterDash = line.text === '-' ? '' : line.text.slice(2).trim()
      index += 1
      if (!afterDash) {
        arr.push(index < lines.length && lines[index]!.indent > seqIndent ? parseBlock(lines[index]!.indent) : null)
        continue
      }
      const kv = splitYamlKeyValue(afterDash)
      if (kv) {
        const itemIndent = seqIndent + 2
        const obj: DocRecord = {}
        obj[kv.key] = kv.rest
          ? parseYamlScalar(kv.rest)
          : index < lines.length && lines[index]!.indent > itemIndent
            ? parseBlock(lines[index]!.indent)
            : {}
        while (index < lines.length && lines[index]!.indent >= itemIndent) {
          const nextLine = lines[index]!
          if (nextLine.indent > itemIndent) break
          const nextKv = splitYamlKeyValue(nextLine.text)
          if (!nextKv) break
          index += 1
          obj[nextKv.key] = nextKv.rest
            ? parseYamlScalar(nextKv.rest)
            : index < lines.length && lines[index]!.indent > itemIndent
              ? parseBlock(lines[index]!.indent)
              : null
        }
        arr.push(obj)
      } else {
        arr.push(parseYamlScalar(afterDash))
      }
    }
    return arr
  }

  function parseMapping(mapIndent: number): DocRecord {
    const obj: DocRecord = {}
    while (index < lines.length) {
      const line = lines[index]!
      if (line.indent < mapIndent) break
      if (line.indent > mapIndent) break
      if (line.text.startsWith('- ') || line.text === '-') break
      const kv = splitYamlKeyValue(line.text)
      if (!kv) {
        index += 1
        continue
      }
      index += 1
      if (kv.rest) {
        obj[kv.key] = parseYamlScalar(kv.rest)
      } else if (index < lines.length && lines[index]!.indent > mapIndent) {
        obj[kv.key] = parseBlock(lines[index]!.indent)
      } else {
        obj[kv.key] = null
      }
    }
    return obj
  }

  const result = parseBlock(0)
  if (!isRecord(result)) throw new Error('Expected OpenAPI contract root to be a YAML mapping')
  return result
}

/**
 * Inspects a parsed OpenAPI contract document for canonical UUIDv7 `ResourceID` usage
 * and reasoned `x-identifier-kind` / `x-identifier-reason` exceptions (`ID101`).
 */
export function inspectIdentifierContract(
  document: Readonly<Record<string, unknown>>,
  options: InspectIdentifierContractOptions = {},
): IdentifierViolation[] {
  const expectedPattern = options.resourceIdPattern ?? RESOURCE_ID_PATTERN
  const labelPrefix = options.sourceLabel ?? 'openapi'
  const violations: IdentifierViolation[] = []

  function add(schemaPath: string, message: string) {
    violations.push({
      rule: 'ID101',
      file: `${labelPrefix}:${schemaPath}`,
      line: 1,
      message,
    })
  }

  function dereference(schema: DocRecord, seen: Set<string>): DocRecord {
    if (typeof schema.$ref !== 'string' || !schema.$ref.startsWith('#/') || seen.has(schema.$ref)) {
      return schema
    }
    seen.add(schema.$ref)
    const resolved = resolveJsonPointer(document, schema.$ref)
    return isRecord(resolved) ? dereference(resolved, seen) : schema
  }

  const resource =
    isRecord(document.components) && isRecord(document.components.schemas)
      ? document.components.schemas.ResourceID
      : undefined

  function isResource(schema: DocRecord, seen = new Set<string>()): boolean {
    if (schema === resource) return true
    if (typeof schema.$ref === 'string') {
      if (schema.$ref === '#/components/schemas/ResourceID') return true
      const target = dereference(schema, seen)
      if (target === schema) return false
      return isResource(target, seen)
    }
    if (schema.type === 'array' && isRecord(schema.items)) return isResource(schema.items, seen)
    for (const keyword of ['oneOf', 'anyOf']) {
      const members = schema[keyword]
      const hasEmpty =
        Array.isArray(members) &&
        members.some(
          (member) =>
            isRecord(member) &&
            (member.const === '' || (Array.isArray(member.enum) && member.enum.length === 1 && member.enum[0] === '')),
        )
      if (
        hasEmpty &&
        (schema['x-identifier-kind'] !== 'resource-or-empty' ||
          typeof schema['x-identifier-reason'] !== 'string' ||
          !schema['x-identifier-reason'].trim())
      ) {
        return false
      }
      if (Array.isArray(members) && members.some((member) => isRecord(member) && isResource(member, seen))) {
        return members.every(
          (member) =>
            isRecord(member) &&
            (isResource(member, new Set(seen)) ||
              member.type === 'null' ||
              member.const === '' ||
              (Array.isArray(member.enum) && member.enum.length === 1 && member.enum[0] === '')),
        )
      }
    }
    if (Array.isArray(schema.allOf)) {
      return schema.allOf.some((member) => isRecord(member) && isResource(member, new Set(seen)))
    }
    return false
  }

  function validateSchema(schema: DocRecord, schemaPath: string): { ok: boolean; reported: boolean } {
    const resolved = dereference(schema, new Set())
    const kind = schema['x-identifier-kind'] ?? resolved['x-identifier-kind']
    const reason = schema['x-identifier-reason'] ?? resolved['x-identifier-reason']

    if (
      kind !== undefined &&
      !EXCEPTION_KINDS.has(String(kind)) &&
      kind !== 'resource' &&
      kind !== 'resource-or-empty'
    ) {
      add(schemaPath, `Unknown x-identifier-kind classification "${String(kind)}"`)
      return { ok: false, reported: true }
    }
    if (kind === 'resource-or-empty' && (typeof reason !== 'string' || !reason.trim())) {
      add(schemaPath, 'resource-or-empty requires x-identifier-reason and ResourceID/empty composition')
      return { ok: false, reported: true }
    }
    if (EXCEPTION_KINDS.has(String(kind))) {
      if (typeof reason !== 'string' || !reason.trim()) {
        add(schemaPath, 'Identifier exceptions require a non-empty x-identifier-reason')
        return { ok: false, reported: true }
      }
      return { ok: true, reported: false }
    }
    return { ok: isResource(schema), reported: false }
  }

  if (
    !isRecord(resource) ||
    resource.type !== 'string' ||
    resource.format !== 'uuid' ||
    resource.pattern !== expectedPattern
  ) {
    add('components.schemas.ResourceID', 'ResourceID must be the canonical lowercase UUIDv7 string schema')
  }

  function visit(value: unknown, currentPath: string) {
    if (Array.isArray(value)) {
      value.forEach((item, idx) => visit(item, `${currentPath}[${idx}]`))
      return
    }
    if (!isRecord(value)) return

    if (isRecord(value.properties)) {
      for (const [name, schema] of Object.entries(value.properties)) {
        if (!isIdentifierFieldName(name)) continue
        const propPath = `${currentPath}.properties.${name}`
        if (!isRecord(schema)) {
          add(
            propPath,
            'Resource identifiers must reference ResourceID; declare a reasoned exception for other identifier semantics',
          )
        } else {
          const check = validateSchema(schema, propPath)
          if (!check.ok && !check.reported) {
            add(
              propPath,
              'Resource identifiers must reference ResourceID; declare a reasoned exception for other identifier semantics',
            )
          }
        }
      }
    }

    if (
      (value.in === 'path' || value.in === 'query') &&
      typeof value.name === 'string' &&
      isIdentifierFieldName(value.name) &&
      isRecord(value.schema)
    ) {
      const check = validateSchema(value.schema, `${currentPath}.schema`)
      if (!check.ok && !check.reported) {
        add(
          `${currentPath}.schema`,
          'Resource path/query parameters must reference ResourceID or declare a reasoned exception',
        )
      }
    }

    if (typeof value.pattern === 'string' && value.pattern.includes('0-7') && value.pattern.includes('0-9A-H')) {
      const kind = value['x-identifier-kind']
      if (!(
        EXCEPTION_KINDS.has(String(kind)) &&
        typeof value['x-identifier-reason'] === 'string' &&
        value['x-identifier-reason'].trim()
      )) {
        add(
          currentPath,
          'Legacy ULID patterns require an explicit historical/security exception with x-identifier-reason',
        )
      }
    }

    for (const [key, child] of Object.entries(value)) {
      visit(child, currentPath ? `${currentPath}.${key}` : key)
    }
  }

  visit(document, '')
  return violations
}
