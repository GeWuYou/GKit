# Responsive Design Standards

## 1. Container-First Adaptation

- Prefer CSS container queries (`@container`) and container-width hooks (`useContainerDensity`, `useContainerDensityRef`, `AppAdaptiveFilterToolbar`, `AppAdaptivePageHeader`) over brittle viewport-only media queries so components adapt equally well inside split panes, drawers, and sidebars.
- Never allow horizontal document overflow on desktop or mobile viewports; wrap wide data grids in horizontal scroll containers (`AppDataTable`, `AppScrollArea`) and truncate/wrap dense labels with `AppOverflowText` or `AppMarqueeText`.

## 2. Responsive Manifest & Page Hygiene

- For applications maintaining a responsive acceptance manifest (`responsive.manifestPath`), declare each route's verified viewport tiers (`desktop`, `tablet`, `mobile`) and keep page files free of unguarded fixed-pixel overflow widths.
- Pair E2E responsive checks with `@gewuyou/gkit-ui/testing` helpers:
  - `browserSelection(tier, engine)` / `selectedBrowserEngines(tier)` for deterministic `ci` vs `full` cross-browser Playwright matrices.
  - `skeletonGeometryAudit`, `emptyStateGeometryFindings`, and `overlayInsetAudit` for layout-shift and safe-area regression gates.
- **Enforcement**: `responsive`, `select-layout`, `skeleton`, `scrollbar`.

## 3. Touch Targets & Density Modes

- Interactive controls must respect GKit's density and minimum touch-target tokens (`--app-control-height`, `--app-touch-min`) across compact and default density modes.
- Keep dialogs and media editors (`AppFormDialog`, `AppPagedDialog`, `AppAvatarCropDialog`, `AppCompareLightbox`) usable on narrow screens without clipping sticky footers or trapping keyboard focus.
