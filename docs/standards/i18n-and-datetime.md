# i18n & Date/Time Standards

## 1. Locale Catalog Parity & Static Completeness

- Keep every supported locale catalog structurally aligned: identical key sets, matching `{param}` placeholder names, and zero orphaned keys.
- Use `i18nUnused` static analysis (including intra-file aliases, object destructuring, and bounded 1-hop cross-file JSX prop sub-object tracking such as `<Child section={t.settings.updates} />`) so unused keys are caught without forcing flat key strings everywhere.
- Use `i18n.presentationParity` when backend error/status codes must map 1:1 to frontend localized messages.
- **Enforcement**: `i18n` (`i18n-missing-key`, `i18n-placeholder-mismatch`, `i18n-unused-key`, `i18n-snapshot-parity`, `i18n-presentation-parity`).

## 2. Compact Surface Copy Budgets

- Navigation items, badges, tabs, and compact toolbar controls break layouts when translations expand unchecked.
- Configure `i18n.compactBudgets` (`maxLength`, `cjkWeight`, `keyPatterns`) to cap weighted display length for compact UI copy across both Latin and CJK locales.
- **Enforcement**: `i18n` (`i18n-compact-budget`).

## 3. Timezone-Parameterized Date & Time Formatting

- **Never hardcode regional IANA timezone literals** (e.g., `'Asia/Shanghai'`, `'America/New_York'`) or call raw `toLocaleString()` / `toLocaleDateString()` / `toLocaleTimeString()` / `new Intl.DateTimeFormat(...)` directly in feature code.
- **Centralize all formatting** through `@gewuyou/gkit-ui/format` (`formatDateTime`, `formatDateOnly`, `formatTimeOnly`, `formatRelativeTime`) parameterized by the user's selected display timezone via `createDisplayTimezoneController` / `useDisplayTimezone` (or `AppearanceController.displayTimezone`).
- Canonical `'UTC'` remains permitted where backend or protocol-level UTC formatting is explicitly required (`datetime.allowedTimezoneLiterals`, defaulting to `['UTC']`).
- **Enforcement**: `datetime` (`datetime-raw-locale-format`, `datetime-raw-intl-formatter`, `datetime-hardcoded-timezone`) and `ui` (`allowedDateTimeFiles`).
