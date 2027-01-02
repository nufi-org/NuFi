import { useCallback, useMemo } from "react";
import type { TFunction } from "i18next";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  normalizeBodyCompositionView,
  normalizePendingConflicts,
  safeFiniteNumber,
} from "../../shared/adapters";
import { buildMedicalNoticeViewModel } from "../../shared/medicalNotice";
import {
  buildFoodSourcesSummary,
  buildPhysiologyOptions,
  buildPhysiologySummary,
} from "./physiologyViewModel";

export type FoodSourceField = "proteinSources" | "fatSources" | "fiberSources";

export function usePhysiologyStoreState() {
  const profile = useNutritionSystemStore(
    useShallow((s) => ({
      sex: s.state.profile.sex,
      age: s.state.profile.age,
      heightCm: s.state.profile.heightCm,
      weightKg: s.state.profile.weightKg,
      goal: s.state.profile.goal,
      goalPace: s.state.profile.goalPace,
      highMuscleMassAthlete: s.state.profile.highMuscleMassAthlete,
      physiologicalStatus: s.state.profile.physiologicalStatus,
      healthConditions: s.state.profile.healthConditions,
      medications: s.state.profile.medications,
      labResults: s.state.profile.labResults,
      foodSources: s.state.profile.foodSources,
      sunExposure: s.state.profile.sunExposure,
      dailyWaterTargetMl: s.state.profile.dailyWaterTargetMl,
      dailyWaterLoggedMl: s.state.profile.dailyWaterLoggedMl,
      waterConsistencyDays: s.state.profile.waterConsistencyDays,
    })),
  );
  const rawBodyComp = useNutritionSystemStore((s) => s.plan.bodyComposition);
  const rawHydrationMl = useNutritionSystemStore(
    (s) => s.plan.micronutrients.recommendedHydrationMl,
  );
  const auditLog = useNutritionSystemStore((s) => s.state.auditLog);
  const updateProfile = useNutritionSystemStore((s) => s.updateProfile);
  return { profile, rawBodyComp, rawHydrationMl, auditLog, updateProfile };
}

function useMedicalNotice(
  profile: ReturnType<typeof usePhysiologyStoreState>["profile"],
  bodyComp: ReturnType<typeof normalizeBodyCompositionView>,
  t: TFunction,
) {
  return useMemo(
    () =>
      buildMedicalNoticeViewModel({
        physiologicalStatus: profile.physiologicalStatus,
        reasons: bodyComp.medicalConsultationReasons,
        medications: profile.medications,
        goal: profile.goal,
        t,
      }),
    [
      profile.physiologicalStatus,
      profile.medications,
      profile.goal,
      bodyComp.medicalConsultationReasons,
      t,
    ],
  );
}

export function usePhysiologyViewModels(params: {
  profile: ReturnType<typeof usePhysiologyStoreState>["profile"];
  rawBodyComp: ReturnType<typeof usePhysiologyStoreState>["rawBodyComp"];
  rawHydrationMl: ReturnType<
    typeof usePhysiologyStoreState
  >["rawHydrationMl"];
  auditLog: ReturnType<typeof usePhysiologyStoreState>["auditLog"];
  t: TFunction;
}) {
  const { profile, rawBodyComp, rawHydrationMl, auditLog, t } = params;
  const bodyComp = useMemo(
    () => normalizeBodyCompositionView(rawBodyComp),
    [rawBodyComp],
  );
  const recommendedHydrationMl = safeFiniteNumber(rawHydrationMl, 0);
  const pendingConflicts = useMemo(
    () => normalizePendingConflicts(auditLog),
    [auditLog],
  );
  const options = useMemo(
    () => buildPhysiologyOptions(profile.sex, t),
    [profile.sex, t],
  );
  const medicalNotice = useMedicalNotice(profile, bodyComp, t);
  const physiologySummary = useMemo(
    () =>
      buildPhysiologySummary({
        hasReasons: medicalNotice.hasReasons,
        reasonsText: medicalNotice.reasonsText,
        statusLabel: medicalNotice.statusLabel,
        t,
      }),
    [medicalNotice.hasReasons, medicalNotice.reasonsText, medicalNotice.statusLabel, t],
  );
  const foodSourcesSummary = useMemo(
    () =>
      buildFoodSourcesSummary({
        dietaryPattern: profile.foodSources.dietaryPattern,
        loggedMl: profile.dailyWaterLoggedMl,
        targetMl: profile.dailyWaterTargetMl,
        t,
      }),
    [
      profile.foodSources.dietaryPattern,
      profile.dailyWaterLoggedMl,
      profile.dailyWaterTargetMl,
      t,
    ],
  );
  return {
    bodyComp,
    recommendedHydrationMl,
    pendingConflicts,
    options,
    medicalNotice,
    physiologySummary,
    foodSourcesSummary,
  };
}

export function useToggleFoodSource(params: {
  profile: ReturnType<typeof usePhysiologyStoreState>["profile"];
  updateProfile: ReturnType<typeof usePhysiologyStoreState>["updateProfile"];
}) {
  const { profile, updateProfile } = params;
  return useCallback(
    (field: FoodSourceField, item: string) => {
      const currentSources: unknown = profile.foodSources[field];
      const existing = Array.isArray(currentSources)
        ? currentSources.filter(
            (value): value is string => typeof value === "string",
          )
        : [];
      const next = existing.includes(item)
        ? existing.filter((v) => v !== item)
        : [...existing, item];
      updateProfile({
        foodSources: {
          ...profile.foodSources,
          [field]: next,
        },
      });
    },
    [profile.foodSources, updateProfile],
  );
}
