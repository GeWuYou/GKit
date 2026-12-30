import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildAiArtifacts } from './build-ai-artifacts.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distDir = path.join(root, 'dist')

const cssFiles: ReadonlyArray<readonly [string, string]> = [
  ['src/styles/tokens.css', 'dist/tokens.css'],
  ['src/styles/styles.css', 'dist/styles.css'],
  ['src/styles/keyframes.css', 'dist/keyframes.css'],
  ['src/media/styles.css', 'dist/media/styles.css'],
]

for (const [srcRel, dstRel] of cssFiles) {
  const srcPath = path.join(root, srcRel)
  const dstPath = path.join(root, dstRel)
  fs.mkdirSync(path.dirname(dstPath), { recursive: true })
  fs.copyFileSync(srcPath, dstPath)
}

for (const binRel of ['checks/cli.js', 'cli/index.js']) {
  const cliPath = path.join(distDir, binRel)
  if (fs.existsSync(cliPath)) {
    const content = fs.readFileSync(cliPath, 'utf8')
    if (!content.startsWith('#!/usr/bin/env node')) {
      fs.writeFileSync(cliPath, `#!/usr/bin/env node\n${content}`, 'utf8')
    }
    fs.chmodSync(cliPath, 0o755)
  }
}

buildAiArtifacts(root)

console.log('✓ Copied styles, prepared CLI bins, and built AI artifacts')
