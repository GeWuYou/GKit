export type DiffLineType = 'unchanged' | 'added' | 'removed'

export interface DiffLine {
  readonly type: DiffLineType
  readonly content: string
  readonly beforeLine?: number
  readonly afterLine?: number
}

export interface DiffCollapsedBlock {
  readonly type: 'collapsed'
  readonly count: number
  readonly startBeforeLine: number
  readonly startAfterLine: number
}

export type DiffEntry = DiffLine | DiffCollapsedBlock

export interface DiffSplitRow {
  readonly kind: 'pair' | 'collapsed'
  readonly left?: DiffLine
  readonly right?: DiffLine
  readonly collapsedCount?: number
}

export interface LineDiffResult {
  /** Complete sequence of line-level diff operations prior to optional context collapsing. */
  readonly lines: readonly DiffLine[]
  /** Display entries after applying `contextLines` collapsing (equals `lines` when `contextLines` is omitted). */
  readonly entries: readonly DiffEntry[]
  readonly addedCount: number
  readonly removedCount: number
  readonly unchangedCount: number
  readonly hasChanges: boolean
}

const MAX_LCS_CELLS = 2_000_000

function splitDiffLines(text: string): string[] {
  if (text.length === 0) return []
  const normalized = text.replace(/\r\n/g, '\n')
  const withoutTrailingNewline = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized
  return withoutTrailingNewline.split('\n')
}

function diffMiddleLcs(
  beforeMid: readonly string[],
  afterMid: readonly string[],
  beforeStartLine: number,
  afterStartLine: number,
): DiffLine[] {
  const m = beforeMid.length
  const n = afterMid.length
  const out: DiffLine[] = []

  if (m === 0) {
    for (let j = 0; j < n; j += 1) {
      out.push({ type: 'added', content: afterMid[j]!, afterLine: afterStartLine + j })
    }
    return out
  }
  if (n === 0) {
    for (let i = 0; i < m; i += 1) {
      out.push({ type: 'removed', content: beforeMid[i]!, beforeLine: beforeStartLine + i })
    }
    return out
  }

  // Safety guard against extreme inputs that would exceed reasonable DP memory
  if (m * n > MAX_LCS_CELLS) {
    for (let i = 0; i < m; i += 1) {
      out.push({ type: 'removed', content: beforeMid[i]!, beforeLine: beforeStartLine + i })
    }
    for (let j = 0; j < n; j += 1) {
      out.push({ type: 'added', content: afterMid[j]!, afterLine: afterStartLine + j })
    }
    return out
  }

  const cols = n + 1
  const dp = new Int32Array((m + 1) * cols)

  for (let i = m - 1; i >= 0; i -= 1) {
    const rowOffset = i * cols
    const nextRowOffset = (i + 1) * cols
    const bLine = beforeMid[i]
    for (let j = n - 1; j >= 0; j -= 1) {
      if (bLine === afterMid[j]) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1]! + 1
      } else {
        const down = dp[nextRowOffset + j]!
        const right = dp[rowOffset + j + 1]!
        dp[rowOffset + j] = down >= right ? down : right
      }
    }
  }

  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (beforeMid[i] === afterMid[j]) {
      out.push({
        type: 'unchanged',
        content: beforeMid[i]!,
        beforeLine: beforeStartLine + i,
        afterLine: afterStartLine + j,
      })
      i += 1
      j += 1
    } else if (dp[(i + 1) * cols + j]! >= dp[i * cols + j + 1]!) {
      out.push({ type: 'removed', content: beforeMid[i]!, beforeLine: beforeStartLine + i })
      i += 1
    } else {
      out.push({ type: 'added', content: afterMid[j]!, afterLine: afterStartLine + j })
      j += 1
    }
  }

  while (i < m) {
    out.push({ type: 'removed', content: beforeMid[i]!, beforeLine: beforeStartLine + i })
    i += 1
  }
  while (j < n) {
    out.push({ type: 'added', content: afterMid[j]!, afterLine: afterStartLine + j })
    j += 1
  }

  return out
}

