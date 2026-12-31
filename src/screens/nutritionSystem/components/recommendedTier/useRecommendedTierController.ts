import { useCallback, useMemo } from "react";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { buildFocusNonce } from "@/src/utils/navigation/focusTarget";
import { registerJumpIntent } from "@/src/utils/navigation/jumpIntent";
import {
  normalizeBodyCompositionView,
  normalizePendingConflicts,
  normalizeRecommendedSummaryView,
} from "../../shared/adapters";
import { buildMedicalNoticeViewModel } from "../../shared/medicalNotice";
import {
  buildInsightRows,
  buildRecommendedOptions,
  buildRecommendedOutputRows,
} from "./recommendedTierViewModel";

const selectRecommendedTierProfile = (s: ReturnType<typeof useNutritionSystemStore.getState>) => ({
  sex: s.state.profile.sex,
  age: s.state.profile.age,
  heightCm: s.state.profile.heightCm,
  weightKg: s.state.profile.weightKg,
  goal: s.state.profile.goal,
  goalPace: s.state.profile.goalPace,
  physiologicalStatus: s.state.profile.physiologicalStatus,
  healthConditions: s.state.profile.healthConditions,
  medications: s.state.profile.medications,
  healthStatusConfirmed: s.state.profile.healthStatusConfirmed,
  doesExercise: s.state.profile.doesExercise,
  exerciseType: s.state.profile.exerciseType,
  exerciseIntensity: s.state.profile.exerciseIntensity,
  dailyWorkLevel: s.state.profile.dailyWorkLevel,
  currentEatingHabit: s.state.profile.currentEatingHabit,
});

function openMicronutrientsHub(): void {
  registerJumpIntent(
    "/(auth)/(tabs)/(profile)/nutritionSystem",
    "/(auth)/(tabs)/(home)/micronutrients",
  );
  router.push({
    pathname: "/(auth)/(tabs)/(home)/micronutrients",
    params: {
      returnTo: "/(auth)/(tabs)/(profile)/nutritionSystem",
      focusSection: "items",
      focusTs: buildFocusNonce(),
    },
  } as any);
}

export function useRecommendedTierController() {
  const { t } = useTranslation();

  const profile = useNutritionSystemStore(useShallow(selectRecommendedTierProfile));
  const rawSummary = useNutritionSystemStore((s) => s.plan.recommended);
  const rawBodyComp = useNutritionSystemStore((s) => s.plan.bodyComposition);
  const auditLog = useNutritionSystemStore((s) => s.state.auditLog);
  const updateProfile = useNutritionSystemStore((s) => s.updateProfile);

  const summary = useMemo(
    () => normalizeRecommendedSummaryView(rawSummary),
    [rawSummary],
  );
  const bodyComp = useMemo(
    () => normalizeBodyCompositionView(rawBodyComp),
    [rawBodyComp],
  );
  const pendingConflicts = useMemo(
    () => normalizePendingConflicts(auditLog),
    [auditLog],
  );
  const options = useMemo(
    () => buildRecommendedOptions(profile.sex, t),
    [profile.sex, t],
  );
  const medicalNotice = useMemo(
    () =>
      buildMedicalNoticeViewModel({
        physiologicalStatus: profile.physiologicalStatus,
        reasons: summary.medicalConsultationReasons,
        medications: profile.medications,
        goal: profile.goal,
        t,
      }),
    [
      profile.physiologicalStatus,
      profile.medications,
      profile.goal,
      summary.medicalConsultationReasons,
      t,
    ],
  );
  const outputRows = useMemo(
    () => buildRecommendedOutputRows(summary, t),
    [summary, t],
  );
  const insightRows = useMemo(
    () => buildInsightRows(summary, bodyComp, t),
    [summary, bodyComp, t],
  );

  const handleOpenMicrosHub = useCallback(() => openMicronutrientsHub(), []);

  return {
    profile,
    summary,
    pendingConflicts,
    options,
    medicalNotice,
    outputRows,
    insightRows,
    updateProfile,
    handleOpenMicrosHub,
  };
}
