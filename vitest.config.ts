import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      { find: '@gewuyou/gkit-ui/provider', replacement: path.join(root, 'src/provider/index.ts') },
      { find: '@gewuyou/gkit-ui/primitives', replacement: path.join(root, 'src/components/ui/index.ts') },
      { find: '@gewuyou/gkit-ui/forms', replacement: path.join(root, 'src/forms/index.ts') },
      { find: '@gewuyou/gkit-ui/overlays', replacement: path.join(root, 'src/overlays/index.ts') },
      { find: '@gewuyou/gkit-ui/release', replacement: path.join(root, 'src/release/index.ts') },
      { find: '@gewuyou/gkit-ui/data', replacement: path.join(root, 'src/components/data/index.ts') },
      { find: '@gewuyou/gkit-ui/shell', replacement: path.join(root, 'src/components/shell/index.ts') },
      { find: '@gewuyou/gkit-ui/platform', replacement: path.join(root, 'src/platform/index.ts') },
      { find: '@gewuyou/gkit-ui/hooks', replacement: path.join(root, 'src/hooks/index.ts') },
      { find: '@gewuyou/gkit-ui/realtime', replacement: path.join(root, 'src/realtime/index.ts') },
      { find: '@gewuyou/gkit-ui/theme', replacement: path.join(root, 'src/theme/index.ts') },
      { find: '@gewuyou/gkit-ui/vite', replacement: path.join(root, 'src/vite/index.ts') },
      { find: '@gewuyou/gkit-ui/checks', replacement: path.join(root, 'src/checks/index.ts') },
      { find: '@gewuyou/gkit-ui/media', replacement: path.join(root, 'src/media/index.ts') },
      { find: '@gewuyou/gkit-ui/format', replacement: path.join(root, 'src/format/index.ts') },
      { find: '@gewuyou/gkit-ui/charts', replacement: path.join(root, 'src/charts/index.ts') },
      { find: '@gewuyou/gkit-ui/editor', replacement: path.join(root, 'src/editor/index.ts') },
      { find: '@gewuyou/gkit-ui/testing', replacement: path.join(root, 'src/testing/index.ts') },
      { find: '@gewuyou/gkit-ui', replacement: path.join(root, 'src/index.ts') },
    ],
  },
  test: {
    environment: 'happy-dom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    globals: false,
  },
})
