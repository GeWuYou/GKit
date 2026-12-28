# GKit Engineering Rules

## Scope & Architecture Boundaries

- `@gewuyou/gkit-ui` is a strictly product-neutral React 19 UI library and governance-check toolkit.
- Never couple `src/` to `zustand`, `react-router-dom`, application stores (`@/stores/`), application locale modules (`@/locales/`), or any private downstream product names or domain tokens (`--app-chart-*`, `--app-auth-*`, `--app-backdrop-*`).
- Keep all non-generated source files `<= 500` physical lines.
- Preserve uncompiled Tailwind CSS utility classes in `dist/` ESM output and keep all dependencies and peerDependencies externalized (never bundle React, Radix UI, or Lucide icons).

## Accessibility & UI Standards

- Use sibling buttons inside tab strips (never nest interactive `<button>` inside `<button>`).
- Use Radix `<Tooltip>` instead of native `title=` attributes on interactive controls.
- Keep `data-slot="skeleton"` on `<Skeleton />`.
- Keep `<AppSelect>` bounded via explicit `layout: 'compact' | 'field' | 'inline'`.
- Keep all scrolling unified through `<AppScrollArea>` / `<AppHorizontalScroll>` under the root viewport lock (`html, body, #root { block-size: 100%; overflow: hidden; }`).

## Verification

Run before committing or releasing:

```bash
bun run check:all
npm pack --dry-run
```
