import { buildCatalogDailyTips } from "./catalogBuilder";
import { buildCoreDailyTips } from "./coreTipsRules";
import {
  MAX_DEFAULT_TIPS,
  rankAndDeduplicateTips,
  selectDiverseTips,
} from "./primitivesAndSeeds";
import { extractDailyTipContexts } from "./tipContextExtraction";
import type { DailyTipsEngineInput, PersonalizedDailyTip } from "./types";

export const generatePersonalizedDailyTips = (
  input: DailyTipsEngineInput,
): PersonalizedDailyTip[] => {
  const ctx = extractDailyTipContexts(input);
  const candidates = [
    ...buildCoreDailyTips(ctx.coreCtx),
    ...buildCatalogDailyTips(ctx.evalCtx),
  ];
  const uniqueRanked = rankAndDeduplicateTips(
    candidates,
    ctx.cleanDate,
    ctx.seed,
    ctx.retiredSet,
  );
  return selectDiverseTips(uniqueRanked, input.maxTips ?? MAX_DEFAULT_TIPS);
};
