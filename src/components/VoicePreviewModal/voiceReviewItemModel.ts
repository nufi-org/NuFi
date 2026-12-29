import type { TFunction } from "i18next";
import { localizeFoodDisplayName } from "@/src/utils/usdaDatabase";
import type { FoodItem, FoodMeasurement } from "@/src/utils/voiceMatcher";
import {
  computeVoiceItemMultiplier,
  mapMeasurementTypeToVoiceUnit,
  type VoiceParsedItem,
} from "@/src/utils/voiceMealParser";
import { formatVoiceNumber } from "./voicePreviewModel";

const PORTION_CUE_KEYS: Partial<Record<VoiceParsedItem["unit"], string>> = {
  cup: "voice.portionCues.cup",
  tablespoon: "voice.portionCues.tablespoon",
  slice: "voice.portionCues.slice",
  plate: "voice.portionCues.plate",
  bowl: "voice.portionCues.bowl",
};

export const resolvePortionCueKey = (
  item: VoiceParsedItem,
  showVerify: boolean,
): string | null => {
  const unitCue = PORTION_CUE_KEYS[item.unit];
  if (unitCue) return unitCue;
  if (!showVerify) return null;
  return item.is_default_quantity ? "voice.portionCues.defaultSize" : null;
};

const isUsableMeasurement = ({
  measurement,
}: {
  measurement: FoodMeasurement;
}): boolean => {
  if (!Number.isFinite(measurement.unit)) return false;
  return measurement.unit > 0;
};

const getMeasurementDedupKey = ({
  measurement,
}: {
  measurement: FoodMeasurement;
}): string => {
  const mapped = mapMeasurementTypeToVoiceUnit(measurement.type);
  return `${mapped}:${Math.round(measurement.unit * 10)}`;
};

const collectDedupedMeasurements = ({
  rawList,
}: {
  rawList: readonly FoodMeasurement[];
}): FoodMeasurement[] => {
  const seen = new Set<string>();
  const deduped: FoodMeasurement[] = [];
  for (const measurement of rawList) {
    if (!isUsableMeasurement({ measurement })) continue;
    const key = getMeasurementDedupKey({ measurement });
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(measurement);
    if (deduped.length >= 4) break;
  }
  return deduped;
};

const hasMatchingIds = ({
  measurement,
  matchedPortion,
}: {
  measurement: FoodMeasurement;
  matchedPortion: FoodMeasurement;
}): boolean => {
  if (!measurement.id) return false;
  if (!matchedPortion.id) return false;
  return measurement.id === matchedPortion.id;
};

const isSameMeasurement = ({
  measurement,
  matchedPortion,
}: {
  measurement: FoodMeasurement;
  matchedPortion: FoodMeasurement;
}): boolean => {
  if (hasMatchingIds({ measurement, matchedPortion })) return true;
  if (measurement.type !== matchedPortion.type) return false;
  return Math.abs(measurement.unit - matchedPortion.unit) < 0.01;
};

const hasMatchedPortionOption = ({
  deduped,
  matchedPortion,
}: {
  deduped: readonly FoodMeasurement[];
  matchedPortion: FoodMeasurement;
}): boolean =>
  deduped.some((measurement) =>
    isSameMeasurement({ measurement, matchedPortion }),
  );

export const resolveVoiceReviewPortionOptions = (
  matchedPortion: VoiceParsedItem["matched_portion"],
  matchedFood: FoodItem | null,
): FoodMeasurement[] => {
  const rawList = matchedFood?.measurements ?? [];
  if (rawList.length <= 1) return [];
  const deduped = collectDedupedMeasurements({ rawList });
  if (matchedPortion) {
    if (!hasMatchedPortionOption({ deduped, matchedPortion })) {
      deduped[deduped.length - 1] = matchedPortion;
    }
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

const resolveVerifyHintKey = ({
  item,
}: {
  item: VoiceParsedItem;
}): string => {
  if (item.was_self_corrected) return "voice.correctedHint";
  if (item.is_default_quantity) return "voice.defaultQtyHint";
  return "voice.lowConfidenceHint";
};

const resolvePortionGrams = ({
  item,
}: {
  item: VoiceParsedItem;
}): number | null => {
  if (!item.matched_portion) return null;
  if (item.unit === "gram") return null;
  return Math.round(item.matched_portion.unit * item.quantity);
};

const buildQuantityLabel = ({
  item,
  unitText,
  gramUnitLabel,
}: {
  item: VoiceParsedItem;
  unitText: string;
  gramUnitLabel: string;
}): string => {
  const base = `${formatVoiceNumber(item.quantity)} ${unitText}`;
  const portionGrams = resolvePortionGrams({ item });
  if (!portionGrams) return base;
  if (portionGrams <= 0) return base;
  return `${base} · ${portionGrams}${gramUnitLabel}`;
};

export const buildVoiceReviewItemPresentation = ({
  item,
  matchedFood,
  showVerify,
  t,
  language,
}: VoiceReviewItemPresentationArgs) => {
  const mult = computeVoiceItemMultiplier(item);
  const verifyHint = t(resolveVerifyHintKey({ item }));
  const displayName = localizeFoodDisplayName(matchedFood, language);
  const kcal = Math.round(matchedFood.calories * mult);
  const protein = Math.round(matchedFood.protein * mult * 10) / 10;
  const carbs = Math.round(matchedFood.carbs * mult * 10) / 10;
  const fat = Math.round(matchedFood.fat * mult * 10) / 10;
  const unitText = t(`voice.units.${item.unit}`);
  const qtyLabel = buildQuantityLabel({
    item,
    unitText,
    gramUnitLabel: t("voice.units.gram"),
  });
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
