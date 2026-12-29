import type {
  DailyScenarioBadge,
  RecommendationActionItem,
  RecommendationCategory,
  RecommendationPriority,
  ScenarioTone,
} from "../types";
import {
  EMPTY_STAGE_PATCH,
  mergeStagePatches,
  type StageContext,
  type StagePatch,
} from "./mealAnalysisStage";

interface ClinicalRuleEntry {
  when: (ctx: StageContext) => boolean;
  build: (ctx: StageContext) => StagePatch;
}

const scenarioAndRec = (params: {
  scenario?: { id: string; tone: ScenarioTone; titleKey: string };
  rec?: {
    id: string;
    priority: RecommendationPriority;
    category: RecommendationCategory;
    titleKey: string;
    bodyKey: string;
    bodyParams?: Record<string, string | number>;
    actionKey: string;
    evidenceSource: string;
  };
}): StagePatch => {
  const activeScenarios: DailyScenarioBadge[] = params.scenario
    ? [
        {
          id: params.scenario.id,
          tone: params.scenario.tone,
          title: { key: params.scenario.titleKey },
        },
      ]
    : [];
  const recommendations: RecommendationActionItem[] = params.rec
    ? [
        {
          id: params.rec.id,
          priority: params.rec.priority,
          category: params.rec.category,
          title: { key: params.rec.titleKey },
          body: {
            key: params.rec.bodyKey,
            ...(params.rec.bodyParams ? { params: params.rec.bodyParams } : {}),
          },
          actionTip: { key: params.rec.actionKey },
          evidenceSource: params.rec.evidenceSource,
        },
      ]
    : [];
  return { activeScenarios, recommendations, suppressedCaveats: [] };
};

const hasFoodImpactKey = (ctx: StageContext, key: string): boolean =>
  ctx.foodImpacts.some((f) => f.personalImpact.key === key);

const buildPregnantPatch = (goal: string): StagePatch =>
  scenarioAndRec({
    scenario: {
      id: "physiological_pregnant",
      tone: "info",
      titleKey: "aiRecommendation.scenarios.pregnant",
    },
    rec: {
      id: "pregnancy_support",
      priority: goal === "cut" ? "high" : "medium",
      category: "clinical",
      titleKey: "aiRecommendation.recs.pregnantTitle",
      bodyKey:
        goal === "cut"
          ? "aiRecommendation.recs.pregnantNoDeficitBody"
          : "aiRecommendation.recs.pregnantBody",
      actionKey: "aiRecommendation.recs.pregnantAction",
      evidenceSource: "ACOG / IOM",
    },
  });

const buildLactatingPatch = (waterTargetMl: number): StagePatch =>
  scenarioAndRec({
    scenario: {
      id: "physiological_lactating",
      tone: "info",
      titleKey: "aiRecommendation.scenarios.lactating",
    },
    rec: {
      id: "lactation_support",
      priority: "medium",
      category: "clinical",
      titleKey: "aiRecommendation.recs.lactatingTitle",
      bodyKey: "aiRecommendation.recs.lactatingBody",
      bodyParams: { water: waterTargetMl },
      actionKey: "aiRecommendation.recs.lactatingAction",
      evidenceSource: "ACOG / CDC / IOM",
    },
  });

const buildPostpartumPatch = (goal: string): StagePatch =>
  scenarioAndRec({
    scenario: {
      id: "physiological_postpartum",
      tone: goal === "cut" ? "warning" : "info",
      titleKey: "aiRecommendation.scenarios.postpartum",
    },
    rec: {
      id: "postpartum_support",
      priority: goal === "cut" ? "high" : "medium",
      category: "clinical",
      titleKey: "aiRecommendation.recs.postpartumTitle",
      bodyKey: "aiRecommendation.recs.postpartumBody",
      actionKey: "aiRecommendation.recs.postpartumAction",
      evidenceSource: "ACOG",
    },
  });

const buildMenstrualPatch = (): StagePatch =>
  scenarioAndRec({
    scenario: {
      id: "menstrual_phase",
      tone: "info",
      titleKey: "aiRecommendation.scenarios.menstrualPhase",
    },
    rec: {
      id: "menstrual_iron_support",
      priority: "medium",
      category: "clinical",
      titleKey: "aiRecommendation.recs.menstrualTitle",
      bodyKey: "aiRecommendation.recs.menstrualBody",
      actionKey: "aiRecommendation.recs.menstrualAction",
      evidenceSource: "NIH / ACOG",
    },
  });

