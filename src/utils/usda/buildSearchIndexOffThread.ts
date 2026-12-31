import type { FoodSearchIndex, SearchableFoodInput } from "../foodSearch/indexBuilder";
import { buildUsdaSearchIndexFromBytes } from "./usdaIndexPayload";

export function buildSearchIndexOffThread(
  bytes: Uint8Array,
  addonInputs: SearchableFoodInput[],
  localInputs: SearchableFoodInput[],
): Promise<FoodSearchIndex> {
  return Promise.resolve(
    buildUsdaSearchIndexFromBytes(bytes, addonInputs, localInputs),
  );
}
