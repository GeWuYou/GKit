import { describe, expect, it } from 'vitest'
import { createWorkbenchManualChunks, extractNodeModulePackageName } from '../src/vite/index.js'

describe('extractNodeModulePackageName', () => {
  it('extracts unscoped, scoped, Windows, and pnpm nested package names', () => {
    expect(extractNodeModulePackageName('/app/node_modules/react/index.js')).toBe('react')
    expect(extractNodeModulePackageName('/app/node_modules/@radix-ui/react-dialog/dist/index.mjs')).toBe(
      '@radix-ui/react-dialog',
    )
    expect(extractNodeModulePackageName('C:\\repo\\node_modules\\lucide-react\\dist\\esm\\icons.js')).toBe(
      'lucide-react',
    )
    expect(
      extractNodeModulePackageName(
        '/repo/node_modules/.pnpm/react-dom@19.1.0_react@19.1.0/node_modules/react-dom/client.js',
      ),
    ).toBe('react-dom')
    expect(extractNodeModulePackageName('/app/src/components/Button.tsx')).toBeUndefined()
  })
})

describe('createWorkbenchManualChunks', () => {
  it('groups core workbench vendors accurately without misclassifying similar names or app files', () => {
    const manualChunks = createWorkbenchManualChunks()

    expect(manualChunks('/app/node_modules/react/index.js')).toBe('vendor-react')
    expect(manualChunks('/app/node_modules/react-dom/client.js')).toBe('vendor-react')
    expect(manualChunks('/app/node_modules/scheduler/index.js')).toBe('vendor-react')
    expect(manualChunks('/app/node_modules/@radix-ui/react-tabs/dist/index.mjs')).toBe('vendor-radix')
    expect(manualChunks('/app/node_modules/lucide-react/dist/esm/lucide-react.js')).toBe('vendor-lucide')
    expect(manualChunks('/app/node_modules/@gewuyou/gkit-ui/dist/index.js')).toBe('vendor-gkit')

    expect(manualChunks('/app/node_modules/react-hook-form/dist/index.esm.mjs')).toBeUndefined()
    expect(manualChunks('/app/node_modules/@tanstack/react-query/build/modern/index.js')).toBeUndefined()
    expect(manualChunks('/app/src/pages/Dashboard.tsx')).toBeUndefined()
  })

  it('supports enabling all or selected optional vendors', () => {
    const allOptional = createWorkbenchManualChunks({ includeOptionalVendors: true })

    expect(allOptional('/app/node_modules/@tanstack/react-table/build/lib/index.mjs')).toBe('vendor-tanstack')
    expect(allOptional('/app/node_modules/react-router-dom/dist/index.js')).toBe('vendor-router')
    expect(allOptional('/app/node_modules/react-router/dist/index.js')).toBe('vendor-router')
    expect(allOptional('/app/node_modules/echarts/core.js')).toBe('vendor-charts')
    expect(allOptional('/app/node_modules/zrender/lib/zrender.js')).toBe('vendor-charts')
    expect(allOptional('/app/node_modules/three/build/three.module.js')).toBe('vendor-three')
    expect(allOptional('/app/node_modules/zustand/esm/index.mjs')).toBe('vendor-state')

    const selective = createWorkbenchManualChunks({ includeOptionalVendors: ['tanstack', 'charts'] })
    expect(selective('/app/node_modules/@tanstack/react-query/index.js')).toBe('vendor-tanstack')
    expect(selective('/app/node_modules/echarts/index.js')).toBe('vendor-charts')
    expect(selective('/app/node_modules/zustand/index.js')).toBeUndefined()
    expect(selective('/app/node_modules/three/index.js')).toBeUndefined()
  })

  it('applies custom extraChunks ahead of built-ins and supports fallbackChunk', () => {
    const withRecord = createWorkbenchManualChunks({
      extraChunks: {
        'vendor-markdown': ['marked', /^shiki/],
        'vendor-icons-override': ['lucide-react'],
      },
      fallbackChunk: 'vendor-misc',
    })

    expect(withRecord('/app/node_modules/marked/lib/marked.esm.js')).toBe('vendor-markdown')
    expect(withRecord('/app/node_modules/shiki/dist/index.mjs')).toBe('vendor-markdown')
    expect(withRecord('/app/node_modules/lucide-react/dist/index.js')).toBe('vendor-icons-override')
    expect(withRecord('/app/node_modules/clsx/dist/clsx.mjs')).toBe('vendor-misc')
    expect(withRecord('/app/src/App.tsx')).toBeUndefined()

    const withArray = createWorkbenchManualChunks({
      extraChunks: [{ name: 'vendor-custom', match: (_id, pkg) => pkg === 'zod' }],
    })
    expect(withArray('/app/node_modules/zod/lib/index.mjs')).toBe('vendor-custom')
  })
})
