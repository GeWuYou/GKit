import fs from 'node:fs'
import path from 'node:path'
import * as csstree from 'css-tree'
import type { TokenCategory, TokenEntry, TokenLayer, TokensIndexDocument } from '../src/cli/types.js'

interface MutableToken {
  name: string
  layer: TokenLayer
  category: TokenCategory
  lightValue?: string
  darkValue?: string
  calibratedLightValue?: string
  calibratedDarkValue?: string
  sourceFile: string
}

function classifyToken(name: string, sourceFile: string): { layer: TokenLayer; category: TokenCategory } {
  if (name.startsWith('--gkit-media-') || sourceFile.includes('media/')) {
    return { layer: 'component', category: 'media' }
  }
  if (name.startsWith('--app-z-')) return { layer: 'primitive', category: 'z-index' }
  if (name.startsWith('--app-radius-')) return { layer: 'primitive', category: 'radius' }
  if (name.startsWith('--app-motion-') || name.startsWith('--app-marquee-')) {
    return { layer: 'primitive', category: 'motion' }
  }
  if (name.startsWith('--app-font-')) return { layer: 'primitive', category: 'typography' }
  if (name.startsWith('--app-density-') || name.startsWith('--app-page-pad-')) {
    return { layer: 'primitive', category: 'spacing' }
  }
  if (name.startsWith('--app-shadow-')) return { layer: 'semantic', category: 'shadow' }
  if (
    name.startsWith('--app-table-') ||
    name.startsWith('--app-list-') ||
    name.startsWith('--app-select-') ||
    name.startsWith('--app-scrollbar-') ||
    name.startsWith('--app-switch-') ||
    name.startsWith('--app-sidebar-') ||
    name.startsWith('--app-drawer-') ||
    name.startsWith('--app-mobile-') ||
    name.startsWith('--app-header-') ||
    name.startsWith('--app-control-') ||
    name.startsWith('--app-touch-')
  ) {
    return { layer: 'component', category: name.includes('thumb') || name.includes('bg') ? 'color' : 'layout' }
  }
  if (
    name.startsWith('--app-bg') ||
    name.startsWith('--app-surface') ||
    name.startsWith('--app-fg') ||
    name.startsWith('--app-border') ||
    name.startsWith('--app-primary') ||
    name.startsWith('--app-accent') ||
    name.startsWith('--app-success') ||
    name.startsWith('--app-warning') ||
    name.startsWith('--app-danger') ||
    name.startsWith('--app-info') ||
    name.startsWith('--app-on-') ||
    name.startsWith('--app-ring') ||
    name.startsWith('--app-scrim') ||
    name.startsWith('--app-gold') ||
    name.startsWith('--app-swatch') ||
    name.startsWith('--app-hero-')
  ) {
    return { layer: 'semantic', category: 'color' }
  }
  if (name.startsWith('--app-page-') || name.startsWith('--app-safe-') || name.startsWith('--app-focus-')) {
    return { layer: 'primitive', category: 'layout' }
  }
  return { layer: 'semantic', category: 'other' }
}

type SelectorSlot = 'light' | 'dark' | 'calibratedLight' | 'calibratedDark' | 'skip'

function resolveSelectorSlot(selectorText: string): SelectorSlot {
  const s = selectorText.trim()
  if (s.includes('data-accent=') || s.includes('data-density=')) return 'skip'
  const isCalibrated = s.includes("data-surface='calibrated'") || s.includes('data-surface="calibrated"')
  const isDark = s.includes("data-theme='dark'") || s.includes('data-theme="dark"') || s.includes('.dark')
  if (isCalibrated && isDark) return 'calibratedDark'
  if (isCalibrated) return 'calibratedLight'
  if (isDark) return 'dark'
  if (s.includes(':root') || s.includes('data-appearance-scope') || s.includes('data-media-backdrop')) return 'light'
  return 'skip'
}

export function extractTokensIndex(root: string, version: string): TokensIndexDocument {
  const sources = ['src/styles/tokens.css', 'src/media/styles.css']
  const map = new Map<string, MutableToken>()

  for (const rel of sources) {
    const abs = path.join(root, rel)
    if (!fs.existsSync(abs)) continue
    const css = fs.readFileSync(abs, 'utf8')
    const ast = csstree.parse(css, { parseValue: false })

    csstree.walk(ast, {
      visit: 'Rule',
      enter(node) {
        if (node.type !== 'Rule' || !node.prelude || !node.block) return
        const selectorText = csstree.generate(node.prelude)
        const slot = resolveSelectorSlot(selectorText)
        if (slot === 'skip') return

        csstree.walk(node.block, {
          visit: 'Declaration',
          enter(decl) {
            if (decl.type !== 'Declaration') return
            const prop = decl.property
            if (!prop.startsWith('--app-') && !prop.startsWith('--gkit-')) return
            const val = csstree.generate(decl.value).replace(/\s+/g, ' ').trim()
            let entry = map.get(prop)
            if (!entry) {
              const { layer, category } = classifyToken(prop, rel)
              entry = { name: prop, layer, category, sourceFile: rel }
              map.set(prop, entry)
            }
            if (slot === 'light' && !entry.lightValue) entry.lightValue = val
            else if (slot === 'dark' && !entry.darkValue) entry.darkValue = val
            else if (slot === 'calibratedLight' && !entry.calibratedLightValue) entry.calibratedLightValue = val
            else if (slot === 'calibratedDark' && !entry.calibratedDarkValue) entry.calibratedDarkValue = val
          },
        })
      },
    })
  }

  const tokens: TokenEntry[] = [...map.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({
      name: t.name,
      layer: t.layer,
      category: t.category,
      ...(t.lightValue !== undefined ? { lightValue: t.lightValue } : {}),
      ...(t.darkValue !== undefined ? { darkValue: t.darkValue } : {}),
      ...(t.calibratedLightValue !== undefined ? { calibratedLightValue: t.calibratedLightValue } : {}),
      ...(t.calibratedDarkValue !== undefined ? { calibratedDarkValue: t.calibratedDarkValue } : {}),
      sourceFile: t.sourceFile,
    }))

  return {
    schemaVersion: 1,
    version,
    tokens,
  }
}
