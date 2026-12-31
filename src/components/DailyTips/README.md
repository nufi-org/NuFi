# DailyTips Module

## Public Entry
- `@/src/components/DailyTips` (default export `DailyTips`).
- Internal files under this directory are restricted by ESLint/ratchet; import them only from inside the module.

## Structure
- `index.tsx` — thin view facade preserving props and `testID` contracts; scales layout through `useProportionalScale`.
- `tipsStorage.ts` — unified versioned storage adapter (`DAILY_TIPS_DONE`, `DAILY_TIPS_ROTATION`; `schemaVersion: 1`) with v0->v1 migrations, quarantine (`*_QUARANTINE`), quota guards, multi-tab version sync, session anti-repeat cache, and duplicate-action idempotency ledger.
- `useDailyTipsController.ts` — controller hook coordinating done state, rotation resolution, undo snapshot, and nutrition-system context.
- `useDailyTipsSyncLifecycle.ts` — foreground/storage sync lifecycle (`AppState`, web `visibilitychange`).
- `useDailyTipsActions.ts` — action/navigation handlers, retired-tip storage integration, focus nonce routing, and idempotency keys.
- `useDailyTipsPersistence.ts` — tip-target navigation registers a consume-on-use jump intent (`src/utils/navigation/jumpIntent.ts`) so the destination's back button honors `returnTo` only for that visit.
- `tipViewModel.ts` — pure i18n/icon view-model builder (no JSX).
- `DailyTipsStates.tsx` — focused loading, all-done, and action bar components.

## Feature Flag & Race Hazards
- `dailyTipsMigrationsEnabled` (default `true`): controls v0->v1 legacy schema migration on read.
- Foreground advance and multi-tab sync are guarded by monotonic `version` refs and Strict-Mode cold-entry memoization.
- Retired-tip ids are persisted by `src/utils/dailyTips/retiredTipsStorage.ts` (`DAILY_TIPS_RETIRED`) to prevent already-actioned tips from reappearing.

## Tests
- `__tests__/DailyTips.test.tsx`
- `__tests__/DailyTips.stress.test.tsx`
- `__tests__/DailyTips.faults.test.tsx`
