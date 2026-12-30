# Frontend Engineering Standards

Product-neutral engineering standards for applications built on `@gewuyou/gkit-ui`. Every standard in this directory is backed by concrete `@gewuyou/gkit-ui/checks` (`gkit-check`) rules and reusable runtime primitives so constraints are enforced automatically in CI rather than relying on manual review alone.

## Documents

| Document | Scope | Primary `gkit-check` Checks |
| :--- | :--- | :--- |
| [Visual & Interaction Standards](./visual-and-interaction.md) | Three-layer tokens, WCAG contrast, overlays, button sizing, form validation feedback, incremental loading, browser capability adapters | `design-tokens`, `theme-tokens`, `a11y`, `interaction`, `button-layout`, `dialog-feedback`, `form-validation`, `native-overlay`, `scrollbar`, `auto-load`, `browser-capability`, `component-adoption` |
| [Page Patterns & Operational Surfaces](./page-patterns.md) | Route page roles & measures, anti-flash two-layer skeletons, centered list status mode, retained-content refresh, shell footer ownership, 360/768/1440px acceptance matrix | `responsive`, `skeleton`, `button-layout`, `component-adoption` |
| [Responsive Design Standards](./responsive-design.md) | Container-first layouts, responsive manifest hygiene, touch targets, viewport lock, adaptive filter/table degradation | `responsive`, `scrollbar`, `select-layout`, `skeleton` |
| [i18n & Date/Time Standards](./i18n-and-datetime.md) | Locale catalog parity, placeholder & compact-surface budgets, unused-key + cross-file JSX prop tracking, timezone-safe formatting | `i18n`, `datetime`, `ui`, `ai-sync` |

## Running Automated Enforcement

```bash
# Pre-build static governance suite (fast, runs before Vite/bundler build)
bunx gkit-check --preset pre-build --config ./gkit.checks.json

# Post-build bundle and mock-exclusion checks
bunx gkit-check --preset post-build --config ./gkit.checks.json

# Incremental diff check in CI or pre-commit hooks
bunx gkit-check --preset pre-build --config ./gkit.checks.json --files-json ./changed-files.json --json
```
