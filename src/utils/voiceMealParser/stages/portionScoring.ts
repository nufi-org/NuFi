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

const hasAliasPhrase = ({
  normalizedDesc,
  aliases,
}: {
  normalizedDesc: string;
  aliases: readonly string[] | undefined;
}): boolean => {
  if (!aliases) return false;
  if (aliases.length === 0) return false;
  if (!normalizedDesc) return false;
  const padded = ` ${normalizedDesc} `;
  return aliases.some((alias) => {
    const normalizedAlias = normalizeForMatch(alias);
    return normalizedAlias.length > 0 && padded.includes(` ${normalizedAlias} `);
  });
};

const isNonPieceDescription = ({
  normalizedDesc,
}: {
  normalizedDesc: string;
}): boolean => {
  if (GENERIC_NON_PIECE_PREP_REGEX.test(normalizedDesc)) return true;
  return NON_PIECE_UNITS.some((unit) =>
    hasAliasPhrase({
      normalizedDesc,
      aliases: UNIT_ALIASES_FOR_PORTION_MATCH[unit],
    }),
  );
};

const isSinglePieceDescription = ({
  normalizedDesc,
}: {
  normalizedDesc: string;
}): boolean => {
  if (GENERIC_SINGLE_PIECE_UNIT_REGEX.test(normalizedDesc)) return true;
  if (
    hasAliasPhrase({
      normalizedDesc,
      aliases: UNIT_ALIASES_FOR_PORTION_MATCH.piece,
    })
  ) {
    return true;
  }
  return PIECE_SIZE_TIERS.some((tier) =>
    hasAliasPhrase({
      normalizedDesc,
      aliases: SIZE_ALIASES_FOR_PORTION_MATCH[tier],
    }),
  );
};

const isValidMeasurementUnit = ({
  measurement,
}: {
  measurement: FoodMeasurement;
}): boolean => {
  if (!Number.isFinite(measurement.unit)) return false;
  return measurement.unit > 0;
};

const resolveGenericScoreFlags = ({
  measurement,
}: {
  measurement: FoodMeasurement;
}): { isGeneric100: boolean; isGeneric1g: boolean } => {
  const isGeneric100 =
    measurement.id === "default-100g" ||
    measurement.id === "serving-100" ||
    Math.abs(measurement.unit - 100) < 0.01;
  const isGeneric1g =
    measurement.id === "default-1g" ||
    measurement.id === "gram-1" ||
    (measurement.type === "gram" && Math.abs(measurement.unit - 1) < 0.01);
  return { isGeneric100, isGeneric1g };
};

const isGenericPlaceholderMeasurement = ({
  measurement,
}: {
  measurement: FoodMeasurement;
}): boolean => {
  const { isGeneric100, isGeneric1g } = resolveGenericScoreFlags({
    measurement,
  });
  if (isGeneric1g) return true;
  if (!isGeneric100) return false;
  if (measurement.type === "serving") return true;
  if (measurement.id === "default-100g") return true;
  return measurement.id === "serving-100";
};

const NON_PIECE_MAPPED_TYPES = new Set([
  "cup",
  "tablespoon",
  "teaspoon",
  "milliliter",
  "gram",
]);

const buildRawDescription = ({
  measurement,
}: {
  measurement: FoodMeasurement;
}): string =>
  `${measurement.description_en ?? ""} ${measurement.description_ar ?? ""} ${measurement.description ?? ""}`;

const scorePieceCandidate = ({
  mappedType,
  normalizedDescription,
  rawDescription,
}: {
  mappedType: string | undefined;
  normalizedDescription: string;
  rawDescription: string;
}): number => {
  let score = 0;
  if (mappedType === "piece") score += 40;
  if (isSinglePieceDescription({ normalizedDesc: normalizedDescription })) {
    score += 25;
  }
  if (
    hasAliasPhrase({
      normalizedDesc: normalizedDescription,
      aliases: SIZE_ALIASES_FOR_PORTION_MATCH.medium,
    })
  ) {
    score += 15;
  } else if (
    hasAliasPhrase({
      normalizedDesc: normalizedDescription,
      aliases: SIZE_ALIASES_FOR_PORTION_MATCH.large,
    })
  ) {
    score += 10;
  }
  if (/^\s*1\b/.test(rawDescription)) score += 5;
  return score;
};

