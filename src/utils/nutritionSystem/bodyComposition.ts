import type {
  BodyCompositionResult,
  CircumferenceAverages,
  CircumferenceSiteReadings,
  CorePhysiologyProfile,
} from "@/src/types/nutritionSystem";
import { parseNutritionText } from "./semanticParser";

const roundTo = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const averageSiteReadings = (
  readings:
    | CircumferenceSiteReadings
    | readonly (number | null)[]
    | number
    | null
    | undefined,
): number | null => {
  if (typeof readings === "number") {
    return Number.isFinite(readings) && readings > 0
      ? roundTo(readings, 2)
      : null;
  }
  if (!Array.isArray(readings)) return null;
  const valid = readings.filter(
    (value): value is number =>
      typeof value === "number" && Number.isFinite(value) && value > 0,
  );
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, val) => acc + val, 0);
  return roundTo(sum / valid.length, 2);
};

export const computeCircumferenceAverages = (
  profile: CorePhysiologyProfile,
): CircumferenceAverages => ({
  neckCm: averageSiteReadings(profile.circumferences.neck),
  waistCm: averageSiteReadings(profile.circumferences.waist),
  hipCm: averageSiteReadings(profile.circumferences.hip),
  chestCm: averageSiteReadings(profile.circumferences.chest),
  thighCm: averageSiteReadings(profile.circumferences.thigh),
});

/**
 * US Navy body fat equation using morning circumferences in cm:
 * - Men: neck + waist only (chest & thigh are optional shape tracking and excluded)
 * - Women: neck + waist + hip (chest & thigh are optional shape tracking and excluded)
 */
function finalizeNavyBodyFat(params: { denominator: number; minPct: number }): number | null {
  if (params.denominator <= 0) return null;
  const bf = 495 / params.denominator - 450;
  return Number.isFinite(bf) ? roundTo(clamp(bf, params.minPct, 65), 1) : null;
}

function calculateMaleNavyBodyFat(params: {
  heightCm: number;
  neckCm: number;
  waistCm: number;
}): number | null {
  const diff = params.waistCm - params.neckCm;
  if (diff <= 0) return null;
  const denominator = 1.0324 - 0.19077 * Math.log10(diff) + 0.15456 * Math.log10(params.heightCm);
  return finalizeNavyBodyFat({ denominator, minPct: 3 });
}

function calculateFemaleNavyBodyFat(params: {
  heightCm: number;
  neckCm: number;
  waistCm: number;
  hipCm: number | null;
}): number | null {
  if (params.hipCm === null) return null;
  const sumDiff = params.waistCm + params.hipCm - params.neckCm;
  if (sumDiff <= 0) return null;
  const denominator = 1.29579 - 0.35004 * Math.log10(sumDiff) + 0.221 * Math.log10(params.heightCm);
  return finalizeNavyBodyFat({ denominator, minPct: 8 });
}

export const calculateNavyBodyFatPct = (
  sex: CorePhysiologyProfile["sex"],
  heightCm: number,
  averages: CircumferenceAverages,
): number | null => {
  if (!Number.isFinite(heightCm) || heightCm <= 0) return null;
  const { neckCm, waistCm, hipCm } = averages;
  if (neckCm === null || waistCm === null) return null;
  if (sex === "male") return calculateMaleNavyBodyFat({ heightCm, neckCm, waistCm });
  return calculateFemaleNavyBodyFat({ heightCm, neckCm, waistCm, hipCm });
};

/**
 * Deurenberg BMI-based fallback estimate when neither direct BF% nor Navy
 * circumferences are provided yet.
 */
export const estimateFallbackBodyFatPct = (
  sex: CorePhysiologyProfile["sex"],
  age: number,
  heightCm: number,
  weightKg: number,
): number => {
  const heightM = Math.max(0.5, heightCm / 100);
  const bmi = weightKg / (heightM * heightM);
  const sexFactor = sex === "male" ? 1 : 0;
  const raw = 1.2 * bmi + 0.23 * age - 10.8 * sexFactor - 5.4;
  return roundTo(clamp(raw, sex === "male" ? 5 : 10, 60), 1);
};

