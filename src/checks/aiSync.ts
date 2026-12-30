import path from 'node:path'
import { syncAiContext } from '../cli/sync.js'
import { normalizeRelPath, type ScopedCheckOptions } from './shared.js'

export type AiSyncRuleId = 'ai-sync-drift' | 'ai-sync-error'

export interface AiSyncViolation {
  rule: AiSyncRuleId
  file: string
  line?: number
  message: string
}

export interface AiSyncGovernanceOptions extends ScopedCheckOptions {
  /** Opt-in: enable AGENTS.md + .agents/skills/gkit-* drift enforcement. Defaults to `false`. */
  enabled?: boolean
  /** Relative or absolute path to AGENTS.md from `frontendRoot`. Defaults to `'AGENTS.md'`. */
  agentsFile?: string
  /** Relative or absolute path to skills directory from `frontendRoot`. Defaults to `'.agents/skills'`. */
  skillsDir?: string
  /** Allow offline lockfile-only validation when installed AI metadata is unavailable. Defaults to `true`. */
  offline?: boolean
  /** Optional explicit AI metadata directory override. */
  aiDir?: string
  /** Optional explicit skills source directory override. */
  skillsSource?: string
}

export function checkAiSyncGovernance(frontendRoot: string, options: AiSyncGovernanceOptions = {}): AiSyncViolation[] {
  if (!options.enabled) return []

  const agentsFile = options.agentsFile ?? 'AGENTS.md'
  const skillsDir = options.skillsDir ?? '.agents/skills'

  try {
    const res = syncAiContext({
      root: frontendRoot,
      agentsFile,
      skillsDir,
      checkOnly: true,
      offline: options.offline ?? true,
      aiDir: options.aiDir,
      skillsSource: options.skillsSource,
    })

    if (res.inSync) return []
    return res.drifts.map((drift) => {
      const targetRel = normalizeRelPath(path.relative(frontendRoot, res.agentsFile))
      return {
        rule: 'ai-sync-drift',
        file: targetRel || agentsFile,
        message: `${drift}. Run \`bunx gkit ai sync --agents ${agentsFile} --skills-dir ${skillsDir}\` to synchronize.`,
      }
    })
  } catch (err) {
    return [
      {
        rule: 'ai-sync-error',
        file: agentsFile,
        message: `AI sync governance check failed: ${err instanceof Error ? err.message : String(err)}`,
      },
    ]
  }
}
