import { strFromU8, unzlibSync } from "fflate";
import {
  buildFoodSearchIndex,
  type FoodSearchIndex,
  type SearchableFoodInput,
} from "../foodSearch/indexBuilder";
import type { PackedSearchRow } from "./usdaAssetAndChunkLoader";

export function parsePackedSearchRows(bytes: Uint8Array): PackedSearchRow[] {
  const decompressed = unzlibSync(bytes);
  const text = strFromU8(decompressed);
  const rows = JSON.parse(text) as unknown;
  if (!Array.isArray(rows)) {
    throw new Error("Invalid USDA search index payload");
  }
  return rows as PackedSearchRow[];
}

export function mapPackedSearchRowToInput(
  row: PackedSearchRow,
): SearchableFoodInput {
  const [
    fdcId,
    categoryId,
    name_en,
    name_ar,
    aliases,
    energy,
    protein,
    carbohydrate,
    fat,
    source,
  ] = row;
  return {
    id: `usda-${fdcId}`,
    fdcId,
    categoryId,
    name_en,
    name_ar,
    aliases,
    energy,
    protein,
    carbohydrate,
    fat,
    image: "",
    priority: 0,
    source: source === "foundation" || source === "fndds" ? source : "sr_legacy",
  };
}

export function buildUsdaSearchIndexFromBytes(
  bytes: Uint8Array,
  addonInputs: SearchableFoodInput[],
  localInputs: SearchableFoodInput[],
): FoodSearchIndex {
  const usdaInputs = parsePackedSearchRows(bytes).map(mapPackedSearchRowToInput);
  return buildFoodSearchIndex([...addonInputs, ...localInputs, ...usdaInputs]);
}
