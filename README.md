# @gewuyou/gkit-ui

Shared, product-neutral React 19 workbench UI primitives, adaptive filters, split panes, media comparison, ECharts wrapper, timezone-safe formatting, Playwright QA helpers, shell & tabs infrastructure, scoped keyboard shortcuts, realtime SSE & live-refresh runtimes, WCAG AA/1.4.11 theme contrast utilities, design tokens, and unified frontend governance checks.

## Installation

### Primary: GitHub Releases Tarball (Direct URL)

Add `@gewuyou/gkit-ui` directly from the immutable GitHub Release tarball in your `package.json`:

```json
{
  "dependencies": {
    "@gewuyou/gkit-ui": "https://github.com/GeWuYou/GKit/releases/download/v0.13.0/gewuyou-gkit-ui-0.13.0.tgz"
  }
}
```

Or install via Bun / npm:

```bash
bun add https://github.com/GeWuYou/GKit/releases/download/v0.13.0/gewuyou-gkit-ui-0.13.0.tgz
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
- Enable the **calibrated neutral surface contract** (`data-surface="calibrated"` or `<AppearanceScope surface="calibrated">`) for color-critical inspection views: disables `.app-canvas-bg` radial washes and enforces WCAG AA (`>= 4.5:1`) & WCAG 1.4.11 (`>= 3.0:1`) verified D65 neutral grays.
- Prevent theme flash-of-unstyled-content with `viteAppearanceBootstrapPlugin({ storagePrefix: 'app', setHtmlLang: true })` from `@gewuyou/gkit-ui/vite` or `createAppearanceBootstrapScript(...)` from `@gewuyou/gkit-ui/theme`.

## Quick Start

Wrap your application root with `<WorkbenchProviders>` (composes `WorkbenchUiProvider > ShortcutProvider > UnsavedChangesProvider > ToastProvider > ConfirmDialogProvider` with stabilized message memoization):

```tsx
import { WorkbenchProviders } from '@gewuyou/gkit-ui/provider'

