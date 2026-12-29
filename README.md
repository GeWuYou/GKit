# @gewuyou/gkit-ui

Shared, product-neutral React 19 workbench UI primitives, adaptive filters, split panes, media comparison, ECharts wrapper, timezone-safe formatting, Playwright QA helpers, shell & tabs infrastructure, scoped keyboard shortcuts, realtime SSE & live-refresh runtimes, WCAG AA theme contrast utilities, design tokens, and unified frontend governance checks.

## Installation

### Primary: GitHub Releases Tarball (Direct URL)

Add `@gewuyou/gkit-ui` directly from the immutable GitHub Release tarball in your `package.json`:

```json
{
  "dependencies": {
    "@gewuyou/gkit-ui": "https://github.com/GeWuYou/GKit/releases/download/v0.7.0/gewuyou-gkit-ui-0.7.0.tgz"
  }
}
```

Or install via Bun / npm:

```bash
bun add https://github.com/GeWuYou/GKit/releases/download/v0.7.0/gewuyou-gkit-ui-0.7.0.tgz
```

Every GitHub Release includes `gewuyou-gkit-ui-<version>.tgz`, `SHA256SUMS.txt`, and `release-manifest.json`.

### Peer Dependencies

Install React 19 and `lucide-react` in your application:

```bash
bun add react react-dom lucide-react
```

Optional peer dependencies (only needed when importing their corresponding subpath):

- `@gewuyou/gkit-ui/checks` / `gkit-check`: `typescript >= 5.5.0`, `css-tree >= 2.0.0`
- `@gewuyou/gkit-ui/charts`: `echarts >= 5.0.0`
- `@gewuyou/gkit-ui/testing`: `@playwright/test >= 1.40.0`, `@axe-core/playwright >= 4.8.0`

## Tailwind CSS v4 Setup

`@gewuyou/gkit-ui` ships uncompiled Tailwind utility classes in ESM `dist/` files alongside `@layer base` / `@layer components` CSS stylesheets and three-layer design tokens (`Primitive -> Semantic -> Component`).

In your application's `src/index.css`:

```css
@import 'tailwindcss';
@custom-variant dark (&:where([data-theme='dark'], [data-theme='dark'] *, .dark, .dark *));
@import '@gewuyou/gkit-ui/tokens.css';
@import '@gewuyou/gkit-ui/styles.css';
/* Optional: D65 calibrated media backdrop tokens for @gewuyou/gkit-ui/media */
@import '@gewuyou/gkit-ui/media/styles.css';
@source '../node_modules/@gewuyou/gkit-ui/dist';
```

### Theme, Accent, Scoped Appearance & Calibrated Neutral Surfaces

- Toggle dark mode via `:root[data-theme='dark']` (or `:root.dark`), or isolate subtrees with `<AppearanceScope theme="dark" accent="emerald" surface="calibrated" density="compact">`.
- Switch accent presets via `data-accent="cobalt" | "sakura" | "astral" | "emerald"`.
- Enable the **calibrated neutral surface contract** (`data-surface="calibrated"` or `<AppearanceScope surface="calibrated">`) for color-critical inspection views: disables `.app-canvas-bg` radial washes and enforces D65 achromatic neutral grays (`#181818`/`#212121`/`#2b2b2b`/`#383838` dark; `#ececec`/`#f7f7f7` light).
- Prevent theme flash-of-unstyled-content by injecting `createAppearanceBootstrapScript({ storagePrefix: 'app' })` from `@gewuyou/gkit-ui/theme` into `<head>`.

## Quick Start

Wrap your application root with `WorkbenchUiProvider` (mounts a single shared Radix `<TooltipProvider>`, auto-installs multi-pointer press feedback `[data-app-pressing]`, and supports open BCP-47 locale catalogs):

```tsx
import {
  AppAdaptiveFilterToolbar,
  AppDataTable,
  AppSplitWorkbenchShell,
  AppToaster,
  ConfirmDialogProvider,
  ShortcutProvider,
  ToastProvider,
  WorkbenchUiProvider,
} from '@gewuyou/gkit-ui'

export function App() {
  return (
    <WorkbenchUiProvider locale="en" storagePrefix="my_app">
      <ShortcutProvider>
        <ConfirmDialogProvider>
          <ToastProvider renderToaster>
            {/* Your workbench shell and views */}
          </ToastProvider>
        </ConfirmDialogProvider>
      </ShortcutProvider>
    </WorkbenchUiProvider>
  )
}
```

## Package Exports

