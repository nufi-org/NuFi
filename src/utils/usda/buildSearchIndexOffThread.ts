import type { FoodSearchIndex, SearchableFoodInput } from "../foodSearch/indexBuilder";
import { buildUsdaSearchIndexFromBytes } from "./usdaIndexPayload";

export function buildSearchIndexOffThread(
  bytes: Uint8Array,
  addonInputs: SearchableFoodInput[],
  localInputs: SearchableFoodInput[],
  _signature?: string,
): Promise<FoodSearchIndex> {
  return Promise.resolve(
    buildUsdaSearchIndexFromBytes(bytes, addonInputs, localInputs),
  );
}

export function buildSearchCategoryCountsOffThread(
  _bytes: Uint8Array,
  _addonInputs: SearchableFoodInput[],
  _localInputs: SearchableFoodInput[],
  _signature: string,
): Promise<[number, number][] | null> {
  return Promise.resolve(null);
}

export function cleanupSearchIndexWorker(): void {}