const isPositiveFiniteNumber = (value: number): boolean =>
  Number.isFinite(value) && value > 0;

const resolvePositiveMetric = ({
  value,
  fallback,
}: {
  value: number;
  fallback: number;
}): number => {
  if (!isPositiveFiniteNumber(value)) return fallback;
  return value;
};

const sanitizeMedicalText = (value?: string | null): string =>
  (value ?? "").trim();

const hasNonEmptyMedicalText = (value?: string | null): boolean =>
  sanitizeMedicalText(value).length > 0;

type MedicalProfile = Pick<
  CorePhysiologyProfile,
  | "age"
  | "heightCm"
  | "weightKg"
  | "goal"
  | "goalPace"
  | "physiologicalStatus"
  | "healthConditions"
  | "medications"
  | "labResults"
>;

const buildBaseMedicalReasons = ({
  profile,
  safeAge,
  bmi,
}: {
  profile: MedicalProfile;
  safeAge: number;
  bmi: number;
}): string[] => {
  const reasons: string[] = [];
  if (profile.physiologicalStatus !== "standard") {
    reasons.push("physiological_status");
  }
  if (hasNonEmptyMedicalText(profile.healthConditions)) {
    reasons.push("health_conditions");
  }
  if (hasNonEmptyMedicalText(profile.medications)) reasons.push("medications");
  if (hasNonEmptyMedicalText(profile.labResults)) reasons.push("lab_results");
  if (bmi < 16 || bmi >= 35) reasons.push("extreme_bmi");
  if (safeAge < 18) reasons.push("under_18");
  return reasons;
};

const isHighRiskPhysiology = ({
  profile,
  safeAge,
  bmi,
}: {
  profile: MedicalProfile;
  safeAge: number;
  bmi: number;
}): boolean => {
  if (safeAge < 18) return true;
  if (bmi < 16) return true;
  if (bmi >= 35) return true;
  if (profile.physiologicalStatus === "pregnant") return true;
  if (profile.physiologicalStatus === "lactating") return true;
  return profile.physiologicalStatus === "postpartum";
};

const isParsedMedicalTextAmbiguous = ({
  parsed,
}: {
  parsed: ReturnType<typeof parseNutritionText>;
}): boolean => {
  if (parsed.fallbackUsed) return true;
  if (parsed.hasAmbiguousCues) return true;
  if (parsed.conflicts.some((c) => c.precedence === "P1")) return true;
  return parsed.signals.some((s) => s.code === "unmapped_medical_context");
};

const hasRecognizedMedicalSignal = ({
  parsed,
}: {
  parsed: ReturnType<typeof parseNutritionText>;
}): boolean =>
  parsed.signals.some(
    (s) =>
      s.category !== "unclassified_context" &&
      s.active &&
      s.polarity !== "uncertain",
  );

const scanMedicalTextSignals = ({
  profile,
}: {
  profile: MedicalProfile;
}): {
  hasUnmappedOrAmbiguousMedicalText: boolean;
  hasRecognizedMedicalSignal: boolean;
} => {
  let hasUnmappedOrAmbiguousMedicalText = false;
  let hasRecognizedSignal = false;
  const medicalEntries: readonly [
    "healthConditions" | "medications" | "labResults",
    string | undefined,
  ][] = [
    ["healthConditions", profile.healthConditions],
    ["medications", profile.medications],
    ["labResults", profile.labResults],
  ];
  for (const [field, rawText] of medicalEntries) {
    if (!hasNonEmptyMedicalText(rawText)) continue;
    const parsed = parseNutritionText(rawText as string, { field });
    if (isParsedMedicalTextAmbiguous({ parsed })) {
      hasUnmappedOrAmbiguousMedicalText = true;
    }
    if (hasRecognizedMedicalSignal({ parsed })) {
      hasRecognizedSignal = true;
    }
  }
  return {
    hasUnmappedOrAmbiguousMedicalText,
    hasRecognizedMedicalSignal: hasRecognizedSignal,
  };
};

