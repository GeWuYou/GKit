# Visual & Interaction Standards

## 1. Design Tokens & Theme Contrast

- **Never hardcode raw colors (`#hex`, `rgb()`, `hsl()`) or magic z-index numbers in feature code.** Consume semantic tokens from `@gewuyou/gkit-ui/tokens.css` (`--app-bg`, `--app-surface`, `--app-fg`, `--app-primary`, `--app-border`, `--app-z-*`).
- **Dynamic user accents must stay WCAG AA compliant.** Derive interactive ramps with `deriveThemePalette(accentHex, mode)` and manage preview/undo/reset via `createPersonalizationController` from `@gewuyou/gkit-ui/theme`.
- **Enforcement**: `design-tokens` (raw color/spacing/z-index detection outside declared `tokenAuthorityFiles`) and `theme-tokens` (light/dark/calibrated WCAG AA `>= 4.5:1` text and WCAG 1.4.11 `>= 3.0:1` UI contrast audits).

## 2. Overlays, Dialogs & Focus Hygiene

- **No native browser dialogs or native tooltips.** Never call `window.alert`, `window.confirm`, `window.prompt`, or attach native `title="..."` attributes; use `ConfirmDialog`, `AppFormDialog`, `AppPagedDialog`, `AppDrawer`, and `AppActionTooltip`.
- **Dialog feedback and busy dismissal safety.** Form dialogs must preserve sticky header/footer layouts, surface inline validation feedback via `AppFormValidationFeedback`, prevent accidental outside/Escape dismissal while submitting (`busy`), and support `Mod+Enter` via `AppFormDialog`.
- **Enforcement**: `native-overlay`, `dialog-feedback`, `a11y` (`forbidNativeTitle`, `forbidNestedTooltipProvider`).

## 3. Form Validation & Action Affordance

- **Never silently disable a primary submit button without an accessible explanation.** Keep submit actions clickable so validation feedback can guide the user, or wire `aria-describedby` / `validationError` to visible guidance.
- **Keep primary/secondary button layouts consistent.** Use `Button` variants and explicit `block` props rather than ad-hoc full-width utility overrides.
- **Enforcement**: `form-validation` (`form-silent-disabled-submit`), `button-layout`, `interaction`.

## 4. Scrollbar & Incremental Loading

- **Single root viewport lock.** Lock overflow at the application shell root and delegate interior scrolling to `AppScrollArea` or explicit scroll regions (`scrollbar`).
- **Prefer automatic incremental loading over manual "Load more" buttons** on feed/timeline lists by using `AppInfiniteScroll`.
- **Enforcement**: `scrollbar`, opt-in `auto-load` (`auto-load-manual-trigger` when configured with `patterns` in `gkit.checks.json`).

## 5. Browser Capability Adapters

- **Never call privileged or native browser UI APIs directly from feature modules** (`window.open`, `window.print`, `showOpenFilePicker`, `showPicker`, `navigator.share`, `requestFullscreen`, `queryLocalFonts`, `Notification`).
- **Route through reviewed adapters** in `@gewuyou/gkit-ui/platform` (`enterFullscreen`, `exitFullscreen`, `readLocalFontFamilies`, `copyText`, `downloadBlob`, `withBrowserSessionLock`) or register application-specific adapters in `browserCapability.approvedAdapters`.
- **Enforcement**: `browser-capability`.
