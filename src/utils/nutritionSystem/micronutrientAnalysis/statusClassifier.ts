import type {
  MicronutrientSeverityStatus,
  MicronutrientTarget,
  MicronutrientUlScope,
} from "@/src/types/nutritionSystem";
import { MICRONUTRIENT_SCIENTIFIC_SPECS } from "../micronutrientsModel";

export interface StatusClassificationInput {
  target: MicronutrientTarget;
  evaluatedIntake: number | null;
  evaluatedSupplemental: number;
  evaluatedPreformedRetinol: number | null;
  isIodineSparse: boolean;
}

export interface StatusClassificationResult {
  status: MicronutrientSeverityStatus;
  guidanceKey: string | null;
}

export interface StatusThreshold {
  readonly status: MicronutrientSeverityStatus;
  readonly guidanceKey: string;
  readonly matches: (value: number) => boolean;
}

const GUIDANCE_PREFIX = "nutritionSystem.micros.hub.guidance.";

const buildUpperRiskThresholds = (
  ulScope: MicronutrientUlScope,
  ul: number,
  adjustedTarget: number,
): readonly StatusThreshold[] => {
  switch (ulScope) {
    case "cdrr": {
      const upperAllow = Math.max(ul, adjustedTarget);
      return [
        {
          status: "critical_high",
          guidanceKey: `${GUIDANCE_PREFIX}sodiumCriticalHigh`,
          matches: (v) => v >= 3400,
        },
        {
          status: "attention_high",
          guidanceKey: `${GUIDANCE_PREFIX}sodiumAttentionHigh`,
          matches: (v) => v > upperAllow,
        },
      ];
    }
    case "supplement_or_fortified":
      return [
        {
          status: "critical_high",
          guidanceKey: `${GUIDANCE_PREFIX}supplementCriticalHigh`,
          matches: (v) => v > ul,
        },
        {
          status: "attention_high",
          guidanceKey: `${GUIDANCE_PREFIX}supplementAttentionHigh`,
          matches: (v) => v >= ul * 0.8,
        },
      ];
    case "preformed_retinol":
      return [
        {
          status: "critical_high",
          guidanceKey: `${GUIDANCE_PREFIX}vitACriticalHigh`,
          matches: (v) => v > ul * 1.25,
        },
        {
          status: "attention_high",
          guidanceKey: `${GUIDANCE_PREFIX}vitAAttentionHigh`,
          matches: (v) => v >= ul,
        },
      ];
    case "total":
    default:
      return [
        {
          status: "critical_high",
          guidanceKey: `${GUIDANCE_PREFIX}totalUlCriticalHigh`,
          matches: (v) => v > ul,
        },
        {
          status: "attention_high",
          guidanceKey: `${GUIDANCE_PREFIX}totalUlAttentionHigh`,
          matches: (v) => v >= ul * 0.85,
        },
      ];
  }
};

const selectUpperMetric = (
  ulScope: MicronutrientUlScope,
  input: StatusClassificationInput,
): number => {
  if (ulScope === "supplement_or_fortified") {
    return input.evaluatedSupplemental;
  }
  if (ulScope === "preformed_retinol") {
    return input.evaluatedPreformedRetinol ?? (input.evaluatedIntake as number);
  }
  return input.evaluatedIntake as number;
};

const buildLowerBoundThresholds = (
  targetId: string,
  ear: number | null,
  personalized: number,
): readonly StatusThreshold[] => {
  if (ear !== null && ear > 0) {
    return [
      {
        status: "critical_low",
        guidanceKey: `${GUIDANCE_PREFIX}criticalLow`,
        matches: (v) => v < ear * 0.7 || v < personalized * 0.45,
      },
      {
        status: "attention_low",
        guidanceKey: `${GUIDANCE_PREFIX}attentionLow`,
        matches: (v) => v < ear || v < personalized * 0.85,
      },
    ];
  }
  if (targetId === "sodium") {
    return [
      {
        status: "attention_low",
        guidanceKey: `${GUIDANCE_PREFIX}sodiumSweatLow`,
        matches: (v) => v < 500 && personalized >= 1750,
      },
    ];
  }
  return [
    {
      status: "critical_low",
      guidanceKey: `${GUIDANCE_PREFIX}criticalLow`,
      matches: (v) => v < personalized * 0.35,
    },
    {
      status: "attention_low",
      guidanceKey: `${GUIDANCE_PREFIX}attentionLow`,
      matches: (v) => v < personalized * 0.7,
    },
  ];
};

const findFirstMatchingThreshold = (
  thresholds: readonly StatusThreshold[],
  value: number,
): StatusClassificationResult | null => {
  const hit = thresholds.find((band) => band.matches(value));
  return hit ? { status: hit.status, guidanceKey: hit.guidanceKey } : null;
};

const resolveUpperRiskHit = (
  input: StatusClassificationInput,
): StatusClassificationResult | null => {
  const { target } = input;
  if (target.ul === null || target.ul <= 0) return null;
  const spec = MICRONUTRIENT_SCIENTIFIC_SPECS[target.id];
  const ulScope = target.ulScope ?? spec?.ulScope ?? "total";
  const thresholds = buildUpperRiskThresholds(
    ulScope,
    target.ul,
    target.adjustedTarget,
  );
  return findFirstMatchingThreshold(
    thresholds,
    selectUpperMetric(ulScope, input),
  );
};

const resolveLowerRiskHit = (
  input: StatusClassificationInput,
  evaluatedIntake: number,
): StatusClassificationResult | null => {
  const { target } = input;
  const personalized = Math.max(0.01, target.adjustedTarget);
  const thresholds = buildLowerBoundThresholds(
    target.id,
    target.ear ?? null,
    personalized,
  );
  return findFirstMatchingThreshold(thresholds, evaluatedIntake);
};

export const classifyStatus = (
  input: StatusClassificationInput,
): StatusClassificationResult => {
  const { evaluatedIntake, isIodineSparse } = input;
  if (evaluatedIntake === null || !Number.isFinite(evaluatedIntake)) {
    return { status: "no_data", guidanceKey: null };
  }

  const upperHit = resolveUpperRiskHit(input);
  if (upperHit) return upperHit;

  if (isIodineSparse) {
    return {
      status: "attention_low",
      guidanceKey: `${GUIDANCE_PREFIX}iodineSparse`,
    };
  }

  const lowerHit = resolveLowerRiskHit(input, evaluatedIntake);
  if (lowerHit) return lowerHit;

  return {
    status: "optimal",
    guidanceKey: `${GUIDANCE_PREFIX}optimal`,
  };
};
