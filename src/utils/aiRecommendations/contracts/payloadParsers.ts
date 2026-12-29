import type { AIRecommendation } from "../types";
import {
  RULESET_VERSION,
  SCHEMA_VERSION,
  TAXONOMY_VERSION,
  buildAdvisorCacheKey,
  canonicalStableStringify,
  type AdvisorCacheEnvelope,
  type AdvisorCacheKeyInput,
} from "./cacheAndTelemetry";
import { orDefault } from "./payloadContractHelpers";

export type { ParseContractResult } from "./payloadContractHelpers";
export { parseFoodReferenceLookupPayload } from "./lookupPayloadParser";
export { parsePersistedAdvisorPayload } from "./advisorPayloadParser";
export { selectUnifiedAdvisorState } from "./advisorStateSelection";

export const serializeAdvisorCacheEnvelope = (
  payload: AIRecommendation,
  keyInput: AdvisorCacheKeyInput,
): string => {
  const schemaVersion = orDefault(keyInput.schemaVersion, SCHEMA_VERSION);
  const taxonomyVersion = orDefault(keyInput.taxonomyVersion, TAXONOMY_VERSION);
  const rulesetVersion = orDefault(keyInput.rulesetVersion, RULESET_VERSION);
  const cacheKey = buildAdvisorCacheKey({
    ...keyInput,
    schemaVersion,
    taxonomyVersion,
    rulesetVersion,
  });
  const envelope: AdvisorCacheEnvelope<AIRecommendation> = {
    schemaVersion,
    taxonomyVersion,
    rulesetVersion,
    cacheKey,
    payload: {
      ...payload,
      schemaVersion,
      taxonomyVersion,
      rulesetVersion,
    },
  };
  return canonicalStableStringify(envelope);
};
