import type { FoodItem, FoodMeasurement } from "../../voiceMatcher";
import type {
  ExtractedQuantity,
  VoiceMealUnit,
} from "../schemas/contracts";
import {
  MULTI_WORD_UNITS,
  SIZE_ALIASES_FOR_PORTION_MATCH,
  UNIT_ALIASES_FOR_PORTION_MATCH,
} from "../tables/lexicons";
import {
  GENERIC_NON_PIECE_PREP_REGEX,
  GENERIC_SINGLE_PIECE_UNIT_REGEX,
  MEASUREMENT_TYPE_TO_VOICE_UNIT,
  NON_PIECE_UNITS,
  PIECE_SIZE_TIERS,
} from "../tables/quantityRegistry";
import { mapMeasurementTypeToVoiceUnit } from "./quantityRegistry";
import { normalizeForMatch } from "./normalizeAndSegment";

interface NormalizedPortionHints {
  portionHint: string;
  rawUnitToken: string;
}

export const matchMultiWordUnitAt = (
  tokens: readonly string[],
  index: number,
): {
  length: number;
  unit: VoiceMealUnit;
  factor?: number;
  portionHint?: string;
  rawPhrase: string;
} | null => {
  for (const entry of MULTI_WORD_UNITS) {
    const parts = entry.phrase.split(/\s+/);
    if (index + parts.length > tokens.length) continue;
    if (tokens.slice(index, index + parts.length).join(" ") !== entry.phrase) {
      continue;
    }
    return {
      length: parts.length,
      unit: entry.unit,
      factor: entry.factor,
      portionHint: entry.portionHint,
      rawPhrase: entry.phrase,
    };
  }
  return null;
};

const hasAliasPhrase = (
  normalizedDesc: string,
  aliases: readonly string[] | undefined,
): boolean => {
  if (!aliases || aliases.length === 0 || !normalizedDesc) return false;
  const padded = ` ${normalizedDesc} `;
  return aliases.some((alias) => {
    const normalizedAlias = normalizeForMatch(alias);
    return normalizedAlias.length > 0 && padded.includes(` ${normalizedAlias} `);
  });
};

const isNonPieceDescription = (normalizedDesc: string): boolean => {
  if (GENERIC_NON_PIECE_PREP_REGEX.test(normalizedDesc)) return true;
  return NON_PIECE_UNITS.some((unit) =>
    hasAliasPhrase(normalizedDesc, UNIT_ALIASES_FOR_PORTION_MATCH[unit]),
  );
};

const isSinglePieceDescription = (normalizedDesc: string): boolean => {
  if (GENERIC_SINGLE_PIECE_UNIT_REGEX.test(normalizedDesc)) return true;
  if (hasAliasPhrase(normalizedDesc, UNIT_ALIASES_FOR_PORTION_MATCH.piece)) {
    return true;
  }
  return PIECE_SIZE_TIERS.some((tier) =>
    hasAliasPhrase(normalizedDesc, SIZE_ALIASES_FOR_PORTION_MATCH[tier]),
  );
};

export const selectDefaultPiecePortion = (
  measurements: readonly FoodMeasurement[],
): FoodMeasurement | null => {
  let best: { measurement: FoodMeasurement; score: number } | null = null;
  for (const measurement of measurements) {
    if (!Number.isFinite(measurement.unit) || measurement.unit <= 0) continue;
    const isGeneric100 =
      measurement.id === "default-100g" ||
      measurement.id === "serving-100" ||
      (measurement.type === "serving" && Math.abs(measurement.unit - 100) < 0.01);
    const isGeneric1g =
      measurement.id === "default-1g" ||
      measurement.id === "gram-1" ||
      (measurement.type === "gram" && Math.abs(measurement.unit - 1) < 0.01);
    if (isGeneric100 || isGeneric1g) continue;

    const rawDescription = `${measurement.description_en ?? ""} ${measurement.description_ar ?? ""} ${measurement.description ?? ""}`;
    const normalizedDescription = normalizeForMatch(rawDescription);
    if (isNonPieceDescription(normalizedDescription)) continue;

    const mappedType =
      MEASUREMENT_TYPE_TO_VOICE_UNIT[measurement.type.toLowerCase()];
    if (
      mappedType === "cup" ||
      mappedType === "tablespoon" ||
      mappedType === "teaspoon" ||
      mappedType === "milliliter" ||
      mappedType === "gram"
    ) {
      continue;
    }

    let score = 0;
    if (mappedType === "piece") score += 40;
    if (isSinglePieceDescription(normalizedDescription)) score += 25;
    if (hasAliasPhrase(normalizedDescription, SIZE_ALIASES_FOR_PORTION_MATCH.medium)) {
      score += 15;
    } else if (hasAliasPhrase(normalizedDescription, SIZE_ALIASES_FOR_PORTION_MATCH.large)) {
      score += 10;
    }
    if (/^\s*1\b/.test(rawDescription)) score += 5;

    if (score >= 25 && (!best || score > best.score)) {
      best = { measurement, score };
    }
  }
  return best?.measurement ?? null;
};

