# DailyTips Module

## Public Entry
- `@/src/components/DailyTips` (default export `DailyTips`).

## Structure
- `index.tsx` — thin view facade preserving props and `testID` contracts.
- `tipsStorage.ts` — unified versioned storage adapter (`DAILY_TIPS_DONE`, `DAILY_TIPS_ROTATION`) with v0->v1 migrations, quarantine (`*_QUARANTINE`), quota guards, multi-tab sync, session anti-repeat cache, and duplicate-action idempotency ledger.
- `tipViewModel.ts` — pure i18n/icon view-model builder (no JSX).
- `useDailyTipsController.ts` — lifecycle hook (`AppState`, web `visibilitychange`, storage sync, undo-done snapshot, navigation).
- `DailyTipsStates.tsx` — focused loading, all-done, and action bar components.

## Feature Flag & Race Hazards
- `dailyTipsMigrationsEnabled`: controls v0->v1 legacy schema migration on read.
- Foreground advance and multi-tab sync are guarded by monotonic `version` refs and Strict-Mode cold-entry memoization.
