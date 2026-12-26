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
export const calculateNavyBodyFatPct = (
  sex: CorePhysiologyProfile["sex"],
  heightCm: number,
  averages: CircumferenceAverages,
): number | null => {
  if (!Number.isFinite(heightCm) || heightCm <= 0) return null;
  const { neckCm, waistCm, hipCm } = averages;
  if (neckCm === null || waistCm === null) return null;

  if (sex === "male") {
    const diff = waistCm - neckCm;
    if (diff <= 0) return null;
    const denominator =
      1.0324 - 0.19077 * Math.log10(diff) + 0.15456 * Math.log10(heightCm);
    if (denominator <= 0) return null;
    const bf = 495 / denominator - 450;
    return Number.isFinite(bf) ? roundTo(clamp(bf, 3, 65), 1) : null;
  }

  if (hipCm === null) return null;
  const sumDiff = waistCm + hipCm - neckCm;
  if (sumDiff <= 0) return null;
  const denominator =
    1.29579 - 0.35004 * Math.log10(sumDiff) + 0.221 * Math.log10(heightCm);
  if (denominator <= 0) return null;
  const bf = 495 / denominator - 450;
  return Number.isFinite(bf) ? roundTo(clamp(bf, 8, 65), 1) : null;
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

export const evaluateMedicalRiskContext = (
  profile: Pick<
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
  >,
): {
  medicalConsultationRequired: boolean;
  medicalConsultationReasons: string[];
} => {
  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0
      ? profile.weightKg
      : 70;
  const safeHeightCm =
    Number.isFinite(profile.heightCm) && profile.heightCm > 0
      ? profile.heightCm
      : 170;
  const safeAge =
    Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  const heightM = safeHeightCm / 100;

  const medicalConsultationReasons: string[] = [];
  if (profile.physiologicalStatus !== "standard") {
    medicalConsultationReasons.push("physiological_status");
  }
  if ((profile.healthConditions ?? "").trim().length > 0) {
    medicalConsultationReasons.push("health_conditions");
  }
  const hasMedications = (profile.medications ?? "").trim().length > 0;
  if (hasMedications) {
    medicalConsultationReasons.push("medications");
  }
  if ((profile.labResults ?? "").trim().length > 0) {
    medicalConsultationReasons.push("lab_results");
  }
  const bmi = safeWeightKg / (heightM * heightM);
  if (bmi < 16 || bmi >= 35) {
    medicalConsultationReasons.push("extreme_bmi");
  }
  if (safeAge < 18) {
    medicalConsultationReasons.push("under_18");
  }

  const hasSpecialMedicalCondition =
    profile.physiologicalStatus === "medical_condition";
  const isCut = profile.goal === "cut";
  const isAggressiveCut = isCut && profile.goalPace === "aggressive";
  if (isAggressiveCut) {
    medicalConsultationReasons.push("aggressive_cut");
  }

  const isHighRiskPhysiology =
    safeAge < 18 ||
    profile.physiologicalStatus === "pregnant" ||
    profile.physiologicalStatus === "lactating" ||
    profile.physiologicalStatus === "postpartum" ||
    bmi < 16 ||
    bmi >= 35;

  let hasUnmappedOrAmbiguousMedicalText = false;
  let hasRecognizedMedicalSignal = false;
  const medicalEntries: readonly [
    "healthConditions" | "medications" | "labResults",
    string | undefined,
  ][] = [
    ["healthConditions", profile.healthConditions],
    ["medications", profile.medications],
    ["labResults", profile.labResults],
  ];
  for (const [field, rawText] of medicalEntries) {
    if (!rawText || !rawText.trim()) continue;
    const parsed = parseNutritionText(rawText, { field });
    if (
      parsed.fallbackUsed ||
      parsed.hasAmbiguousCues ||
      parsed.conflicts.some((c) => c.precedence === "P1") ||
      parsed.signals.some((s) => s.code === "unmapped_medical_context")
    ) {
      hasUnmappedOrAmbiguousMedicalText = true;
    }
    if (
      parsed.signals.some(
        (s) =>
          s.category !== "unclassified_context" &&
          s.active &&
          s.polarity !== "uncertain",
      )
    ) {
      hasRecognizedMedicalSignal = true;
    }
  }
  if (hasUnmappedOrAmbiguousMedicalText) {
    medicalConsultationReasons.push("unmapped_medical_context");
  }

  const hasRelevantRiskContext =
    isHighRiskPhysiology ||
    hasSpecialMedicalCondition ||
    isAggressiveCut ||
    hasMedications ||
    hasUnmappedOrAmbiguousMedicalText ||
    (isCut && (medicalConsultationReasons.length > 0 || hasRecognizedMedicalSignal));

  return {
    medicalConsultationRequired: hasRelevantRiskContext,
    medicalConsultationReasons: hasRelevantRiskContext
      ? medicalConsultationReasons
      : [],
  };
};

export const computeBodyComposition = (
  profile: CorePhysiologyProfile,
): BodyCompositionResult => {
  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0
      ? profile.weightKg
      : 70;
  const safeHeightCm =
    Number.isFinite(profile.heightCm) && profile.heightCm > 0
      ? profile.heightCm
      : 170;
  const safeAge =
    Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;

  const circumferenceAverages = computeCircumferenceAverages(profile);
  const navyBodyFatPct = calculateNavyBodyFatPct(
    profile.sex,
    safeHeightCm,
    circumferenceAverages,
  );

  let effectiveBodyFatPct: number;
  let bodyFatSource: BodyCompositionResult["bodyFatSource"];

  if (
    profile.bodyFatMethod === "direct" &&
    typeof profile.directBodyFatPct === "number" &&
    Number.isFinite(profile.directBodyFatPct) &&
    profile.directBodyFatPct >= 3 &&
    profile.directBodyFatPct <= 65
  ) {
    effectiveBodyFatPct = roundTo(profile.directBodyFatPct, 1);
    bodyFatSource = "direct";
  } else if (navyBodyFatPct !== null) {
    effectiveBodyFatPct = navyBodyFatPct;
    bodyFatSource = "navy_circumference";
  } else {
    effectiveBodyFatPct = estimateFallbackBodyFatPct(
      profile.sex,
      safeAge,
      safeHeightCm,
      safeWeightKg,
    );
    bodyFatSource = "estimated_fallback";
  }

  const fmKg = roundTo(safeWeightKg * (effectiveBodyFatPct / 100), 1);
  const lbmKg = roundTo(Math.max(20, safeWeightKg - fmKg), 1);
  const waistToHeightRatio =
    circumferenceAverages.waistCm !== null
      ? roundTo(circumferenceAverages.waistCm / safeHeightCm, 2)
      : null;

  const heightM = safeHeightCm / 100;
  const ffmi = lbmKg / (heightM * heightM);
  const highMuscleMassDetected =
    profile.highMuscleMassAthlete ||
    (profile.sex === "male" ? ffmi >= 22.5 : ffmi >= 19.5);

  const highBodyFatDetected =
    profile.sex === "male"
      ? effectiveBodyFatPct >= 25
      : effectiveBodyFatPct >= 32;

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
    highMuscleMassDetected,
    highBodyFatDetected,
    medicalConsultationRequired,
    medicalConsultationReasons,
    accuracyLimitNoticeKey: "nutritionSystem.body.accuracyNotice",
  };
};