const buildLutealPatch = (): StagePatch =>
  scenarioAndRec({
    scenario: {
      id: "luteal_phase",
      tone: "info",
      titleKey: "aiRecommendation.scenarios.lutealPhase",
    },
    rec: {
      id: "luteal_cravings_support",
      priority: "info",
      category: "clinical",
      titleKey: "aiRecommendation.recs.lutealTitle",
      bodyKey: "aiRecommendation.recs.lutealBody",
      actionKey: "aiRecommendation.recs.lutealAction",
      evidenceSource: "ACOG",
    },
  });

const buildPhysiologicalOrCyclePatch = (ctx: StageContext): StagePatch => {
  const { physiologicalStatus, goal } = ctx.input.nutritionState.profile;
  if (physiologicalStatus === "pregnant") return buildPregnantPatch(goal);
  if (physiologicalStatus === "lactating") {
    return buildLactatingPatch(ctx.waterTargetMl);
  }
  if (physiologicalStatus === "postpartum") return buildPostpartumPatch(goal);
  if (ctx.input.menstrualPhase === "menstrual") return buildMenstrualPatch();
  if (ctx.input.menstrualPhase === "luteal") return buildLutealPatch();
  return EMPTY_STAGE_PATCH;
};

const buildAgeGroupPatch = (ctx: StageContext): StagePatch => {
  const { userAge, nutritionState } = ctx.input;
  if (userAge < 18) {
    const isCut = nutritionState.profile.goal === "cut";
    return scenarioAndRec({
      scenario: {
        id: "teen_growth",
        tone: isCut ? "critical" : "info",
        titleKey: "aiRecommendation.scenarios.teenGrowth",
      },
      rec: {
        id: "teen_growth_safety",
        priority: isCut ? "high" : "medium",
        category: "clinical",
        titleKey: "aiRecommendation.recs.teenSafetyTitle",
        bodyKey: "aiRecommendation.recs.teenSafetyBody",
        actionKey: "aiRecommendation.recs.teenSafetyAction",
        evidenceSource: "AAP / CDC",
      },
    });
  }
  if (userAge >= 65) {
    return scenarioAndRec({
      scenario: {
        id: "older_adult",
        tone: "info",
        titleKey: "aiRecommendation.scenarios.olderAdult",
      },
      rec: {
        id: "older_adult_aging_care",
        priority: "medium",
        category: "clinical",
        titleKey: "aiRecommendation.recs.olderAdultTitle",
        bodyKey: "aiRecommendation.recs.olderAdultBody",
        actionKey: "aiRecommendation.recs.olderAdultAction",
        evidenceSource: "NIA / NIH",
      },
    });
  }
  return EMPTY_STAGE_PATCH;
};

type ClinicalFlagKey = keyof StageContext["input"]["clinicalFlags"];

interface StandardPatchSpec {
  scenarioId: string;
  scenarioTitle: string;
  scenarioTone?: ScenarioTone;
  recId: string;
  recTitle: string;
  recPriority?: RecommendationPriority;
  recCategory?: RecommendationCategory;
  actionTitle?: string;
  bodyTitle?: string;
  bodyParams?: Record<string, string | number>;
  evidenceSource: string;
}

const buildStandardPatch = ({
  scenarioId,
  scenarioTitle,
  scenarioTone = "info",
  recId,
  recTitle,
  recPriority = "medium",
  recCategory = "clinical",
  actionTitle = recTitle,
  bodyTitle = recTitle,
  bodyParams,
  evidenceSource,
}: StandardPatchSpec): StagePatch =>
  scenarioAndRec({
    scenario: {
      id: scenarioId,
      tone: scenarioTone,
      titleKey: `aiRecommendation.scenarios.${scenarioTitle}`,
    },
    rec: {
      id: recId,
      priority: recPriority,
      category: recCategory,
      titleKey: `aiRecommendation.recs.${recTitle}Title`,
      bodyKey: `aiRecommendation.recs.${bodyTitle}Body`,
      ...(bodyParams ? { bodyParams } : {}),
      actionKey: `aiRecommendation.recs.${actionTitle}Action`,
      evidenceSource,
    },
  });

interface FlagRuleSpec {
  flag: ClinicalFlagKey;
  spec: StandardPatchSpec;
}