const resolvePieceCandidate = ({
  measurement,
}: {
  measurement: FoodMeasurement;
}) => {
  if (!isValidMeasurementUnit({ measurement })) return null;
  if (isGenericPlaceholderMeasurement({ measurement })) return null;
  const rawDescription = buildRawDescription({ measurement });
  const normalizedDescription = normalizeForMatch(rawDescription);
  if (isNonPieceDescription({ normalizedDesc: normalizedDescription })) {
    return null;
  }
  const mappedType =
    MEASUREMENT_TYPE_TO_VOICE_UNIT[measurement.type.toLowerCase()];
  if (mappedType && NON_PIECE_MAPPED_TYPES.has(mappedType)) return null;
  const score = scorePieceCandidate({
    mappedType,
    normalizedDescription,
    rawDescription,
  });
  if (score < 25) return null;
  return { measurement, score };
};
export const selectDefaultPiecePortion = (
  measurements: readonly FoodMeasurement[],
): FoodMeasurement | null => {
  let best: { measurement: FoodMeasurement; score: number } | null = null;
  for (const measurement of measurements) {
    const candidate = resolvePieceCandidate({ measurement });
    if (!candidate) continue;
    if (!best || candidate.score > best.score) best = candidate;
  }
  return best?.measurement ?? null;
};

const isEligibleServingMeasurement = ({
  measurement,
}: {
  measurement: FoodMeasurement;
}): boolean => {
  if (!isValidMeasurementUnit({ measurement })) return false;
  if (isGenericPlaceholderMeasurement({ measurement })) return false;
  const mappedType =
    MEASUREMENT_TYPE_TO_VOICE_UNIT[measurement.type.toLowerCase()];
  if (!mappedType) return false;
  return mappedType !== "gram";
};

export const selectDefaultServingPortion = (
  measurements: readonly FoodMeasurement[],
): FoodMeasurement | null => {
  for (const measurement of measurements) {
    if (isEligibleServingMeasurement({ measurement })) return measurement;
  }
  return null;
};
const resolveEarlyMeasurementScore = ({
  measurement,
  extracted,
  isGeneric1g,
}: {
  measurement: FoodMeasurement;
  extracted: ExtractedQuantity;
  isGeneric1g: boolean;
}): number | null => {
  if (!isValidMeasurementUnit({ measurement })) return 0;
  if (extracted.unit === "gram" && isGeneric1g) return 100;
  if (extracted.unit === "gram" && !extracted.isSizeModifier) return 0;
  return null;
};

const scorePortionHintMatch = ({
  hints,
  combinedText,
}: {
  hints: NormalizedPortionHints;
  combinedText: string;
}): number => {
  if (!hints.portionHint) return 0;
  return combinedText.includes(hints.portionHint) ? 65 : 0;
};

const scoreRawUnitTokenMatch = ({
  hints,
  combinedText,
}: {
  hints: NormalizedPortionHints;
  combinedText: string;
}): number => {
  if (!hints.rawUnitToken) return 0;
  if (hints.rawUnitToken.length < 2) return 0;
  return combinedText.includes(hints.rawUnitToken) ? 55 : 0;
};

const hasCombinedAliasMatch = ({
  aliases,
  combinedText,
}: {
  aliases: readonly string[] | undefined;
  combinedText: string;
}): boolean =>
  (aliases ?? []).some((alias) =>
    combinedText.includes(normalizeForMatch(alias)),
  );

const scoreUnitAliasMatch = ({
  extracted,
  combinedText,
}: {
  extracted: ExtractedQuantity;
  combinedText: string;
}): number => {
  if (!extracted.hasExplicitUnit) return 0;
  const matched = hasCombinedAliasMatch({
    aliases: UNIT_ALIASES_FOR_PORTION_MATCH[extracted.unit],
    combinedText,
  });
  return matched ? 45 : 0;
};

const scoreMeasurementTypeMatch = ({
  measurement,
  extracted,
}: {
  measurement: FoodMeasurement;
  extracted: ExtractedQuantity;
}): number => {
  if (!extracted.hasExplicitUnit) return 0;
  const mappedType =
    MEASUREMENT_TYPE_TO_VOICE_UNIT[measurement.type.toLowerCase()];
  return mappedType === extracted.unit ? 30 : 0;
};

const scoreSizeTagMatch = ({
  extracted,
  combinedText,
}: {
  extracted: ExtractedQuantity;
  combinedText: string;
}): number => {
  if (!extracted.sizeTag) return 0;
  const matched = hasCombinedAliasMatch({
    aliases: SIZE_ALIASES_FOR_PORTION_MATCH[extracted.sizeTag],
    combinedText,
  });
  return matched ? 50 : 0;
};

const hasPositiveNonGenericScore = ({
  score,
  isGeneric100,
  isGeneric1g,
}: {
  score: number;
  isGeneric100: boolean;
  isGeneric1g: boolean;
}): boolean => {
  if (score <= 0) return false;
  if (isGeneric100) return false;
  return !isGeneric1g;
};