const isAggressiveCutGoal = ({ profile }: { profile: MedicalProfile }): boolean => {
  if (profile.goal !== "cut") return false;
  return profile.goalPace === "aggressive";
};

const requiresMedicalConsultation = ({
  highRisk,
  hasSpecialMedicalCondition,
  isAggressiveCut,
  hasMedications,
  hasUnmappedOrAmbiguousMedicalText,
  isCut,
  reasonsCount,
  hasRecognizedMedicalSignal,
}: {
  highRisk: boolean;
  hasSpecialMedicalCondition: boolean;
  isAggressiveCut: boolean;
  hasMedications: boolean;
  hasUnmappedOrAmbiguousMedicalText: boolean;
  isCut: boolean;
  reasonsCount: number;
  hasRecognizedMedicalSignal: boolean;
}): boolean => {
  if (highRisk) return true;
  if (hasSpecialMedicalCondition) return true;
  if (isAggressiveCut) return true;
  if (hasMedications) return true;
  if (hasUnmappedOrAmbiguousMedicalText) return true;
  if (!isCut) return false;
  if (reasonsCount > 0) return true;
  return hasRecognizedMedicalSignal;
};

export const evaluateMedicalRiskContext = (
  profile: MedicalProfile,
): {
  medicalConsultationRequired: boolean;
  medicalConsultationReasons: string[];
} => {
  const safeWeightKg = resolvePositiveMetric({ value: profile.weightKg, fallback: 70 });
  const safeHeightCm = resolvePositiveMetric({ value: profile.heightCm, fallback: 170 });
  const safeAge = resolvePositiveMetric({ value: profile.age, fallback: 28 });
  const heightM = safeHeightCm / 100;
  const bmi = safeWeightKg / (heightM * heightM);
  const medicalConsultationReasons = buildBaseMedicalReasons({
    profile,
    safeAge,
    bmi,
  });

  const hasSpecialMedicalCondition =
    profile.physiologicalStatus === "medical_condition";
  const isCut = profile.goal === "cut";
  const isAggressiveCut = isAggressiveCutGoal({ profile });
  if (isAggressiveCut) {
    medicalConsultationReasons.push("aggressive_cut");
  }

  const signals = scanMedicalTextSignals({ profile });
  if (signals.hasUnmappedOrAmbiguousMedicalText) {
    medicalConsultationReasons.push("unmapped_medical_context");
  }

  const highRisk = isHighRiskPhysiology({ profile, safeAge, bmi });
  const hasRelevantRiskContext = requiresMedicalConsultation({
    highRisk,
    hasSpecialMedicalCondition,
    isAggressiveCut,
    hasMedications: hasNonEmptyMedicalText(profile.medications),
    hasUnmappedOrAmbiguousMedicalText: signals.hasUnmappedOrAmbiguousMedicalText,
    isCut,
    reasonsCount: medicalConsultationReasons.length,
    hasRecognizedMedicalSignal: signals.hasRecognizedMedicalSignal,
  });

  return {
    medicalConsultationRequired: hasRelevantRiskContext,
    medicalConsultationReasons: hasRelevantRiskContext
      ? medicalConsultationReasons
      : [],
  };
};
const getValidDirectBodyFat = ({
  profile,
}: {
  profile: CorePhysiologyProfile;
}): number | null => {
  if (profile.bodyFatMethod !== "direct") return null;
  if (typeof profile.directBodyFatPct !== "number") return null;
  if (!Number.isFinite(profile.directBodyFatPct)) return null;
  if (profile.directBodyFatPct < 3) return null;
  if (profile.directBodyFatPct > 65) return null;
  return profile.directBodyFatPct;
};

