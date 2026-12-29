# GKit Engineering Rules

## Scope & Architecture Boundaries

- `@gewuyou/gkit-ui` is a strictly product-neutral Apache-2.0 React 19 UI library, platform runtime, and governance-check toolkit.
- Never couple `src/` to `zustand`, `react-router-dom`, `@tanstack/react-query`, application stores (`@/stores/`), application locale modules (`@/locales/`), or any private downstream product names or product-specific domain tokens (`--app-chart-merged`, `--app-chart-ejected`, `--app-auth-*`, hardcoded timezones such as `'Asia/Shanghai'`).
- Generic product-neutral subpath tokens (such as `--gkit-media-backdrop-*` in `src/media/styles.css` or consumer-configured CSS token maps in `@gewuyou/gkit-ui/charts`) are permitted inside their dedicated subpath token authority files while keeping core tokens and all components strictly product-neutral.
- Keep all non-generated source files `<= 500` physical lines. Split cohesive modules cleanly.
- Preserve uncompiled Tailwind CSS utility classes in `dist/` ESM output and keep all dependencies and optional peerDependencies (`echarts`, `@playwright/test`, `@axe-core/playwright`, `css-tree`, `typescript`) externalized (never bundle React, Radix UI, Lucide icons, or optional peers).
- Keep `css-tree`, `typescript`, `echarts`, `@playwright/test`, and `@axe-core/playwright` out of runtime `dependencies` (optional `peerDependencies` + `devDependencies` only).

## Styling, Accessibility & Runtime Standards

- Keep `src/styles/styles.css` properly layered with `@layer base` (resets, viewport lock, dark `:autofill`) and `@layer components` (`.app-*` classes) so consumer Tailwind v4 utilities override cleanly.
- Maintain WCAG AA (`>= 4.5:1`) foreground/background contrast across light, dark, and calibrated neutral (`[data-surface='calibrated']`) surfaces.
- Mount a single root `<TooltipProvider>` inside `WorkbenchUiProvider`; never mount per-instance `<TooltipPrimitive.Provider>` in leaf components.
- Use sibling buttons inside tab strips (never nest interactive `<button>` inside `<button>`).
- Use Radix `<Tooltip>` / `<AppActionTooltip>` instead of native `title=` attributes on interactive controls.
- Keep `data-slot="skeleton"` on `<Skeleton />` and ensure `AppDataTable` mounts only one responsive branch (table or cards).
- Keep `<AppSelect>` bounded via explicit `layout: 'compact' | 'field' | 'inline'`.
- Keep all scrolling unified through `<AppScrollArea>` / `<AppHorizontalScroll>` under the root viewport lock (`html, body, #root { block-size: 100%; overflow: hidden; }`).
- Use `[data-app-pressing='true']` via `installPressFeedback` instead of CSS `:active` / Tailwind `active:scale-*` on buttons.
- Wire `useShortcutBoundary` in modal/drawer overlays (`DialogContent`, `AppDrawer`, `ConfirmDialog`).

## Verification

Run before committing or releasing:

```bash
bun run check:all
bun run build-storybook && bun run test:e2e
npm pack --dry-run
```
