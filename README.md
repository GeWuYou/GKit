# @gewuyou/gkit-ui

Shared React 19 workbench UI primitives, responsive data table kit, overflow-aware horizontal scroll & tab strips, semantic design tokens, and frontend governance checks.

## Installation

### Primary: GitHub Releases Tarball (Direct URL)

Add `@gewuyou/gkit-ui` directly from the immutable GitHub Release tarball in your `package.json`:

```json
{
  "dependencies": {
    "@gewuyou/gkit-ui": "https://github.com/GeWuYou/GKit/releases/download/v0.2.0/gewuyou-gkit-ui-0.2.0.tgz"
  }
}
```

Or install via Bun / npm:

```bash
bun add https://github.com/GeWuYou/GKit/releases/download/v0.2.0/gewuyou-gkit-ui-0.2.0.tgz
```

Every GitHub Release includes `gewuyou-gkit-ui-<version>.tgz`, `SHA256SUMS.txt`, and `release-manifest.json`.

> **Optional npm Registry:** When npm publishing is enabled for a release, the same package version is published as `@gewuyou/gkit-ui` on npmjs.org.

### Peer Dependencies

Install React 19 and `lucide-react` in your application:

```bash
bun add react react-dom lucide-react
```

If you run AST-based governance checks (`select-layout`, `skeleton`, `a11y`), ensure `typescript >= 5.5.0` is installed in your workspace.

## Tailwind CSS v4 Setup

`@gewuyou/gkit-ui` ships uncompiled Tailwind utility classes in ESM `dist/` files alongside CSS design tokens and base workbench styles.

In your application's `src/index.css`:

```css
@import 'tailwindcss';
@import '@gewuyou/gkit-ui/tokens.css';
@import '@gewuyou/gkit-ui/styles.css';
@source '../node_modules/@gewuyou/gkit-ui/dist';
```

### Theme & Accent Presets

Toggle dark mode via `:root[data-theme='dark']` (or `:root.dark`) and switch accent presets via `:root[data-accent='cobalt' | 'sakura' | 'astral' | 'emerald']`.

## Quick Start

Wrap your application with `WorkbenchUiProvider` (optional — components gracefully fall back to English defaults without a provider):

```tsx
import {
  AppDataTable,
  AppListFilterToolbar,
  AppListPanel,
  AppSelect,
  WorkbenchTabStrip,
  WorkbenchUiProvider,
} from '@gewuyou/gkit-ui'

export function App() {
  return (
    <WorkbenchUiProvider locale="en">
      {/* Your workbench shell and views */}
    </WorkbenchUiProvider>
  )
}
```

## Package Exports

| Entrypoint | Description |
| :--- | :--- |
| `@gewuyou/gkit-ui` | `WorkbenchUiProvider`, `cn`, `formatNumber`, hooks (`useDeferredPending`, `usePageBounds`, `useCopyWithFeedback`), UI primitives (`AppActionTooltip`, `AppIdentifier`, `AppErrorFeedback`, `StatusPage`, `AppSkeletonSection`, `AppDataLoading`, ...), and Data Table Kit (`AppDataTable`, `AppFloatingBatchBar`, `AppRowActions`, `AppItemActionsMenu`, `AppRefreshActions`, ...) |
| `@gewuyou/gkit-ui/tokens.css` | Light/dark semantic tokens, 4 accent presets, shadows, motion, and control geometry |
| `@gewuyou/gkit-ui/styles.css` | Root viewport lock, horizontal scroll edge fades, surfaces, and Radix motion keyframes |
| `@gewuyou/gkit-ui/checks` | Programmatic governance checks (`runScrollbarGovernance`, `runSelectLayoutGovernance`, `checkSkeletonGovernance`, `runUiGovernance`, `checkThemeTokenGovernance`, `checkA11yGovernance`, `runAllGovernanceChecks`) |
| `gkit-check` (CLI bin) | Run all or selected governance checks from the command line (`gkit-check --help`) |

## Governance Checks CLI

```bash
bunx gkit-check
bunx gkit-check scrollbar select-layout skeleton theme-tokens a11y --root ./frontend
bunx gkit-check --config ./gkit.checks.json --json
```

Configurable via `gkit.checks.json`:

```json
{
  "exemptFiles": [],
  "allowInputTypes": [],
  "exemptColorDirs": [],
  "includeGKitBaseTokens": true,
  "requireLocalSkeletonFile": false
}
```

## Development

```bash
bun install
bun run typecheck
bun run lint
bun run format:check
bun run test
bun run build
```

## License

Apache-2.0 © 2026 GeWuYou. See [LICENSE](./LICENSE).
