export {
  HAND_ELIGIBILITY_EXCLUSION_ORDER,
  USDA_CATEGORY_IDS,
  buildEligibleResult,
  buildExcludedResult,
  classifyCatalogHandEligibility,
  evaluateCatalogShadowMode,
  getSessionDimensionForUnit,
  getUnitThresholds,
  normalizeDimensionToMillimeters,
  usdaPackedRowToEligibilityInput,
} from "./catalogEligibilityEngine";
export { UsdaPackedRowValidationError } from "./catalogEligibilityEngine";
export type {
  CatalogClassificationParity,
  CatalogShadowModeOptions,
  CatalogShadowModeReport,
  UsdaPackedRowFailureReason,
} from "./catalogEligibilityEngine";