const SIMPLE_CLINICAL_RULES: readonly FlagRuleSpec[] = [
  { flag: "kidneyCaution", spec: { scenarioId: "clinical_kidney", scenarioTitle: "kidneyCaution", scenarioTone: "warning", recId: "clinical_kidney_guard", recTitle: "kidney", recPriority: "high", evidenceSource: "KDIGO" } },
  { flag: "thyroid", spec: { scenarioId: "clinical_thyroid", scenarioTitle: "thyroidTiming", recId: "thyroid_medication_timing", recTitle: "thyroid", evidenceSource: "Mayo Clinic" } },
  { flag: "glp1Medication", spec: { scenarioId: "clinical_glp1", scenarioTitle: "glp1Care", recId: "glp1_nutrition_care", recTitle: "glp1", recPriority: "high", evidenceSource: "Harvard Health / Cleveland Clinic" } },
  { flag: "warfarinOrAnticoagulant", spec: { scenarioId: "clinical_warfarin", scenarioTitle: "warfarinCare", scenarioTone: "warning", recId: "warfarin_vitamin_k_consistency", recTitle: "warfarin", recPriority: "high", evidenceSource: "NIH ODS / AHA" } },
  { flag: "anemiaOrLowIron", spec: { scenarioId: "clinical_anemia", scenarioTitle: "anemiaCare", recId: "anemia_iron_absorption", recTitle: "anemia", evidenceSource: "NIH ODS / WHO" } },
  { flag: "gout", spec: { scenarioId: "clinical_gout", scenarioTitle: "goutCare", scenarioTone: "warning", recId: "gout_prevention", recTitle: "gout", evidenceSource: "Mayo Clinic / Arthritis Foundation" } },
  { flag: "giRefluxOrIbs", spec: { scenarioId: "clinical_gi_reflux", scenarioTitle: "giRefluxCare", recId: "gi_reflux_ibs_timing", recTitle: "giReflux", evidenceSource: "NIDDK" } },
  { flag: "pcos", spec: { scenarioId: "clinical_pcos", scenarioTitle: "pcosCare", recId: "pcos_metabolic_balance", recTitle: "pcos", evidenceSource: "ACOG / Johns Hopkins" } },
  { flag: "dyslipidemia", spec: { scenarioId: "clinical_dyslipidemia", scenarioTitle: "dyslipidemiaCare", recId: "dyslipidemia_heart_habits", recTitle: "dyslipidemia", evidenceSource: "AHA" } },
  { flag: "fattyLiver", spec: { scenarioId: "clinical_fatty_liver", scenarioTitle: "fattyLiverCare", recId: "fatty_liver_care", recTitle: "fattyLiver", evidenceSource: "AASLD / NIDDK" } },
  { flag: "kidneyStones", spec: { scenarioId: "clinical_kidney_stones", scenarioTitle: "kidneyStonesCare", recId: "kidney_stones_prevention", recTitle: "kidneyStones", evidenceSource: "AUA / NIDDK" } },
  { flag: "lactoseIntolerance", spec: { scenarioId: "clinical_lactose", scenarioTitle: "lactoseCare", recId: "lactose_calcium_care", recTitle: "lactose", recPriority: "info", evidenceSource: "NIDDK" } },
  { flag: "osteoporosis", spec: { scenarioId: "clinical_osteoporosis", scenarioTitle: "osteoporosisCare", recId: "osteoporosis_bone_care", recTitle: "osteoporosis", evidenceSource: "NIH / BHOF" } },
  { flag: "migraine", spec: { scenarioId: "clinical_migraine", scenarioTitle: "migraineCare", recId: "migraine_trigger_care", recTitle: "migraine", evidenceSource: "American Migraine Foundation / Migraine Trust" } },
  { flag: "heartFailure", spec: { scenarioId: "clinical_heart_failure", scenarioTitle: "heartFailureCare", scenarioTone: "critical", recId: "heart_failure_care", recTitle: "heartFailure", recPriority: "high", evidenceSource: "AHA" } },
  { flag: "corticosteroids", spec: { scenarioId: "clinical_corticosteroids", scenarioTitle: "corticosteroidsCare", scenarioTone: "warning", recId: "corticosteroids_care", recTitle: "corticosteroids", recPriority: "high", evidenceSource: "NHS / Mayo Clinic" } },
  { flag: "ppiOrMetforminB12", spec: { scenarioId: "clinical_ppi_metformin_b12", scenarioTitle: "ppiMetforminB12Care", recId: "ppi_metformin_b12_care", recTitle: "ppiMetforminB12", evidenceSource: "FDA / NIH ODS" } },
  { flag: "antibiotics", spec: { scenarioId: "clinical_antibiotics", scenarioTitle: "antibioticsCare", scenarioTone: "warning", recId: "antibiotics_spacing", recTitle: "antibiotics", recPriority: "high", evidenceSource: "FDA / NIH" } },
];

