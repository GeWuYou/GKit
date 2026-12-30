# Page Patterns & Operational Surface Standards

Product-neutral page contracts for applications built on `@gewuyou/gkit-ui`. Every route view selects one semantic page role and measure via `<AppResponsivePage>` rather than maintaining separate device-specific layouts.

## Page Roles & Semantic Measures

| Role | Recommended Measure | Primary Focus | Narrow-Container Degradation |
| :--- | :--- | :--- | :--- |
| `dashboard` / overview | `wide` | KPI summary cards, health status, recent activity | Sections stack vertically in DOM order; omit empty columns rather than leaving blank gaps |
| `list` / table workbench | `wide` | Header refresh/actions, adaptive filter bar, data table, pagination, batch dock | Filters collapse via `AppAdaptiveFilterToolbar`; table degrades to same-source cards via `AppDataTable` |
| `detail` / form | `content` | Primary entity metadata, clear single primary action, grouped sections | Fields stack cleanly; destructive actions remain separated from primary save controls |
| `readable` / documentation | `readable` (`<= 75ch`) | Focused long-form reading or review text | Single column with comfortable line height (`>= 1.5`) and safe wrapping |
| `canvas` / split studio | `full` (`AppSplitWorkbenchShell`) | Center stage with collapsible left rail and right inspector | Rails collapse to drawers/sheets; center stage retains primary interaction |
| `status` / auth | standalone (`StatusPage`) | Clear failure explanation, copyable diagnostic ID, explicit recovery action | Centered bounded surface without nested workbench chrome |

- Mount `<AppResponsivePage>` **once** at the top-level route view. Child sub-route tabs/panels inside an owning page layout MUST NOT nest a second `<AppResponsivePage>` (enforced by `responsive-nested-page-container`).

## Loading, Empty, Error & Background Refresh Contract

1. **Anti-Flash Skeletons (Two-Layer Guard)**
   - Compute `const showSkeleton = useDeferredPending(isPending)` outside the skeleton component.
   - Keep the loading region occupied while `isPending || showSkeleton` so fast loads never flash empty-state or content branches, and render `<AppSkeletonSection>` shapes only while `showSkeleton` is true.
   - Mark loading regions with `data-loading-region="<id>"` and pair replacement branches with `data-loading-phase="skeleton"` and `data-loading-phase="content"` so both `skeleton` static checks and `skeletonGeometryAudit` can verify mutual exclusion and vertical coverage (`>= 80%`).
2. **Centered List Status Region (`AppListPanel`)**
   - Initial loading, empty results, and first-load errors share a bounded centered region (`min-h-[var(--app-list-status-min-h)]`, 12rem compact / 16rem comfortable) while keeping `<AppAdaptiveFilterToolbar>` outside the status region so users can adjust filters immediately.
   - On empty collections, replace `<AppDataTable>` with `<EmptyState>` — never render orphan table headers, selection checkboxes, or empty pagination bars.
3. **Retained-Content Background Refresh**
   - When cached data already exists and a background refetch runs, keep rows and pagination mounted and apply subtle `--app-content-refresh-opacity` feedback (`AppDataTable` `fetching` prop).
   - If a background refresh fails, retain the last good content and surface inline retry feedback (`AppErrorFeedback` or `AppRefreshActions` degraded status) instead of blanking the page.

## Shell Footer & Viewport Ownership

- **Viewport ownership belongs strictly to the shell** (`AppWorkbenchShell` / `AppSplitWorkbenchShell` locked to `100dvb`), never to individual page components.
- Flow-scrolling pages place any site footer naturally at the end of the scroll flow (`mt-auto`); full-height bounded workbenches reserve a dedicated shell footer row (respecting optional user `showFooter` preferences) without overlapping scroll content or keyboard focus.

## Standard Responsive & Accessibility Acceptance Matrix

| Viewport / Mode | Required Evidence |
| :--- | :--- |
| `360px` mobile | Core user journey complete; interactive touch targets `>= 44×44px`; zero horizontal spill (`expectNoHorizontalSpill`) |
| `768px` tablet | Natural single-column or adaptive grid flow; no cramped premature sidebars |
| `1440px` desktop | Controlled measure centering; bounded search/select widths (`select-layout`); panels do not crowd primary tasks |
| Narrow Drawer / Dialog | Content reflows to container width; tokenized inline inset intact (`overlayInsetAudit`, `overlay-inset-required`) |
| Keyboard & 200% Zoom | Continuous heading hierarchy; visible focus never occluded by sticky headers/docks; full keyboard completion |
| `prefers-reduced-motion` | Animations/transforms degrade cleanly while keeping state changes unambiguous |
