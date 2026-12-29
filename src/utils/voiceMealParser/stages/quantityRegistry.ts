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

interface TokenParams {
  token: string;
}

const ARABIC_PLURAL_SUFFIX = "ات";

const isExcludedPluralToken = ({ token }: TokenParams): boolean => {
  if (WEIGHT_HINT_TOKENS.has(token)) return true;
  if (token in UNIT_KEYWORDS) return true;
  if (token in SIZE_MODIFIERS) return true;
  if (MASS_PLURAL_AR_EXCEPTIONS.has(token)) return true;
  return MASS_PLURAL_EN_EXCEPTIONS.has(token);
};

const hasPluralSuffix = ({ token }: TokenParams): boolean =>
  token.endsWith(ARABIC_PLURAL_SUFFIX) || token.endsWith("s");

const isCountableHintPlural = ({ token }: TokenParams): boolean =>
  COUNTABLE_HINT_TOKENS.has(token) && hasPluralSuffix({ token });

const hasArabicScript = ({ token }: TokenParams): boolean =>
  /[\u0600-\u06FF]/.test(token);

const isArabicPluralToken = ({ token }: TokenParams): boolean => {
  if (token.length < 5) return false;
  if (!token.endsWith(ARABIC_PLURAL_SUFFIX)) return false;
  const bareStem = token.slice(0, -2);
  if (WEIGHT_HINT_TOKENS.has(bareStem)) return false;
  return !WEIGHT_HINT_TOKENS.has(`${bareStem}ه`);
};

const isDoubleS = ({ token }: TokenParams): boolean => token.endsWith("ss");

const isEsPlural = ({ token }: TokenParams): boolean => {
  if (token.length < 4) return false;
  if (!token.endsWith("es")) return false;
  return !isDoubleS({ token });
};

const isSimpleSPlural = ({ token }: TokenParams): boolean => {
  if (token.length < 4) return false;
  if (!token.endsWith("s")) return false;
  if (isDoubleS({ token })) return false;
  if (token.endsWith("us")) return false;
  return !token.endsWith("is");
};

const hasWeightSingularForEs = ({ token }: TokenParams): boolean => {
  if (WEIGHT_HINT_TOKENS.has(token.slice(0, -2))) return true;
  return WEIGHT_HINT_TOKENS.has(token.slice(0, -1));
};

const isEnglishPluralCountable = ({ token }: TokenParams): boolean => {
  if (token.endsWith("ies")) {
    return !WEIGHT_HINT_TOKENS.has(`${token.slice(0, -3)}y`);
  }
  if (isEsPlural({ token })) {
    return !hasWeightSingularForEs({ token });
  }
  if (isSimpleSPlural({ token })) {
    return !WEIGHT_HINT_TOKENS.has(token.slice(0, -1));
  }
  return false;
};

export const isPluralCountableNormalizedToken = (token: string): boolean => {
  if (!token || token.length < 3) return false;
  if (isExcludedPluralToken({ token })) return false;
  if (isCountableHintPlural({ token })) return true;
  if (hasArabicScript({ token })) return isArabicPluralToken({ token });
  if (token.length < 4) return false;
  return isEnglishPluralCountable({ token });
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