const resolveBodyFatComposition = ({
  profile,
  navyBodyFatPct,
  safeAge,
  safeHeightCm,
  safeWeightKg,
}: {
  profile: CorePhysiologyProfile;
  navyBodyFatPct: number | null;
  safeAge: number;
  safeHeightCm: number;
  safeWeightKg: number;
}): {
  effectiveBodyFatPct: number;
  bodyFatSource: BodyCompositionResult["bodyFatSource"];
} => {
  const directBodyFatPct = getValidDirectBodyFat({ profile });
  if (directBodyFatPct !== null) {
    return {
      effectiveBodyFatPct: roundTo(directBodyFatPct, 1),
      bodyFatSource: "direct",
    };
  }
  if (navyBodyFatPct !== null) {
    return {
      effectiveBodyFatPct: navyBodyFatPct,
      bodyFatSource: "navy_circumference",
    };
  }
  return {
    effectiveBodyFatPct: estimateFallbackBodyFatPct(
      profile.sex,
      safeAge,
      safeHeightCm,
      safeWeightKg,
    ),
    bodyFatSource: "estimated_fallback",
  };
};

const isHighMuscleMassDetected = ({
  profile,
  ffmi,
}: {
  profile: CorePhysiologyProfile;
  ffmi: number;
}): boolean => {
  if (profile.highMuscleMassAthlete) return true;
  if (profile.sex === "male") return ffmi >= 22.5;
  return ffmi >= 19.5;
};

const isHighBodyFatDetected = ({
  profile,
  effectiveBodyFatPct,
}: {
  profile: CorePhysiologyProfile;
  effectiveBodyFatPct: number;
}): boolean => {
  if (profile.sex === "male") return effectiveBodyFatPct >= 25;
  return effectiveBodyFatPct >= 32;
};

export const computeBodyComposition = (
  profile: CorePhysiologyProfile,
): BodyCompositionResult => {
  const safeWeightKg = resolvePositiveMetric({ value: profile.weightKg, fallback: 70 });
  const safeHeightCm = resolvePositiveMetric({ value: profile.heightCm, fallback: 170 });
  const safeAge = resolvePositiveMetric({ value: profile.age, fallback: 28 });
  const circumferenceAverages = computeCircumferenceAverages(profile);
  const navyBodyFatPct = calculateNavyBodyFatPct(
    profile.sex,
    safeHeightCm,
    circumferenceAverages,
  );
  const { effectiveBodyFatPct, bodyFatSource } = resolveBodyFatComposition({
    profile,
    navyBodyFatPct,
    safeAge,
    safeHeightCm,
    safeWeightKg,
  });

  const fmKg = roundTo(safeWeightKg * (effectiveBodyFatPct / 100), 1);
  const lbmKg = roundTo(Math.max(20, safeWeightKg - fmKg), 1);
  const waistToHeightRatio = circumferenceAverages.waistCm !== null
    ? roundTo(circumferenceAverages.waistCm / safeHeightCm, 2)
    : null;

  const heightM = safeHeightCm / 100;
  const ffmi = lbmKg / (heightM * heightM);
  const { medicalConsultationRequired, medicalConsultationReasons } =
    evaluateMedicalRiskContext(profile);

  return {
    circumferenceAverages,
    navyBodyFatPct,
    effectiveBodyFatPct,
    bodyFatSource,
    lbmKg,
    fmKg,
    waistToHeightRatio,
    highMuscleMassDetected: isHighMuscleMassDetected({ profile, ffmi }),
    highBodyFatDetected: isHighBodyFatDetected({
      profile,
      effectiveBodyFatPct,
    }),
    medicalConsultationRequired,
    medicalConsultationReasons,
    accuracyLimitNoticeKey: "nutritionSystem.body.accuracyNotice",
  };
};