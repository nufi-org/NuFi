import type { TFunction } from "i18next";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import type { FoodItem, FoodMeasurement } from "@/src/utils/voiceMatcher";
import {
  computeVoiceItemMultiplier,
  mapMeasurementTypeToVoiceUnit,
  type VoiceParsedItem,
} from "@/src/utils/voiceMealParser";
import { formatVoiceNumber } from "./voicePreviewModel";

export const resolvePortionCueKey = (
  item: VoiceParsedItem,
  showVerify: boolean,
): string | null => {
  if (item.unit === "cup") return "voice.portionCues.cup";
  if (item.unit === "tablespoon") return "voice.portionCues.tablespoon";
  if (item.unit === "slice") return "voice.portionCues.slice";
  if (item.unit === "plate") return "voice.portionCues.plate";
  if (item.unit === "bowl") return "voice.portionCues.bowl";
  if (showVerify && item.is_default_quantity) return "voice.portionCues.defaultSize";
  return null;
};

export const resolveVoiceReviewPortionOptions = (
  matchedPortion: VoiceParsedItem["matched_portion"],
  matchedFood: FoodItem | null,
): FoodMeasurement[] => {
  const rawList = matchedFood?.measurements ?? [];
  if (rawList.length <= 1) return [];
  const seen = new Set<string>();
  const deduped: FoodMeasurement[] = [];
  for (const m of rawList) {
    if (!Number.isFinite(m.unit) || m.unit <= 0) continue;
    const mapped = mapMeasurementTypeToVoiceUnit(m.type);
    const key = `${mapped}:${Math.round(m.unit * 10)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(m);
    if (deduped.length >= 4) break;
  }
  if (
    matchedPortion &&
    !deduped.some(
      (m) =>
        (m.id && matchedPortion.id && m.id === matchedPortion.id) ||
        (m.type === matchedPortion.type &&
          Math.abs(m.unit - matchedPortion.unit) < 0.01),
    )
  ) {
    deduped[deduped.length - 1] = matchedPortion;
  }
  return deduped.length >= 2 ? deduped : [];
};

interface VoiceReviewItemPresentationArgs {
  item: VoiceParsedItem;
  matchedFood: FoodItem;
  showVerify: boolean;
  t: TFunction;
  language: string;
}

export const buildVoiceReviewItemPresentation = ({
  item,
  matchedFood,
  showVerify,
  t,
  language,
}: VoiceReviewItemPresentationArgs) => {
  const unitLabel = (unit: VoiceParsedItem["unit"]): string =>
    t(`voice.units.${unit}`);
  const mult = computeVoiceItemMultiplier(item);
  const verifyHint = item.was_self_corrected
    ? t("voice.correctedHint")
    : item.is_default_quantity
      ? t("voice.defaultQtyHint")
      : t("voice.lowConfidenceHint");
  const displayName = localizeFoodDisplayName(matchedFood, language);
  const kcal = Math.round(matchedFood.calories * mult);
  const protein = Math.round(matchedFood.protein * mult * 10) / 10;
  const carbs = Math.round(matchedFood.carbs * mult * 10) / 10;
  const fat = Math.round(matchedFood.fat * mult * 10) / 10;
  const unitText = unitLabel(item.unit);
  const portionGrams =
    item.matched_portion && item.unit !== "gram"
      ? Math.round(item.matched_portion.unit * item.quantity)
      : null;
  const qtyLabel =
    portionGrams && portionGrams > 0
      ? `${formatVoiceNumber(item.quantity)} ${unitText} · ${portionGrams}${unitLabel("gram")}`
      : `${formatVoiceNumber(item.quantity)} ${unitText}`;
  const caloriesLabel = `${kcal} ${t("voice.calories")}`;
  const macrosSummaryLabel = t("voice.macrosSummary", { protein, carbs, fat });
  const portionCueKey = resolvePortionCueKey(item, showVerify);

  return {
    displayName,
    unitText,
    qtyLabel,
    caloriesLabel,
    macrosSummaryLabel,
    verifyHint,
    portionCueKey,
  };
};

export type VoiceReviewItemPresentation = ReturnType<
  typeof buildVoiceReviewItemPresentation
>;