export function App() {
  return (
    <WorkbenchProviders locale="en" storagePrefix="my_app">
      {/* Your workbench shell and views */}
    </WorkbenchProviders>
  )
}
```

## Package Exports

| Entrypoint | Description |
| :--- | :--- |
| `@gewuyou/gkit-ui` | Full re-export of providers, UI primitives, data kit, workbench shells, platform runtimes, hooks, theme utilities, and realtime SSE/live-refresh |
| `@gewuyou/gkit-ui/provider` | `<WorkbenchProviders>`, `<WorkbenchUiProvider>`, `useWorkbenchUi`, locale catalog registry & message merging |
| `@gewuyou/gkit-ui/primitives` | UI primitives (`Button`, `Card`, `Dialog`, `AppDrawer`, `AppFormDialog`, `AppPagedDialog`, `ConfirmDialog` with reason/acknowledge/scroll, `ToastProvider` + `createToastChannel` + `useToastActions`, `AppDraftToolbar`, `SkipLink`, `ResizableSplitPane`, `AppAdaptivePageHeader`, `AppReleaseUpdateDialog`, `AppReleaseNotes`, `AppActionMenu`, `AppContextMenu`, `AppCombobox`, `AppDateRangePicker`, `AppTimeInput`, `AppInlineEditInput`, `AppConflictBanner`, `AppOverflowText`, `AppMarqueeText`, `AppCardCornerRibbon`, `AppResizableTextarea`, `AppInfiniteScroll`, `NumberScrubberInput`, `ViewModeToggle`, `ActivityQueueDrawer`, `AppConnectionStatusBadge` + `mapRealtimeStatusToBadge`, ...) |
| `@gewuyou/gkit-ui/data` | `AppAdaptiveFilterToolbar`, `AppFilterOverflowEditor`, `computeAdaptiveFilterLayout`, `useAdaptiveFilterLayout`, `AppAppliedFilters`, `AppDataTable`, `AppTableExpandButton`, `CardGalleryGrid`, `AppHistoryList`, `useDataTableSelection`, `AppFloatingBatchBar`, `AppFloatingBatchDock`, `AppListPanel`, `AppListFilterToolbar`, `AppTableColumnSettings`, ... |
| `@gewuyou/gkit-ui/shell` | `<AppWorkbenchShell>` (with built-in `<SkipLink>`), `<AppSplitWorkbenchShell>` (with `renderHeader`, `mainElement`, unique `<aside>` labels), `createAppearanceController` (cross-tab sync + `validAccents` + `displayTimezone` + `onChange`), `useWorkbenchTabs`, `AppCompactAppearanceControls`, `AppShellSidebar`, `AppShellHeader` |
| `@gewuyou/gkit-ui/platform` | Scoped `ShortcutRuntime`, `ShortcutProvider`, `createShortcutStore`, `useShortcutStore`, `useSubmitShortcut`, `useEscapeCommand`, `isEditableTarget`, `AppShortcutDialog`, `AppShortcutSettings`, `installPressFeedback`, `useRouteScrollCoordinator`, `UnsavedChangesProvider`, `authorizeSessionForOwner`, `createAuthorizedAssetCache`, `useAuthorizedAssetUrl`, `responseValues`, `normalizeLocalFontFamily`, `localFontAvailability`, `readLocalFontFamilies`, browser locks/downloads/fullscreen, privacy-safe diagnostics & UUIDv7 |
| `@gewuyou/gkit-ui/hooks` | `useDraftState` (StrictMode-safe atomic history, `restoreEntry`, `bindShortcuts`), `useReleaseUpdateController`, `useVersionArrivalPoll`, `useDeferredPending`, `usePageBounds`, `useCopyWithFeedback`, `useMediaQuery`, `useContainerDensity`, `useContainerDensityRef`, `useLoadingRows` |
| `@gewuyou/gkit-ui/media` | Optional media inspection & editing subpath: `<MediaViewportCanvas>` (non-passive wheel zoom + keyboard zoom/pan), `<SplitCurtainCompare>`, `<AppCompareLightbox>` (pins with `<4px` drag guard, `sidePanel`, `headerExtra`, `footerExtra`), `<AppBackdropSwitcher>` (`dark`, `mid`, `light`, `white`, `clay`, `checker` + custom presets), `<AppAvatarCropDialog>` (zero-dep React 19 + HTML5 Canvas cropper with `fill-area` clamping, pointer drag, keyboard pan/zoom, Blob export) |
| `@gewuyou/gkit-ui/media/styles.css` | Optional calibrated D65 neutral backdrop & avatar crop stencil CSS tokens (`--gkit-media-backdrop-*`, `.gkit-avatar-crop-stencil`) |
| `@gewuyou/gkit-ui/format` | Timezone-parameterized `formatDateTime`, `formatDateOnly`, `formatTimeOnly`, `formatRelativeTime`, `formatDuration`, `formatElapsedSince`, `formatBytes`, `formatPercent`, `browserTimezone`, `isValidTimezone`, `createDisplayTimezoneController`, `useDisplayTimezone` |
| `@gewuyou/gkit-ui/charts` | Optional ECharts (`>=5.0.0`) subpath: `<AppEChart>` (`SVGRenderer`, `prefers-reduced-motion` auto-disable, interactive `role="region"` landmark, `replaceMerge: ['series']`) and `useChartPalette` |
| `@gewuyou/gkit-ui/testing` | Optional Playwright QA subpath: `expectNoSeriousAxeViolations`, `skeletonGeometryAudit`, `emptyStateGeometryFindings`, `overlayInsetAudit`, `RealApiFaults`, `BrowserEvidenceReporter`, `AcceptanceEvidenceReporter`, `browserSelection`, `selectedBrowserEngines`, `resolveBrowserMatrixTier` |
| `@gewuyou/gkit-ui/realtime` | Zero-dep Fetch SSE (`connectEventStream` / `createEventStream` with `online`/`offline` reconnect), `<LiveRefreshProvider>`, `useScopedLiveRefresh`, `useEventStreamInvalidation`, `useAdaptivePollInterval` |
| `@gewuyou/gkit-ui/theme` | WCAG AA & 1.4.11 contrast utilities (`relativeLuminance`, `contrastRatio`, `readableColor`, `softPrimaryRamp`, `resolveTokenColor`, `auditThemeContrast`), `deriveThemePalette`, `paletteToCssVars`, `createPersonalizationController`, `usePersonalizationController`, and `createAppearanceBootstrapScript` |
| `@gewuyou/gkit-ui/vite` | `createWorkbenchManualChunks` (optional `splitGKitSubpaths`, `splitRadixByTier`) and `viteAppearanceBootstrapPlugin` |
| `@gewuyou/gkit-ui/checks` | Programmatic governance checks (default + calibrated contrast audits, glob exemptions, `{param}` placeholder parity, 1-hop cross-file JSX `i18nUnused`, `datetime`, `i18n.compactBudgets`, `responsive`, `form-validation`, opt-in `auto-load`, `--preset pre-build\|post-build\|all`) |
| `@gewuyou/gkit-ui/tokens.css` | Three-layer tokens, Z-index ladder, density/touch-target/page-pad tokens, light/dark modes, 4 accents, calibrated neutral surfaces, and `[data-appearance-scope]` |
| `@gewuyou/gkit-ui/styles.css` | `@layer base` / `@layer components` resets & surfaces, dark `:autofill` masking, `prefers-reduced-transparency`, `prefers-contrast: more`, expanded `forced-colors: active`, `prefers-reduced-motion`, and horizontal scroll masks |
| `gkit` / `gkit-check` (CLI bin) | Offline AI discovery (`gkit api search/show/list/recipe/tokens`), bounded `AGENTS.md` + skill sync (`gkit ai sync [--check]`), 5-tool stdio MCP (`gkit mcp`), and governance checks (`gkit check` / `gkit-check`) |

## AI-First Discovery, Context Sync & MCP (`gkit`)

`@gewuyou/gkit-ui` ships pre-compiled offline AI metadata (`dist/ai/capability-map.json`, `dist/ai/api-index.json`, `dist/ai/tokens-index.json`, verified `dist/ai/recipes/*`, and `dist/skills/gkit-*`) directly inside the package tarball so coding agents inspect your exact installed version offline:

```bash
# Search components, hooks, capabilities, recipes, and design tokens offline
bunx gkit api search "date range"
bunx gkit api show AppDataTable
bunx gkit api recipe workbench-table-page
bunx gkit api tokens "surface|border"

# Sync a bounded <= 4 KB index into AGENTS.md and mirror skills into .agents/skills/gkit-*
bunx gkit ai sync
bunx gkit ai sync --check --offline

# Start zero-dependency 5-tool stdio MCP server (< 2.5 KB schema budget)
bunx gkit mcp
```

## Standards

See [Frontend Engineering Standards](./docs/standards/README.md) for product-neutral visual, interaction, responsive, i18n, and date/time guidelines anchored to `gkit-check` rule IDs.

## Governance Checks CLI (`gkit check` / `gkit-check`)

```bash
bunx gkit check
bunx gkit check --preset pre-build --root ./frontend
bunx gkit-check --preset post-build --root ./frontend
bunx gkit-check --config ./gkit.checks.json --files-json ./changed-files.json --json
```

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