const simpleRuleFor = (entry: FlagRuleSpec): ClinicalRuleEntry => ({
  when: (ctx) => ctx.input.clinicalFlags[entry.flag],
  build: () => buildStandardPatch(entry.spec),
});

const simpleRulesByFlags = (flags: readonly ClinicalFlagKey[]): ClinicalRuleEntry[] =>
  flags.map((flag) => {
    const entry = SIMPLE_CLINICAL_RULES.find((item) => item.flag === flag);
    if (!entry) throw new Error(`Unknown clinical rule flag: ${flag}`);
    return simpleRuleFor(entry);
  });

const buildPlantBasedRule = (): ClinicalRuleEntry => ({
  when: (ctx) => ctx.input.isPlantBased,
  build: () =>
    buildStandardPatch({
      scenarioId: "plant_based_diet",
      scenarioTitle: "plantBased",
      recId: "plant_based_checklist",
      recTitle: "plantBased",
      recCategory: "micronutrients",
      evidenceSource: "AND / NIH ODS",
    }),
});

const buildDiabetesRule = (): ClinicalRuleEntry => ({
  when: (ctx) => ctx.input.clinicalFlags.diabetesOrInsulinResistance,
  build: (ctx) =>
    buildStandardPatch({
      scenarioId: "clinical_diabetes",
      scenarioTitle: "diabetesControl",
      recId: "clinical_diabetes_guide",
      recTitle: "diabetes",
      recPriority:
        ctx.foodQualitySummary.freeSugarPctOfEnergy >= 8 ? "high" : "medium",
      bodyParams: { fiberTarget: ctx.targetsSnapshot.fiberTarget },
      evidenceSource: "ADA",
    }),
});

const buildHypertensionRule = (): ClinicalRuleEntry => ({
  when: (ctx) => ctx.input.clinicalFlags.hypertension,
  build: (ctx) =>
    scenarioAndRec({
      scenario: {
        id: "clinical_hypertension",
        tone: ctx.foodQualitySummary.sodiumMg > 1500 ? "warning" : "info",
        titleKey: "aiRecommendation.scenarios.hypertensionDash",
      },
    }),
});

const buildGrapefruitRule = (): ClinicalRuleEntry => ({
  when: (ctx) =>
    hasFoodImpactKey(ctx, "aiRecommendation.foodImpacts.grapefruitDrugCaution") ||
    ctx.input.clinicalFlags.grapefruitSensitiveMed,
  build: (ctx) =>
    hasFoodImpactKey(ctx, "aiRecommendation.foodImpacts.grapefruitDrugCaution")
      ? buildStandardPatch({
          scenarioId: "grapefruit_drug_alert",
          scenarioTitle: "grapefruitAlert",
          scenarioTone: "critical",
          recId: "grapefruit_drug_alert",
          recTitle: "grapefruitAlert",
          recPriority: "high",
          evidenceSource: "FDA",
        })
      : scenarioAndRec({
          rec: {
            id: "grapefruit_med_note",
            priority: "info",
            category: "clinical",
            titleKey: "aiRecommendation.recs.grapefruitNoteTitle",
            bodyKey: "aiRecommendation.recs.grapefruitNoteBody",
            actionKey: "aiRecommendation.recs.grapefruitNoteAction",
            evidenceSource: "FDA",
          },
        }),
});

const buildCeliacRule = (): ClinicalRuleEntry => ({
  when: (ctx) =>
    hasFoodImpactKey(ctx, "aiRecommendation.foodImpacts.celiacGlutenCaution") ||
    ctx.input.clinicalFlags.celiac,
  build: (ctx) =>
    hasFoodImpactKey(ctx, "aiRecommendation.foodImpacts.celiacGlutenCaution")
      ? buildStandardPatch({
          scenarioId: "clinical_celiac_alert",
          scenarioTitle: "celiacCare",
          scenarioTone: "critical",
          recId: "celiac_gluten_alert",
          recTitle: "celiacAlert",
          recPriority: "high",
          evidenceSource: "NIDDK / Celiac Disease Foundation",
        })
      : buildStandardPatch({
          scenarioId: "clinical_celiac",
          scenarioTitle: "celiacCare",
          recId: "celiac_gluten_free_care",
          recTitle: "celiac",
          evidenceSource: "NIDDK / Celiac Disease Foundation",
        }),
});

