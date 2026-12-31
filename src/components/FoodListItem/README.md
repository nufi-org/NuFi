# FoodListItem Module

## Public Entries
- `@/src/components/FoodListItem` (default export `FoodListItem`, `FoodListItemProps`).
- `@/src/components/FoodListItem/macroVisuals` (public subpath consumed by `SelectedFoodsList`).
- Other internal files under this directory are restricted by ESLint/ratchet.

## Structure
- `index.tsx` — thin `React.memo` row facade preserving `displayName`, props, and `testID`s; integrates favorite toggle, quantity stepper, and optional `secondaryAction` (non-long-press alternative such as measure-food) driven by mode tokens.
- `foodItemViewModel.ts` — pure display formatting and metadata builder.
- `FoodItemParts.tsx` — `FoodThumbnail`, `MacroProportionBar`, and `QuantityStepper`.
- `macroVisuals.ts` — shared macro calorie share calculation and number formatting.
- `styles.ts`, `types.ts` — currently empty placeholder files (no runtime exports); do not rely on them.

## Render Budget Note
- Wrapped in `React.memo`; handlers and view-model computations are memoized per item props so toggling one sibling row does not recompute unaffected rows.

## Tests
- `__tests__/FoodListItem.render.test.tsx`
- `macroVisuals.test.ts`
