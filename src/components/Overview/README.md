# Overview Module

## Public Entry
- `@/src/components/Overview` (default export `Overview`, `OverviewProps`).
- Internal files under this directory are restricted by ESLint/ratchet.

## Structure
- `index.tsx` — thin memoized card facade preserving `testID` contracts and scaling layout through `useProportionalScale`; reads mode tokens for density/detail, shows the medical disclaimer row when required, and respects macro/secondary visibility tokens.
- `overviewViewModel.ts` — pure finite-number guarded metric and live-sync badge builders.
- `useOverviewController.ts` — memoized capability evaluation, daily target resolution, number-hiding toggle, and live snapshot derivation using `useAddMealRoutingStore()`.
- `OverviewMetrics.tsx` — quiet summary bar, calorie ring row, macro progress row, and secondary/live-sync status rows.
- `types.ts` — currently an empty placeholder file (no exports).

## Render Budget Note
- Wrapped in `React.memo`; calorie totals, capability evaluations, targets, live snapshots, and formatted metric arrays are memoized via `useMemo`.
- This module has no `__tests__` directory.
