# AIRecommendation Module

## Public Entry
- `@/src/components/AIRecommendation` (default export `AiRecommendationView`).

## Structure
- `index.tsx` — thin view facade rendering all 7 degradation states (`loading`, `ready`, `partial`, `empty`, `timeout`, `network-error`, `disabled`).
- `useAiRecommendationState.ts` — slim controller hook with kill-switch check, `RequestLifecycleGuard`, and degradation telemetry.
- `recommendationAdapter.ts` — boundary schema adapter for legacy/partial payloads and degradation classifier.
- `aiRecommendationModels.ts` & `aiRecommendationTone.ts` — pure view-model, badge style, and copy builders.
- `aiRecommendationTypes.ts` — shared view-model contracts.
- `AiRecommendationSections.tsx` & `RecommendationCards.tsx` — presentational sections.

## Feature Flag & Race Hazards
- `aiRecommendationsEnabled`: kill-switch displaying the `disabled` state when `false`.
- Rapid refetch triggers abort previous lifecycle tokens via `RequestLifecycleGuard`.
