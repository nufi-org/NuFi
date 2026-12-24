import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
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

export function usePhysiologyController() {
  const { t } = useTranslation();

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
  const medicalNotice = useMemo(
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

  const toggleSource = useCallback(
    (field: FoodSourceField, item: string) => {
      const existing = profile.foodSources[field];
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

  return {
    profile,
    bodyComp,
    recommendedHydrationMl,
    pendingConflicts,
    options,
    medicalNotice,
    physiologySummary,
    foodSourcesSummary,
    updateProfile,
    toggleSource,
  };
}