const scoreMeasurementMatch = ({
  measurement,
  extracted,
  hints,
}: {
  measurement: FoodMeasurement;
  extracted: ExtractedQuantity;
  hints: NormalizedPortionHints;
}): number => {
  const { isGeneric100, isGeneric1g } = resolveGenericScoreFlags({
    measurement,
  });
  const earlyScore = resolveEarlyMeasurementScore({
    measurement,
    extracted,
    isGeneric1g,
  });
  if (earlyScore !== null) return earlyScore;

  const combinedText = normalizeForMatch(
    `${measurement.type} ${measurement.description_en ?? ""} ${measurement.description_ar ?? ""} ${measurement.description ?? ""}`,
  );
  let score = 0;
  score += scorePortionHintMatch({ hints, combinedText });
  score += scoreRawUnitTokenMatch({ hints, combinedText });
  score += scoreUnitAliasMatch({ extracted, combinedText });
  score += scoreMeasurementTypeMatch({ measurement, extracted });
  score += scoreSizeTagMatch({ extracted, combinedText });
  if (hasPositiveNonGenericScore({ score, isGeneric100, isGeneric1g })) {
    score += 5;
  }
  return score;
};

const hasPortionSignals = ({
  extracted,
}: {
  extracted: ExtractedQuantity;
}): boolean => {
  if (extracted.hasExplicitUnit) return true;
  if (extracted.isSizeModifier) return true;
  return Boolean(extracted.portionHint);
};

const buildPortionHints = ({
  extracted,
}: {
  extracted: ExtractedQuantity;
}): NormalizedPortionHints => ({
  portionHint: extracted.portionHint
    ? normalizeForMatch(extracted.portionHint)
    : "",
  rawUnitToken: extracted.rawUnitToken
    ? normalizeForMatch(extracted.rawUnitToken)
    : "",
});

const buildServingResult = ({
  servingPortion,
}: {
  servingPortion: FoodMeasurement;
}): { portion: FoodMeasurement; resolvedUnit?: VoiceMealUnit } => ({
  portion: servingPortion,
  resolvedUnit: mapMeasurementTypeToVoiceUnit(servingPortion.type),
});

const resolvePieceDefaultPortion = ({
  measurements,
}: {
  measurements: readonly FoodMeasurement[];
}): { portion: FoodMeasurement | null; resolvedUnit?: VoiceMealUnit } => {
  const piecePortion = selectDefaultPiecePortion(measurements);
  if (piecePortion) return { portion: piecePortion, resolvedUnit: "piece" };
  const fallbackServing = selectDefaultServingPortion(measurements);
  if (!fallbackServing) return { portion: null };
  return buildServingResult({ servingPortion: fallbackServing });
};

const resolveDefaultPortion = ({
  measurements,
  inferredUnit,
}: {
  measurements: readonly FoodMeasurement[];
  inferredUnit?: VoiceMealUnit;
}): { portion: FoodMeasurement | null; resolvedUnit?: VoiceMealUnit } => {
  if (!inferredUnit) return { portion: null };
  if (inferredUnit === "piece") return resolvePieceDefaultPortion({ measurements });
  if (inferredUnit === "gram") return { portion: null };
  const servingPortion = selectDefaultServingPortion(measurements);
  if (!servingPortion) return { portion: null };
  return buildServingResult({ servingPortion });
};

const shouldReplaceBestMatch = ({
  score,
  best,
}: {
  score: number;
  best: { measurement: FoodMeasurement; score: number } | null;
}): boolean => {
  if (score < 30) return false;
  if (!best) return true;
  return score > best.score;
};

const findBestMeasurementMatch = ({
  measurements,
  extracted,
  hints,
}: {
  measurements: readonly FoodMeasurement[];
  extracted: ExtractedQuantity;
  hints: NormalizedPortionHints;
}): { measurement: FoodMeasurement; score: number } | null => {
  let best: { measurement: FoodMeasurement; score: number } | null = null;
  for (const measurement of measurements) {
    const score = scoreMeasurementMatch({ measurement, extracted, hints });
    if (shouldReplaceBestMatch({ score, best })) best = { measurement, score };
  }
  return best;
};
export const matchFoodPortion = (
  food: FoodItem | null,
  extracted: ExtractedQuantity,
  inferredUnit?: VoiceMealUnit,
): { portion: FoodMeasurement | null; resolvedUnit?: VoiceMealUnit } => {
  const measurements = food?.measurements;
  if (!measurements || measurements.length === 0) return { portion: null };
  if (!hasPortionSignals({ extracted })) {
    return resolveDefaultPortion({ measurements, inferredUnit });
  }
  const hints = buildPortionHints({ extracted });
  const best = findBestMeasurementMatch({ measurements, extracted, hints });
  if (!best) return { portion: null };
  return {
    portion: best.measurement,
    resolvedUnit:
      MEASUREMENT_TYPE_TO_VOICE_UNIT[best.measurement.type.toLowerCase()],
  };
};