export const selectDefaultServingPortion = (
  measurements: readonly FoodMeasurement[],
): FoodMeasurement | null => {
  for (const measurement of measurements) {
    if (!Number.isFinite(measurement.unit) || measurement.unit <= 0) continue;
    const isGeneric100 =
      measurement.id === "default-100g" ||
      measurement.id === "serving-100" ||
      (measurement.type === "serving" && Math.abs(measurement.unit - 100) < 0.01);
    const isGeneric1g =
      measurement.id === "default-1g" ||
      measurement.id === "gram-1" ||
      (measurement.type === "gram" && Math.abs(measurement.unit - 1) < 0.01);
    if (isGeneric100 || isGeneric1g) continue;
    const mappedType = MEASUREMENT_TYPE_TO_VOICE_UNIT[measurement.type.toLowerCase()];
    if (mappedType && mappedType !== "gram") return measurement;
  }
  return null;
};

const scoreMeasurementMatch = (
  measurement: FoodMeasurement,
  extracted: ExtractedQuantity,
  hints: NormalizedPortionHints,
): number => {
  if (!Number.isFinite(measurement.unit) || measurement.unit <= 0) return 0;

  const isGeneric100 =
    measurement.id === "default-100g" ||
    measurement.id === "serving-100" ||
    Math.abs(measurement.unit - 100) < 0.01;
  const isGeneric1g =
    measurement.id === "default-1g" ||
    measurement.id === "gram-1" ||
    (measurement.type === "gram" && Math.abs(measurement.unit - 1) < 0.01);

  if (extracted.unit === "gram" && isGeneric1g) return 100;
  if (extracted.unit === "gram" && !extracted.isSizeModifier) return 0;

  const combinedText = normalizeForMatch(
    `${measurement.type} ${measurement.description_en ?? ""} ${measurement.description_ar ?? ""} ${measurement.description ?? ""}`,
  );
  let score = 0;
  if (hints.portionHint && combinedText.includes(hints.portionHint)) {
    score += 65;
  }
  if (
    hints.rawUnitToken &&
    hints.rawUnitToken.length >= 2 &&
    combinedText.includes(hints.rawUnitToken)
  ) {
    score += 55;
  }

  const unitAliases = UNIT_ALIASES_FOR_PORTION_MATCH[extracted.unit] ?? [];
  if (
    extracted.hasExplicitUnit &&
    unitAliases.some((alias) => combinedText.includes(normalizeForMatch(alias)))
  ) {
    score += 45;
  }
  if (
    extracted.hasExplicitUnit &&
    MEASUREMENT_TYPE_TO_VOICE_UNIT[measurement.type.toLowerCase()] === extracted.unit
  ) {
    score += 30;
  }

  if (extracted.sizeTag) {
    const sizeAliases = SIZE_ALIASES_FOR_PORTION_MATCH[extracted.sizeTag] ?? [];
    if (sizeAliases.some((alias) => combinedText.includes(normalizeForMatch(alias)))) {
      score += 50;
    }
  }

  if (score > 0 && !isGeneric100 && !isGeneric1g) score += 5;
  return score;
};

export const matchFoodPortion = (
  food: FoodItem | null,
  extracted: ExtractedQuantity,
  inferredUnit?: VoiceMealUnit,
): { portion: FoodMeasurement | null; resolvedUnit?: VoiceMealUnit } => {
  const measurements = food?.measurements;
  if (!measurements || measurements.length === 0) return { portion: null };

  if (!extracted.hasExplicitUnit && !extracted.isSizeModifier && !extracted.portionHint) {
    if (inferredUnit === "piece") {
      const piecePortion = selectDefaultPiecePortion(measurements);
      if (piecePortion) return { portion: piecePortion, resolvedUnit: "piece" };

      const fallbackServing = selectDefaultServingPortion(measurements);
      if (fallbackServing) {
        return {
          portion: fallbackServing,
          resolvedUnit: mapMeasurementTypeToVoiceUnit(fallbackServing.type),
        };
      }
    } else if (inferredUnit && inferredUnit !== "gram") {
      const servingPortion = selectDefaultServingPortion(measurements);
      if (servingPortion) {
        return {
          portion: servingPortion,
          resolvedUnit: mapMeasurementTypeToVoiceUnit(servingPortion.type),
        };
      }
    }
    return { portion: null };
  }

  const hints = {
    portionHint: extracted.portionHint
      ? normalizeForMatch(extracted.portionHint)
      : "",
    rawUnitToken: extracted.rawUnitToken
      ? normalizeForMatch(extracted.rawUnitToken)
      : "",
  };
  let best: { measurement: FoodMeasurement; score: number } | null = null;
  for (const measurement of measurements) {
    const score = scoreMeasurementMatch(measurement, extracted, hints);
    if (score >= 30 && (!best || score > best.score)) {
      best = { measurement, score };
    }
  }
  if (!best) return { portion: null };

  return {
    portion: best.measurement,
    resolvedUnit:
      MEASUREMENT_TYPE_TO_VOICE_UNIT[best.measurement.type.toLowerCase()],
  };
};
