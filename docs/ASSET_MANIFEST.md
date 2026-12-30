# NuFi Asset Manifest

This manifest records the audited food, meal, and micronutrient icon/image mappings.
All assets are local repository files; no external image downloads were added.

## Sources and licensing

- `src/assets/icons/*.png` (61 tracked PNG files after removing unused `vitamin_a-1.png`; plus `index.ts`): project-original raster assets added in repository history (`48f29c9` initial configuration and `e51c427` nutrient/vitamin icons). The repository has no root `LICENSE` file, so an explicit per-file license declaration is **not present/unverified**. They are used only as local app assets.
- Ionicons glyphs (meal slots, food fallbacks, category/status symbols): supplied by `@expo/vector-icons` `15.1.1` (MIT, verified in `node_modules/@expo/vector-icons/package.json`). Only the `Ionicons` font family is loaded, matching the single-font preload budget.
- Food/meal records currently carry `image: ""` by default; no cross-item food photo reuse or remote fallback URL exists in the mappings. Non-empty remote images supplied by user/addon data continue to render as provided; missing images use neutral symbolic fallbacks.
- `src/assets/foodVisuals/*.png` (48 local PNG files, 96x96): **project-original** assets generated procedurally inside the repository by `scripts/generate-food-visual-assets.mjs` (SVG templates rendered to palette-compressed PNG via the existing `sharp` dev dependency). No external images were downloaded. As with the existing icon batch, the repository has no root `LICENSE` file, so an explicit per-file license declaration is **not present/unverified**; they are used only as local app assets. Total batch size is **108,667 bytes**, all 48 files have unique SHA-256 hashes (the generator fails on duplicate hashes), and each key has distinct `light` and `dark` variants.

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

### Demand-driven food visual tiers (`src/utils/foodVisuals/`)

`resolvePureFoodVisual` resolves a catalog item deterministically in this order, rejecting arbitrary cross-item reuse:

1. **Exact**: safe non-`javascript:` supplied `image` URI, or an exact known ID (`EXACT_ID_KEYS`, e.g. `local-apple`, `usda-171688`).
2. **Canonical**: normalized English/Arabic dish names (`dish_apple`, `dish_banana`, `dish_egg`, `dish_chicken`, `dish_rice`, `dish_oats`, `dish_bread`, `dish_milk`, `dish_fish`, `dish_beef`), blocked when preparation/micronutrient/packaged terms indicate a different semantic.
3. **Category/preparation**: preparation rules (juice/drink, soup/prepared meal, bakery/sweets, salad/vegetables) or numeric `categoryId` mapping to 12 category tiles (`cat_fruits`, `cat_vegetables`, `cat_dairy`, `cat_grains`, `cat_meat_poultry`, `cat_seafood`, `cat_bakery`, `cat_beverage`, `cat_snacks_sweets`, `cat_legumes_nuts`, `cat_fats_oils`, `cat_prepared_meals`).
4. **Micronutrient badge**: supplement/vitamin/mineral terms resolve to `badge_micronutrient` (`symbolic: true`), never a meal photo.
5. **Packaged indicator**: packaged/branded/canned/instant terms or `categoryId` 26 resolve to `indicator_packaged` (`symbolic: true`), never a meal photo.
6. **Neutral fallback**: `{ tier: "fallback", key: null, source: null, symbolic: true }`; callers keep their existing neutral icon/glyph fallback.

Each key ships `light` and `dark` 96x96 PNG variants selected via `resolveFoodVisualAsset(input, { isDark })`; SVG framing is centered and symmetric so RTL/LTR layout does not mirror or distort the imagery. Assets are statically referenced only from `src/utils/foodVisuals/assetRegistry.ts`, which is imported by route/screen components through the public `@/src/utils/foodVisuals` entry; no asset is referenced by `src/app/_layout.tsx` or the entry document preload list, preserving route-scoped lazy delivery and the single-font preload budget.

Demand signal for future asset prioritization is persisted locally with `versionedStorage` (`FOOD_VISUAL_DEMAND`, `schemaVersion: 1`, quarantine `FOOD_VISUAL_DEMAND_QUARANTINE` in `src/storage/storageShared.ts`, re-exported by `src/storage/index.ts`/`index.web.ts`). It stores at most 120 normalized keys per counter map; ranking score is `selections * 2 + zeroResultQueries * 3` (ties by selections, then key). Selections are recorded from food rows/meal items/selected-food lists, and zero-result catalog queries (length >= 2) are recorded in the foods search controller. Corrupted payloads are quarantined and reset to empty.

### Food and meal UI

- Meal slot metadata (`src/screens/addMeal/selectionUtils.ts`) uses distinct outline Ionicons per slot: breakfast `sunny-outline`, lunch `partly-sunny-outline`, dinner `moon-outline`, meal_4 `restaurant-outline`, meal_5 `fast-food-outline`, meal_6 `nutrition-outline`, snack `cafe-outline`, quick_meal `flash-outline`, pre_workout `barbell-outline`, post_workout `fitness-outline`, drink `water-outline`.
- `MealItem` (`src/components/Meals/MealItem.tsx`) renders the supplied image when present, otherwise the resolved tiered `foodVisuals` asset (light/dark) with the neutral symbolic fallback when the resolver returns null; supplements keep symbolic micronutrient handling rather than meal photos.
- Food rows/cards (`src/screens/addMeal/components/Food.tsx`, `FoodListItem`, `SelectedFoodsSections`) render the resolved `foodVisuals` light/dark asset through the shared resolver and retain the neutral `nutrition` glyph fallback when no asset/key is available.

### Navigation and measurement icons

- Tab/navigation icons: `home(.filled)`, `foods(.filled)`, `achievements(.filled)`, `profile(.filled)`, `transformation(.filled)` + `add-food` (304x300, distinct files).
- Measurement icons (`serving`, `ounce`, `cup`, `gram`, `piece`, `slice`, `dozen`, `bowl`, `portion`, `plate`): 512x512 distinct files, used for portion/unit selection.

## Visual parity, deduplication and delivery

- Style parity: nutrient/macro icons share 256x256 square framing; measurement icons share 512x512; meal/food symbols use outline Ionicons with palette classes that include dark-mode variants (`dark:` classes / `colorScheme` colors), rounded icon containers, and RTL-aware flex/start/end spacing. Image thumbnails use fixed square `mealImageSize` with uniform radius/border. RTL is preserved via `marginEnd`/`textAlign` and mirrored animation direction.
- Deduplication: all retained PNGs have distinct content hashes; unused `vitamin_a-1.png` removed; all 48 `foodVisuals` PNGs have unique SHA-256 hashes (generator verifies and aborts on duplicates).
- Bundle/lazy behavior: PNG assets are small local files (existing icons: 61 PNGs = 245,661 bytes; new `foodVisuals`: 48 PNGs = 108,667 bytes; combined 109 PNGs = 354,328 bytes) and are imported through the existing/foodVisuals asset registries only by the screens that need them; no new asset was added to the entry bundle or preloaded. Ionicons remains the only font family (single preload). Compression is handled by the platform/bundler asset pipeline; no manually generated copies are committed.
