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

const buildPhysiologicalOrCyclePatch = (ctx: StageContext): StagePatch => {
  const { physiologicalStatus, goal } = ctx.input.nutritionState.profile;
  if (physiologicalStatus === "pregnant") {
    return scenarioAndRec({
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
  }
  if (physiologicalStatus === "lactating") {
    return scenarioAndRec({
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
        bodyParams: { water: ctx.waterTargetMl },
        actionKey: "aiRecommendation.recs.lactatingAction",
        evidenceSource: "ACOG / CDC / IOM",
      },
    });
  }
  if (physiologicalStatus === "postpartum") {
    return scenarioAndRec({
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
  }
  if (ctx.input.menstrualPhase === "menstrual") {
    return scenarioAndRec({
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
  }
  if (ctx.input.menstrualPhase === "luteal") {
    return scenarioAndRec({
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
  }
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

const CLINICAL_RULES: readonly ClinicalRuleEntry[] = [
  {
    when: (ctx) => ctx.input.isPlantBased,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "plant_based_diet",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.plantBased",
        },
        rec: {
          id: "plant_based_checklist",
          priority: "medium",
          category: "micronutrients",
          titleKey: "aiRecommendation.recs.plantBasedTitle",
          bodyKey: "aiRecommendation.recs.plantBasedBody",
          actionKey: "aiRecommendation.recs.plantBasedAction",
          evidenceSource: "AND / NIH ODS",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.diabetesOrInsulinResistance,
    build: (ctx) =>
      scenarioAndRec({
        scenario: {
          id: "clinical_diabetes",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.diabetesControl",
        },
        rec: {
          id: "clinical_diabetes_guide",
          priority:
            ctx.foodQualitySummary.freeSugarPctOfEnergy >= 8 ? "high" : "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.diabetesTitle",
          bodyKey: "aiRecommendation.recs.diabetesBody",
          bodyParams: { fiberTarget: ctx.targetsSnapshot.fiberTarget },
          actionKey: "aiRecommendation.recs.diabetesAction",
          evidenceSource: "ADA",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.hypertension,
    build: (ctx) =>
      scenarioAndRec({
        scenario: {
          id: "clinical_hypertension",
          tone: ctx.foodQualitySummary.sodiumMg > 1500 ? "warning" : "info",
          titleKey: "aiRecommendation.scenarios.hypertensionDash",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.kidneyCaution,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_kidney",
          tone: "warning",
          titleKey: "aiRecommendation.scenarios.kidneyCaution",
        },
        rec: {
          id: "clinical_kidney_guard",
          priority: "high",
          category: "clinical",
          titleKey: "aiRecommendation.recs.kidneyTitle",
          bodyKey: "aiRecommendation.recs.kidneyBody",
          actionKey: "aiRecommendation.recs.kidneyAction",
          evidenceSource: "KDIGO",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.thyroid,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_thyroid",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.thyroidTiming",
        },
        rec: {
          id: "thyroid_medication_timing",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.thyroidTitle",
          bodyKey: "aiRecommendation.recs.thyroidBody",
          actionKey: "aiRecommendation.recs.thyroidAction",
          evidenceSource: "Mayo Clinic",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.glp1Medication,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_glp1",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.glp1Care",
        },
        rec: {
          id: "glp1_nutrition_care",
          priority: "high",
          category: "clinical",
          titleKey: "aiRecommendation.recs.glp1Title",
          bodyKey: "aiRecommendation.recs.glp1Body",
          actionKey: "aiRecommendation.recs.glp1Action",
          evidenceSource: "Harvard Health / Cleveland Clinic",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.warfarinOrAnticoagulant,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_warfarin",
          tone: "warning",
          titleKey: "aiRecommendation.scenarios.warfarinCare",
        },
        rec: {
          id: "warfarin_vitamin_k_consistency",
          priority: "high",
          category: "clinical",
          titleKey: "aiRecommendation.recs.warfarinTitle",
          bodyKey: "aiRecommendation.recs.warfarinBody",
          actionKey: "aiRecommendation.recs.warfarinAction",
          evidenceSource: "NIH ODS / AHA",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.anemiaOrLowIron,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_anemia",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.anemiaCare",
        },
        rec: {
          id: "anemia_iron_absorption",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.anemiaTitle",
          bodyKey: "aiRecommendation.recs.anemiaBody",
          actionKey: "aiRecommendation.recs.anemiaAction",
          evidenceSource: "NIH ODS / WHO",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.gout,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_gout",
          tone: "warning",
          titleKey: "aiRecommendation.scenarios.goutCare",
        },
        rec: {
          id: "gout_prevention",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.goutTitle",
          bodyKey: "aiRecommendation.recs.goutBody",
          actionKey: "aiRecommendation.recs.goutAction",
          evidenceSource: "Mayo Clinic / Arthritis Foundation",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.giRefluxOrIbs,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_gi_reflux",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.giRefluxCare",
        },
        rec: {
          id: "gi_reflux_ibs_timing",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.giRefluxTitle",
          bodyKey: "aiRecommendation.recs.giRefluxBody",
          actionKey: "aiRecommendation.recs.giRefluxAction",
          evidenceSource: "NIDDK",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.pcos,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_pcos",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.pcosCare",
        },
        rec: {
          id: "pcos_metabolic_balance",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.pcosTitle",
          bodyKey: "aiRecommendation.recs.pcosBody",
          actionKey: "aiRecommendation.recs.pcosAction",
          evidenceSource: "ACOG / Johns Hopkins",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.dyslipidemia,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_dyslipidemia",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.dyslipidemiaCare",
        },
        rec: {
          id: "dyslipidemia_heart_habits",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.dyslipidemiaTitle",
          bodyKey: "aiRecommendation.recs.dyslipidemiaBody",
          actionKey: "aiRecommendation.recs.dyslipidemiaAction",
          evidenceSource: "AHA",
        },
      }),
  },
  {
    when: (ctx) =>
      hasFoodImpactKey(ctx, "aiRecommendation.foodImpacts.grapefruitDrugCaution") ||
      ctx.input.clinicalFlags.grapefruitSensitiveMed,
    build: (ctx) =>
      hasFoodImpactKey(ctx, "aiRecommendation.foodImpacts.grapefruitDrugCaution")
        ? scenarioAndRec({
            scenario: {
              id: "grapefruit_drug_alert",
              tone: "critical",
              titleKey: "aiRecommendation.scenarios.grapefruitAlert",
            },
            rec: {
              id: "grapefruit_drug_alert",
              priority: "high",
              category: "clinical",
              titleKey: "aiRecommendation.recs.grapefruitAlertTitle",
              bodyKey: "aiRecommendation.recs.grapefruitAlertBody",
              actionKey: "aiRecommendation.recs.grapefruitAlertAction",
              evidenceSource: "FDA",
            },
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
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.fattyLiver,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_fatty_liver",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.fattyLiverCare",
        },
        rec: {
          id: "fatty_liver_care",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.fattyLiverTitle",
          bodyKey: "aiRecommendation.recs.fattyLiverBody",
          actionKey: "aiRecommendation.recs.fattyLiverAction",
          evidenceSource: "AASLD / NIDDK",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.kidneyStones,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_kidney_stones",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.kidneyStonesCare",
        },
        rec: {
          id: "kidney_stones_prevention",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.kidneyStonesTitle",
          bodyKey: "aiRecommendation.recs.kidneyStonesBody",
          actionKey: "aiRecommendation.recs.kidneyStonesAction",
          evidenceSource: "AUA / NIDDK",
        },
      }),
  },
  {
    when: (ctx) =>
      hasFoodImpactKey(ctx, "aiRecommendation.foodImpacts.celiacGlutenCaution") ||
      ctx.input.clinicalFlags.celiac,
    build: (ctx) =>
      hasFoodImpactKey(ctx, "aiRecommendation.foodImpacts.celiacGlutenCaution")
        ? scenarioAndRec({
            scenario: {
              id: "clinical_celiac_alert",
              tone: "critical",
              titleKey: "aiRecommendation.scenarios.celiacCare",
            },
            rec: {
              id: "celiac_gluten_alert",
              priority: "high",
              category: "clinical",
              titleKey: "aiRecommendation.recs.celiacAlertTitle",
              bodyKey: "aiRecommendation.recs.celiacAlertBody",
              actionKey: "aiRecommendation.recs.celiacAlertAction",
              evidenceSource: "NIDDK / Celiac Disease Foundation",
            },
          })
        : scenarioAndRec({
            scenario: {
              id: "clinical_celiac",
              tone: "info",
              titleKey: "aiRecommendation.scenarios.celiacCare",
            },
            rec: {
              id: "celiac_gluten_free_care",
              priority: "medium",
              category: "clinical",
              titleKey: "aiRecommendation.recs.celiacTitle",
              bodyKey: "aiRecommendation.recs.celiacBody",
              actionKey: "aiRecommendation.recs.celiacAction",
              evidenceSource: "NIDDK / Celiac Disease Foundation",
            },
          }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.lactoseIntolerance,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_lactose",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.lactoseCare",
        },
        rec: {
          id: "lactose_calcium_care",
          priority: "info",
          category: "clinical",
          titleKey: "aiRecommendation.recs.lactoseTitle",
          bodyKey: "aiRecommendation.recs.lactoseBody",
          actionKey: "aiRecommendation.recs.lactoseAction",
          evidenceSource: "NIDDK",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.osteoporosis,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_osteoporosis",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.osteoporosisCare",
        },
        rec: {
          id: "osteoporosis_bone_care",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.osteoporosisTitle",
          bodyKey: "aiRecommendation.recs.osteoporosisBody",
          actionKey: "aiRecommendation.recs.osteoporosisAction",
          evidenceSource: "NIH / BHOF",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.migraine,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_migraine",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.migraineCare",
        },
        rec: {
          id: "migraine_trigger_care",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.migraineTitle",
          bodyKey: "aiRecommendation.recs.migraineBody",
          actionKey: "aiRecommendation.recs.migraineAction",
          evidenceSource: "American Migraine Foundation / Migraine Trust",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.heartFailure,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_heart_failure",
          tone: "critical",
          titleKey: "aiRecommendation.scenarios.heartFailureCare",
        },
        rec: {
          id: "heart_failure_care",
          priority: "high",
          category: "clinical",
          titleKey: "aiRecommendation.recs.heartFailureTitle",
          bodyKey: "aiRecommendation.recs.heartFailureBody",
          actionKey: "aiRecommendation.recs.heartFailureAction",
          evidenceSource: "AHA",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.gallbladderCare,
    build: (ctx) => {
      const { goal, goalPace } = ctx.input.nutritionState.profile;
      const isAggCut = goal === "cut" && goalPace === "aggressive";
      return scenarioAndRec({
        scenario: {
          id: "clinical_gallbladder",
          tone: isAggCut ? "warning" : "info",
          titleKey: "aiRecommendation.scenarios.gallbladderCare",
        },
        rec: {
          id: "gallbladder_care",
          priority: isAggCut ? "high" : "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.gallbladderTitle",
          bodyKey: isAggCut
            ? "aiRecommendation.recs.gallbladderRapidCutBody"
            : "aiRecommendation.recs.gallbladderBody",
          actionKey: "aiRecommendation.recs.gallbladderAction",
          evidenceSource: "NIDDK / Mayo Clinic",
        },
      });
    },
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.corticosteroids,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_corticosteroids",
          tone: "warning",
          titleKey: "aiRecommendation.scenarios.corticosteroidsCare",
        },
        rec: {
          id: "corticosteroids_care",
          priority: "high",
          category: "clinical",
          titleKey: "aiRecommendation.recs.corticosteroidsTitle",
          bodyKey: "aiRecommendation.recs.corticosteroidsBody",
          actionKey: "aiRecommendation.recs.corticosteroidsAction",
          evidenceSource: "NHS / Mayo Clinic",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.ppiOrMetforminB12,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_ppi_metformin_b12",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.ppiMetforminB12Care",
        },
        rec: {
          id: "ppi_metformin_b12_care",
          priority: "medium",
          category: "clinical",
          titleKey: "aiRecommendation.recs.ppiMetforminB12Title",
          bodyKey: "aiRecommendation.recs.ppiMetforminB12Body",
          actionKey: "aiRecommendation.recs.ppiMetforminB12Action",
          evidenceSource: "FDA / NIH ODS",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.clinicalFlags.antibiotics,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "clinical_antibiotics",
          tone: "warning",
          titleKey: "aiRecommendation.scenarios.antibioticsCare",
        },
        rec: {
          id: "antibiotics_spacing",
          priority: "high",
          category: "clinical",
          titleKey: "aiRecommendation.recs.antibioticsTitle",
          bodyKey: "aiRecommendation.recs.antibioticsBody",
          actionKey: "aiRecommendation.recs.antibioticsAction",
          evidenceSource: "FDA / NIH",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.lifestyleFlags.ramadanFasting,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "ramadan_fasting",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.ramadanFasting",
        },
        rec: {
          id: "ramadan_fasting_guide",
          priority: "high",
          category: "timing",
          titleKey: "aiRecommendation.recs.ramadanTitle",
          bodyKey: "aiRecommendation.recs.ramadanBody",
          actionKey: "aiRecommendation.recs.ramadanAction",
          evidenceSource: "WHO EMRO",
        },
      }),
  },
  {
    when: (ctx) => ctx.input.lifestyleFlags.nightShift,
    build: () =>
      scenarioAndRec({
        scenario: {
          id: "night_shift_work",
          tone: "info",
          titleKey: "aiRecommendation.scenarios.nightShift",
        },
        rec: {
          id: "night_shift_nutrition",
          priority: "medium",
          category: "timing",
          titleKey: "aiRecommendation.recs.nightShiftTitle",
          bodyKey: "aiRecommendation.recs.nightShiftBody",
          actionKey: "aiRecommendation.recs.nightShiftAction",
          evidenceSource: "CDC / NIOSH",
        },
      }),
  },
  {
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
  },
];

export const buildClinicalAndLifePatch = (ctx: StageContext): StagePatch =>
  mergeStagePatches([
    buildPhysiologicalOrCyclePatch(ctx),
    buildAgeGroupPatch(ctx),
    ...CLINICAL_RULES.filter((rule) => rule.when(ctx)).map((rule) =>
      rule.build(ctx),
    ),
  ]);
