# Modes Module

## Public Entries
- `@/src/modes` re-exports the schema, presets, validation, resolution, persistence, store, provider, and hooks.
- `@/src/modes/useModeTokens` provides the low-level `useModeTokens`/`useModesState` context hooks used by UI surfaces.
- `@/src/modes/hooks` provides `useModeActions` for mode switching, customization, and resets.

## Modes and Precedence
- Exactly five selectable modes: `fast`, `balanced`, `precision`, `medical`, and `custom`.
- Base presets: `fast`, `balanced`, `precision`, and `medical`.
- Token pipeline: `base preset -> per-mode/custom overrides -> RTL line-height and theme tokens -> medical safety floors`.
- `medical` (Medical & Accessibility) enforces locked floors: minimum 44px touch targets, minimum 1.5 line-height, reduced motion, non-drag alternatives, visible focus, zero redundant entry, and the non-diagnostic medical disclaimer. It never auto-confirms nutrient fields.
- `custom` can start from any base preset (`overrides.customBase`), stores its authored profile in `overrides.customProfile`, and applies overrides per mode without mutating presets.

## Persistence Schema
Top-level persisted fields are exactly `schemaVersion`, `modeId`, `basePreset`, `overrides`, and `updatedAt`.
- Storage keys: `MODES_STATE` and `MODES_STATE_QUARANTINE` (shared in `src/storage/storageShared.ts`).
- Legacy states without `schemaVersion` migrate to v1; malformed data is quarantined and reset to the safe default (`balanced`).
- Background resume and storage events sync only when the stored `updatedAt` is newer than local state; storage events consume the fresh `StorageEvent.newValue` payload and bypass the web memory cache.

## Integration
- `ModesProvider` wraps the app in `src/app/_layout.tsx`, resolves tokens for language/direction and dark mode, and syncs document CSS variables on web.
- `/modes` route (`src/screens/modes/ModeScreen.tsx`) exposes mode cards, progressive-disclosure customizer, diff preview, reset controls, and the medical disclaimer.
- `useModeTokens` is consumed across navigation, search/filter modal, food list rows and item cards, home widgets, overview, add-meal/summary/edit-meal modals, and customization controls.
- `useModalFocusContainment` adds focus containment, escape handling, and focus restoration for modal sheets on web/native.

## Tests
- `src/modes/__tests__/modesCore.test.ts` — schema, precedence, RTL parity, clamping, transitions, stress, resume race, stale storage-event payload, persistence/migration.
- `src/modes/__tests__/ModeProvider.test.tsx` — runtime storage load/migration and resume sync.
- `src/screens/modes/__tests__/ModeScreen.test.tsx` — switching, badges, customizer, diff preview, medical floors, custom base, RTL/LTR parity, rapid switches.
- `src/screens/foods/__tests__/foodsModeSwitch.test.tsx` — active search/pagination state across mode switches.
