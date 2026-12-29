import {
  buildRecordSlug,
  extractCandidatesFromAddon,
} from "./foodAddonAdapter/foodCandidates";
import { buildNutrientProfile } from "./foodAddonAdapter/nutrientProfile";
import { resolveNutrientDefinition } from "./foodAddonAdapter/canonicalNutrients";
import {
  extractServingScale,
  parseServingGrams,
} from "./foodAddonAdapter/measurements";
import {
  resolveCategory,
  resolveItemType,
} from "./foodAddonAdapter/classification";

export type {
  AddonFoodSource,
  AddonFoodMeasurement,
  AddonAdditionalNutrient,
  AddonFoodDetails,
  AddonFoodRecord,
  AddonFoodCatalogEntry,
  AddonFoodCatalog,
} from "./foodAddonAdapter/types";

export {
  getCachedAddonFoodEntries,
  getCachedAddonFoodDetails,
  getCachedAddonFoodSearchEntry,
  getAddonFoodCategoryMeta,
  getAddonFoodCategories,
  extractAddonFoodCatalogFromDefinitions,
  loadAddonFoodCatalog,
  loadAddonFoodsForLanguage,
  extractAddonFoodRecordsFromDefinitionsMap,
  findAddonFoodCatalogEntry,
  getAddonFoodDetailsFromCatalog,
  getAddonFoodDetails,
  getAddonFoodSearchInput,
  resetAddonFoodCategoryRegistry,
} from "./foodAddonAdapter/catalog";

const buildTestingApi = () => ({
  extractCandidatesFromAddon,
  buildNutrientProfile,
  resolveNutrientDefinition,
  parseServingGrams,
  resolveCategory,
  resolveItemType,
  extractServingScale,
  buildRecordSlug,
});

export const __testing = buildTestingApi();
