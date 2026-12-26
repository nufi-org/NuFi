import type { VoiceMealUnit } from "../schemas/contracts";
import {
  COUNTABLE_HINT_TOKENS,
  SIZE_MODIFIERS,
  UNIT_KEYWORDS,
  WEIGHT_HINT_TOKENS,
} from "../tables/lexicons";
import {
  MASS_PLURAL_AR_EXCEPTIONS,
  MASS_PLURAL_EN_EXCEPTIONS,
  MEASUREMENT_TYPE_TO_VOICE_UNIT,
} from "../tables/quantityRegistry";
import { normalizeForMatch } from "./normalizeAndSegment";

export const isPluralCountableNormalizedToken = (token: string): boolean => {
  if (!token || token.length < 3) return false;
  if (
    WEIGHT_HINT_TOKENS.has(token) ||
    token in UNIT_KEYWORDS ||
    token in SIZE_MODIFIERS ||
    MASS_PLURAL_AR_EXCEPTIONS.has(token) ||
    MASS_PLURAL_EN_EXCEPTIONS.has(token)
  ) {
    return false;
  }

  if (COUNTABLE_HINT_TOKENS.has(token) && (token.endsWith("ات") || token.endsWith("s"))) {
    return true;
  }

  if (/[\u0600-\u06FF]/.test(token)) {
    if (token.length >= 5 && token.endsWith("ات")) {
      const bareStem = token.slice(0, -2);
      const femStem = `${bareStem}ه`;
      const femStemTa = `${bareStem}ة`;
      if (WEIGHT_HINT_TOKENS.has(bareStem) || WEIGHT_HINT_TOKENS.has(femStem)) {
        return false;
      }
      if (
        COUNTABLE_HINT_TOKENS.has(bareStem) ||
        COUNTABLE_HINT_TOKENS.has(femStem) ||
        COUNTABLE_HINT_TOKENS.has(femStemTa)
      ) {
        return true;
      }
      return true;
    }
    return false;
  }

  if (token.length >= 4 && token.endsWith("ies")) {
    const singular = `${token.slice(0, -3)}y`;
    return !WEIGHT_HINT_TOKENS.has(singular);
  }
  if (token.length >= 4 && token.endsWith("es") && !token.endsWith("ss")) {
    const singularEs = token.slice(0, -2);
    const singularS = token.slice(0, -1);
    return !WEIGHT_HINT_TOKENS.has(singularEs) && !WEIGHT_HINT_TOKENS.has(singularS);
  }
  if (
    token.length >= 4 &&
    token.endsWith("s") &&
    !token.endsWith("ss") &&
    !token.endsWith("us") &&
    !token.endsWith("is")
  ) {
    const singular = token.slice(0, -1);
    return !WEIGHT_HINT_TOKENS.has(singular);
  }
  return false;
};

export const isPluralCountableToken = (rawToken: string): boolean =>
  isPluralCountableNormalizedToken(normalizeForMatch(rawToken));

export const mapMeasurementTypeToVoiceUnit = (
  measurementType?: string,
): VoiceMealUnit => {
  if (!measurementType) return "serving";
  return (
    MEASUREMENT_TYPE_TO_VOICE_UNIT[measurementType.toLowerCase()] ?? "serving"
  );
};
