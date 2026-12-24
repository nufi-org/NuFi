# FoodListItem Module

## Public Entries
- `@/src/components/FoodListItem` (default export `FoodListItem`, `FoodListItemProps`).
- `@/src/components/FoodListItem/macroVisuals` (public subpath consumed by `SelectedFoodsList`).

## Structure
- `index.tsx` — thin `React.memo` row facade preserving `displayName`, props, and `testID`s.
- `foodItemViewModel.ts` — pure display formatting and metadata builder.
- `FoodItemParts.tsx` — `FoodThumbnail`, `MacroProportionBar`, and `QuantityStepper`.
- `macroVisuals.ts` — shared macro calorie share calculation and number formatting.

## Render Budget Note
- Wrapped in `React.memo`; handlers and view-model computations are memoized per item props so toggling one sibling row does not recompute unaffected rows.
