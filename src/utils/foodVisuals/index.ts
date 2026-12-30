export {
  normalizeFoodVisualText,
  resolvePureFoodVisual,
} from "./resolveFoodVisual";
export {
  getFoodVisualSource,
  resolveFoodVisualAsset,
  type ResolvedFoodVisualAsset,
} from "./assetRegistry";
export {
  getFoodVisualDemandSnapshot,
  getRankedFoodVisualDemand,
  rankFoodVisualDemand,
  recordFoodSelection,
  recordZeroResultQuery,
  type FoodVisualDemandData,
  type RankedDemandEntry,
} from "./demand";
export type {
  FoodVisualAssetKey,
  FoodVisualInput,
  FoodVisualTier,
  FoodVisualVariant,
  PureFoodVisualResolution,
} from "./types";
