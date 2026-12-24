# Overview Module

## Public Entry
- `@/src/components/Overview` (default export `Overview`, `OverviewProps`).

## Structure
- `index.tsx` — thin memoized card facade preserving `testID` contracts.
- `overviewViewModel.ts` — pure finite-number guarded metric and live-sync badge builders.
- `useOverviewController.ts` — memoized capability evaluation, daily target resolution, and live snapshot derivation using `useAddMealRoutingStore()`.
- `OverviewMetrics.tsx` — quiet summary bar, calorie ring row, macro progress row, and secondary/live-sync status rows.

## Render Budget Note
- Wrapped in `React.memo`; calorie totals, capability evaluations, targets, live snapshots, and formatted metric arrays are memoized via `useMemo`.