const buildGallbladderRule = (): ClinicalRuleEntry => ({
  when: (ctx) => ctx.input.clinicalFlags.gallbladderCare,
  build: (ctx) => {
    const { goal, goalPace } = ctx.input.nutritionState.profile;
    const isAggCut = goal === "cut" && goalPace === "aggressive";
    return buildStandardPatch({
      scenarioId: "clinical_gallbladder",
      scenarioTitle: "gallbladderCare",
      scenarioTone: isAggCut ? "warning" : "info",
      recId: "gallbladder_care",
      recTitle: "gallbladder",
      recPriority: isAggCut ? "high" : "medium",
      bodyTitle: isAggCut ? "gallbladderRapidCut" : "gallbladder",
      evidenceSource: "NIDDK / Mayo Clinic",
    });
  },
});

const buildRamadanRule = (): ClinicalRuleEntry => ({
  when: (ctx) => ctx.input.lifestyleFlags.ramadanFasting,
  build: () =>
    buildStandardPatch({
      scenarioId: "ramadan_fasting",
      scenarioTitle: "ramadanFasting",
      recId: "ramadan_fasting_guide",
      recTitle: "ramadan",
      recPriority: "high",
      recCategory: "timing",
      evidenceSource: "WHO EMRO",
    }),
});

const buildNightShiftRule = (): ClinicalRuleEntry => ({
  when: (ctx) => ctx.input.lifestyleFlags.nightShift,
  build: () =>
    buildStandardPatch({
      scenarioId: "night_shift_work",
      scenarioTitle: "nightShift",
      recId: "night_shift_nutrition",
      recTitle: "nightShift",
      recCategory: "timing",
      evidenceSource: "CDC / NIOSH",
    }),
});

const buildVitaminDRule = (): ClinicalRuleEntry => ({
  when: (ctx) =>
    ctx.input.nutritionState.profile.sunExposure === "minimal" ||
    ctx.input.clinicalFlags.vitaminDLow,
  build: (ctx) =>
    scenarioAndRec({
      rec: {
        id: "sun_vitamin_d",
        priority: ctx.input.clinicalFlags.vitaminDLow ? "medium" : "info",
        category: "micronutrients",
        titleKey: "aiRecommendation.recs.vitaminDTitle",
        bodyKey: "aiRecommendation.recs.vitaminDBody",
        actionKey: ctx.input.isVegan
          ? "aiRecommendation.recs.vitaminDPlantAction"
          : "aiRecommendation.recs.vitaminDAction",
        evidenceSource: "IOM / Endocrine",
      },
    }),
});

const CLINICAL_RULES: readonly ClinicalRuleEntry[] = [
  buildPlantBasedRule(),
  buildDiabetesRule(),
  buildHypertensionRule(),
  ...simpleRulesByFlags([
    "kidneyCaution",
    "thyroid",
    "glp1Medication",
    "warfarinOrAnticoagulant",
    "anemiaOrLowIron",
    "gout",
    "giRefluxOrIbs",
    "pcos",
    "dyslipidemia",
  ]),
  buildGrapefruitRule(),
  ...simpleRulesByFlags([
    "fattyLiver",
    "kidneyStones",
  ]),
  buildCeliacRule(),
  ...simpleRulesByFlags([
    "lactoseIntolerance",
    "osteoporosis",
    "migraine",
    "heartFailure",
  ]),
  buildGallbladderRule(),
  ...simpleRulesByFlags([
    "corticosteroids",
    "ppiOrMetforminB12",
    "antibiotics",
  ]),
  buildRamadanRule(),
  buildNightShiftRule(),
  buildVitaminDRule(),
];

export const buildClinicalAndLifePatch = (ctx: StageContext): StagePatch =>
  mergeStagePatches([
    buildPhysiologicalOrCyclePatch(ctx),
    buildAgeGroupPatch(ctx),
    ...CLINICAL_RULES.filter((rule) => rule.when(ctx)).map((rule) =>
      rule.build(ctx),
    ),
  ]);
