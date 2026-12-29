import { I18nManager } from "react-native";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { readInitialOnboardingSnapshot } from "./measurementValidation";
import { useOnboardingMeasurements } from "./useOnboardingMeasurements";
import { useOnboardingPager } from "./useOnboardingPager";
import { useOnboardingSelections } from "./useOnboardingSelections";
import { useOnboardingSubmission } from "./useOnboardingSubmission";

export const useOnboardingFlow = () => {
  const { i18n } = useTranslation();
  const currentLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isRTL = i18n.dir(currentLanguage) === "rtl" || I18nManager.isRTL;

  const [initialSnapshot] = useState(() => readInitialOnboardingSnapshot());
  const pager = useOnboardingPager();
  const measurements = useOnboardingMeasurements(initialSnapshot);
  const selections = useOnboardingSelections(initialSnapshot);
  const submission = useOnboardingSubmission({
    weightKg: measurements.weightKg,
    heightCm: measurements.heightCm,
    ageYears: measurements.ageYears,
    gender: selections.gender,
    activityLevel: selections.activityLevel,
    goal: selections.goal,
    goalPace: selections.goalPace,
  });

  return {
    isRTL,
    ...pager,
    ...measurements,
    ...selections,
    ...submission,
  };
};
