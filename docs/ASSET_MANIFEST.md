# NuFi Asset Manifest

This manifest records the audited food, meal, and micronutrient icon/image mappings.
All assets are local repository files; no external image downloads were added.

## Sources and licensing

- `src/assets/icons/*.png` (61 tracked PNG files after removing unused `vitamin_a-1.png`; plus `index.ts`): project-original raster assets added in repository history (`48f29c9` initial configuration and `e51c427` nutrient/vitamin icons). The repository has no root `LICENSE` file, so an explicit per-file license declaration is **not present/unverified**. They are used only as local app assets.
- Ionicons glyphs (meal slots, food fallbacks, category/status symbols): supplied by `@expo/vector-icons` `15.1.1` (MIT, verified in `node_modules/@expo/vector-icons/package.json`). Only the `Ionicons` font family is loaded, matching the single-font preload budget.
- Food/meal records currently carry `image: ""` by default; no cross-item food photo reuse or remote fallback URL exists in the mappings. Non-empty remote images supplied by user/addon data continue to render as provided; missing images use neutral symbolic fallbacks.

## Icon mapping audit

### Micronutrient and macro icons (symbolic, never meal photos)

`src/screens/foodDetail/nutrientIcons.ts` maps each `NutrientIconKey` one-to-one to a dedicated PNG, with `GenericNutrientIcon` (`generic_nutrient.png`) as the neutral fallback:

| Keys | Asset | Dimensions |
| --- | --- | --- |
| `caffeine` | `caffeine.png` | 256x256 |
| `calcium` | `calcium.png` | 256x256 |
| `iron` | `iron.png` | 256x256 |
| `magnesium` | `magnesium.png` | 256x256 |
| `phosphorus` | `phosphorus.png` | 256x256 |
| `potassium` | `potassium.png` | 256x256 |
| `sodium` | `sodium.png` | 256x256 |
| `zinc` | `zinc.png` | 256x256 |
| `copper` | `copper.png` | 256x256 |
| `fluoride` | `fluoride.png` | 256x256 |
| `manganese` | `manganese.png` | 256x256 |
| `selenium` | `selenium.png` | 256x256 |
| `vitamin_a` | `vitamin_a.png` | 256x256 |
| `carotenoid` | `carotenoid.png` | 256x256 |
| `vitamin_e` | `vitamin_e.png` | 256x256 |
| `vitamin_d` | `vitamin_d.png` | 256x256 |
| `vitamin_c` | `vitamin_c.png` | 256x256 |
| `vitamin_b1` | `vitamin_b1.png` | 256x256 |
| `vitamin_b2` | `vitamin_b2.png` | 256x256 |
| `vitamin_b3` | `vitamin_b3.png` | 256x256 |
| `vitamin_b5` | `vitamin_b5.png` | 256x256 |
| `vitamin_b6` | `vitamin_b6.png` | 256x256 |
| `folate` | `folate.png` | 256x256 |
| `vitamin_b12` | `vitamin_b12.png` | 256x256 |
| `choline` | `choline.png` | 256x256 |
| `vitamin_k` | `vitamin_k.png` | 256x256 |
| `vitamin_b` | `vitamin_b.png` | 256x256 |
| `cholesterol` | `cholesterol.png` | 256x256 |
| `fiber` | `fiber.png` | 256x256 |
| `sugar` | `sugar.png` | 256x256 |
| `starch_carb` | `starch_carb.png` | 256x256 |
| `water` | `water_drop.png` | 256x256 |
| `energy` | `energy.png` | 256x256 |
| `fatty_acid` | `fatty_acid.png` | 256x256 |
| `amino_acid` | `amino_acid.png` | 256x256 |
| `generic` fallback | `generic_nutrient.png` | 256x256 |
| Macro icons (`fat`, `protein`, `carb`) | `fat.png`, `protein.png`, `carb.png` | 256x256 |

All nutrient icons are unique files (verified MD5 distinct) and share the same symbolic badge style. Unused `vitamin_a-1.png` was removed.

### Food and meal UI

- Meal slot metadata (`src/screens/addMeal/selectionUtils.ts`) uses distinct outline Ionicons per slot: breakfast `sunny-outline`, lunch `partly-sunny-outline`, dinner `moon-outline`, meal_4 `restaurant-outline`, meal_5 `fast-food-outline`, meal_6 `nutrition-outline`, snack `cafe-outline`, quick_meal `flash-outline`, pre_workout `barbell-outline`, post_workout `fitness-outline`, drink `water-outline`.
- `MealItem` (`src/components/Meals/MealItem.tsx`) renders the provided food image when present, a `medkit-outline` badge for supplements, and a neutral `restaurant-outline` placeholder (no meal photo) when a non-supplement item has no image.
- Food rows/cards (`src/screens/addMeal/components/Food.tsx`, `FoodListItem`, `SelectedFoodsSections`) use the neutral `nutrition` glyph fallback when no image exists.

### Navigation and measurement icons

- Tab/navigation icons: `home(.filled)`, `foods(.filled)`, `achievements(.filled)`, `profile(.filled)`, `transformation(.filled)` + `add-food` (304x300, distinct files).
- Measurement icons (`serving`, `ounce`, `cup`, `gram`, `piece`, `slice`, `dozen`, `bowl`, `portion`, `plate`): 512x512 distinct files, used for portion/unit selection.

## Visual parity, deduplication and delivery

- Style parity: nutrient/macro icons share 256x256 square framing; measurement icons share 512x512; meal/food symbols use outline Ionicons with palette classes that include dark-mode variants (`dark:` classes / `colorScheme` colors), rounded icon containers, and RTL-aware flex/start/end spacing. Image thumbnails use fixed square `mealImageSize` with uniform radius/border. RTL is preserved via `marginEnd`/`textAlign` and mirrored animation direction.
- Deduplication: all retained PNGs have distinct content hashes; unused `vitamin_a-1.png` removed.
- Bundle/lazy behavior: PNG assets are small local files (largest 10.7 KB; total 61 PNGs = 245,661 bytes / ~240 KiB) and are imported through the existing asset registry only by the screens that need them; no new asset was added to the entry bundle or preloaded. Ionicons remains the only font family (single preload). Compression is handled by the platform/bundler asset pipeline; no manually generated copies are committed.