| Entrypoint | Description |
| :--- | :--- |
| `@gewuyou/gkit-ui` | Full re-export of providers, UI primitives, data kit (adaptive filter v2, data table, gallery grid, history list), workbench shells (standard + resizable split/zen shell), platform utilities (press feedback, shortcuts + shortcut settings, route scroll, unsaved changes, browser locks/downloads, privacy-safe diagnostics & UUIDv7), hooks (`useDraftState`, `useVersionArrivalPoll`, ...), theme utilities, and realtime SSE/live-refresh |
| `@gewuyou/gkit-ui/primitives` | UI primitives (`Button`, `Card`, `Dialog`, `AppDrawer`, `ConfirmDialog`, `ToastProvider`, `ResizableSplitPane`, `AppAdaptivePageHeader`, `AppReleaseUpdateDialog`, `AppReleaseNotes`, `AppActionMenu`, `AppContextMenu`, `useTouchLongPressContextMenu`, `AppCombobox`, `AppDateRangePicker`, `AppTimeInput`, `AppInlineEditInput`, `AppConflictBanner`, `AppOverflowText`, `AppResizableTextarea`, `AppInfiniteScroll`, `NumberScrubberInput`, `ViewModeToggle`, `ActivityQueueDrawer`, ...) |
| `@gewuyou/gkit-ui/data` | `AppAdaptiveFilterToolbar`, `AppFilterOverflowEditor`, `computeAdaptiveFilterLayout`, `useAdaptiveFilterLayout`, `AppAppliedFilters` (editable chips), `AppDataTable`, `CardGalleryGrid`, `AppHistoryList`, `useDataTableSelection`, `AppFloatingBatchBar`, `AppFloatingBatchDock`, `AppListPanel`, `AppListFilterToolbar`, `AppTableColumnSettings`, ... |
| `@gewuyou/gkit-ui/hooks` | `useDraftState`, `useVersionArrivalPoll`, `useDeferredPending`, `usePageBounds`, `useCopyWithFeedback`, `useMediaQuery`, `useContainerDensity`, `useContainerDensityRef`, `useLoadingRows` |
| `@gewuyou/gkit-ui/media` | Optional media inspection subpath: `<MediaViewportCanvas>`, `<SplitCurtainCompare>`, `<AppCompareLightbox>`, `<AppBackdropSwitcher>` (D65 neutral presets + consumer presets) |
| `@gewuyou/gkit-ui/media/styles.css` | Optional calibrated D65 neutral backdrop CSS tokens (`--gkit-media-backdrop-*`) and `.gkit-media-backdrop-*` utilities |
| `@gewuyou/gkit-ui/format` | Timezone-parameterized `formatDateTime`, `formatDateOnly`, `formatTimeOnly`, `formatRelativeTime`, `formatDuration`, `formatElapsedSince`, `formatBytes`, `formatPercent`, `browserTimezone`, `isValidTimezone` |
| `@gewuyou/gkit-ui/charts` | Optional ECharts (`>=5.0.0`) subpath: `<AppEChart>` (`echarts/core` + `SVGRenderer`, `replaceMerge: ['series']`, `aria: { enabled: true }`) and `useChartPalette` (generic semantic tokens + configurable custom token names) |
| `@gewuyou/gkit-ui/testing` | Optional Playwright QA subpath: `expectNoSeriousAxeViolations`, `skeletonGeometryAudit`, `emptyStateGeometryFindings`, `overlayInsetAudit`, `RealApiFaults`, `BrowserEvidenceReporter` |
| `@gewuyou/gkit-ui/realtime` | Zero-dep Fetch SSE (`connectEventStream` / `createEventStream`) and edit-protected `<LiveRefreshProvider>` |
| `@gewuyou/gkit-ui/theme` | WCAG AA contrast utilities (`relativeLuminance`, `contrastRatio`, `readableColor`, `softPrimaryRamp`, `auditThemeContrast`) and `createAppearanceBootstrapScript` |
| `@gewuyou/gkit-ui/vite` | `createWorkbenchManualChunks` vendor chunking preset for Vite/Rollup |
| `@gewuyou/gkit-ui/checks` | Programmatic governance checks (6 upgraded core checks + 9 unified config-driven checks + parallel runner) |
| `@gewuyou/gkit-ui/tokens.css` | Three-layer tokens, Z-index ladder, density/touch-target/page-pad tokens, light/dark modes, 4 accents, calibrated neutral surfaces, and `[data-appearance-scope]` |
| `@gewuyou/gkit-ui/styles.css` | `@layer base` / `@layer components` resets & surfaces, dark `:autofill` masking, `prefers-reduced-transparency`, `forced-colors`, `prefers-reduced-motion`, horizontal scroll masks, and Radix motion keyframes |
| `gkit-check` (CLI bin) | Run all or selected governance checks (`gkit-check --help`, `--config`, `--files-json`, `--json`) |

## Governance Checks CLI (`gkit-check` v2)

```bash
bunx gkit-check
bunx gkit-check scrollbar select-layout skeleton theme-tokens a11y design-tokens boundaries file-size --root ./frontend
bunx gkit-check --config ./gkit.checks.json --files-json ./changed-files.json --json
```

Includes the 6 upgraded core checks (`scrollbar`, `select-layout`, `skeleton`, `ui`, `theme-tokens`, `a11y`) plus 9 unified config-driven checks (`design-tokens`, `boundaries`, `file-size`, `i18n`, `performance-budget`, `mock-exclusion`, `interaction`, `button-layout`, `dialog-feedback`).

## Development & QA

```bash
bun install
bun run check:all
bun run storybook
bun run build-storybook && bun run test:e2e
npm pack --dry-run
```

## License

Apache-2.0 © 2026 GeWuYou. See [LICENSE](./LICENSE).