function applyContextCollapsing(lines: readonly DiffLine[], contextLines: number): DiffEntry[] {
  const radius = Math.max(0, Math.floor(contextLines))
  const total = lines.length
  if (total === 0) return []

  const visible = new Uint8Array(total)
  let anyChanged = false

  for (let i = 0; i < total; i += 1) {
    if (lines[i]!.type !== 'unchanged') {
      anyChanged = true
      const start = Math.max(0, i - radius)
      const end = Math.min(total - 1, i + radius)
      for (let k = start; k <= end; k += 1) visible[k] = 1
    }
  }

  if (!anyChanged) {
    return [
      {
        type: 'collapsed',
        count: total,
        startBeforeLine: lines[0]!.beforeLine ?? 1,
        startAfterLine: lines[0]!.afterLine ?? 1,
      },
    ]
  }

  const entries: DiffEntry[] = []
  let i = 0
  while (i < total) {
    if (visible[i] === 1) {
      entries.push(lines[i]!)
      i += 1
    } else {
      const runStart = i
      while (i < total && visible[i] === 0) i += 1
      entries.push({
        type: 'collapsed',
        count: i - runStart,
        startBeforeLine: lines[runStart]!.beforeLine ?? 1,
        startAfterLine: lines[runStart]!.afterLine ?? 1,
      })
    }
  }
  return entries
}

/**
 * Pure-TypeScript LCS line diff with prefix/suffix trimming and optional hunk context collapsing.
 */
export function computeLineDiff(before: string, after: string, contextLines?: number): LineDiffResult {
  const beforeLines = splitDiffLines(before)
  const afterLines = splitDiffLines(after)

  let prefix = 0
  const minLen = Math.min(beforeLines.length, afterLines.length)
  while (prefix < minLen && beforeLines[prefix] === afterLines[prefix]) {
    prefix += 1
  }

  let suffix = 0
  const maxSuffix = minLen - prefix
  while (
    suffix < maxSuffix &&
    beforeLines[beforeLines.length - 1 - suffix] === afterLines[afterLines.length - 1 - suffix]
  ) {
    suffix += 1
  }

  const lines: DiffLine[] = []
  for (let i = 0; i < prefix; i += 1) {
    lines.push({
      type: 'unchanged',
      content: beforeLines[i]!,
      beforeLine: i + 1,
      afterLine: i + 1,
    })
  }

  const beforeMid = beforeLines.slice(prefix, beforeLines.length - suffix)
  const afterMid = afterLines.slice(prefix, afterLines.length - suffix)
  lines.push(...diffMiddleLcs(beforeMid, afterMid, prefix + 1, prefix + 1))

  const beforeSuffixStart = beforeLines.length - suffix
  const afterSuffixStart = afterLines.length - suffix
  for (let k = 0; k < suffix; k += 1) {
    lines.push({
      type: 'unchanged',
      content: beforeLines[beforeSuffixStart + k]!,
      beforeLine: beforeSuffixStart + k + 1,
      afterLine: afterSuffixStart + k + 1,
    })
  }

  let addedCount = 0
  let removedCount = 0
  let unchangedCount = 0
  for (const line of lines) {
    if (line.type === 'added') addedCount += 1
    else if (line.type === 'removed') removedCount += 1
    else unchangedCount += 1
  }

  const entries: readonly DiffEntry[] = contextLines !== undefined ? applyContextCollapsing(lines, contextLines) : lines

  return {
    lines,
    entries,
    addedCount,
    removedCount,
    unchangedCount,
    hasChanges: addedCount > 0 || removedCount > 0,
  }
}

/**
 * Pairs removed and added runs into aligned side-by-side rows for split diff presentation.
 */
export function buildSplitDiffRows(entries: readonly DiffEntry[]): DiffSplitRow[] {
  const rows: DiffSplitRow[] = []
  let i = 0

  while (i < entries.length) {
    const entry = entries[i]!
    if (entry.type === 'collapsed') {
      rows.push({ kind: 'collapsed', collapsedCount: entry.count })
      i += 1
      continue
    }

    if (entry.type === 'unchanged') {
      rows.push({ kind: 'pair', left: entry, right: entry })
      i += 1
      continue
    }

    const removedRun: DiffLine[] = []
    const addedRun: DiffLine[] = []
    while (i < entries.length && entries[i]!.type === 'removed') {
      removedRun.push(entries[i]! as DiffLine)
      i += 1
    }
    while (i < entries.length && entries[i]!.type === 'added') {
      addedRun.push(entries[i]! as DiffLine)
      i += 1
    }

    const pairCount = Math.max(removedRun.length, addedRun.length)
    for (let k = 0; k < pairCount; k += 1) {
      rows.push({
        kind: 'pair',
        left: removedRun[k],
        right: addedRun[k],
      })
    }
  }

  return rows
}
