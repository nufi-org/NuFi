import Storage from "@/src/storage";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { GoalPace, NutritionGoal } from "@/src/types/nutritionSystem";
import {
  type ActivityLevelKey,
  type AgeUnit,
  type HeightUnit,
  type WeightUnit,
  findClosestWheelOptionValue,
  getActivityLevelByKey,
  getAgeWheelOptions,
  getDefaultAgeForUnit,
  getDefaultHeightForUnit,
  getDefaultWeightForUnit,
  getHeightWheelOptions,
  getWeightWheelOptions,
} from "@/src/utils/measurementUnits";
import { resolveActiveDailyTargets } from "@/src/utils/nutritionSystem";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, I18nManager } from "react-native";
import type PagerView from "react-native-pager-view";
import type { ActiveUnitSelector } from "./components/OnboardingMeasurementsSlide";
import { ONBOARDING_SLIDES } from "./constants";
import {
  DEFAULT_ONBOARDING_GOAL,
  DEFAULT_ONBOARDING_GOAL_PACE,
  buildGuestUser,
  normalizeOnboardingGoal,
  normalizeOnboardingGoalPace,
} from "./guestUserBuilder";
import {
  formatCanonicalAgeForUnit,
  formatCanonicalHeightForUnit,
  formatCanonicalWeightForUnit,
  normalizeAgeToCanonicalYears,
  normalizeHeightToCanonicalCm,
  normalizeWeightToCanonicalKg,
  readInitialOnboardingSnapshot,
  validateMeasurements,
} from "./measurementValidation";

export const useOnboardingFlow = () => {
  const { t, i18n } = useTranslation();
  const currentLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isRTL = i18n.dir(currentLanguage) === "rtl" || I18nManager.isRTL;

  const [initialSnapshot] = useState(() => readInitialOnboardingSnapshot());

  const [activeStep, setActiveStep] = useState<number>(0);
  const pagerRef = useRef<PagerView>(null);
  const isMountedRef = useRef(true);
  const isSubmittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [weightKg, setWeightKg] = useState<number>(initialSnapshot.weightKg);
  const [heightCm, setHeightCm] = useState<number>(initialSnapshot.heightCm);
  const [ageYears, setAgeYears] = useState<number>(initialSnapshot.ageYears);
  const [gender, setGender] = useState<string>(initialSnapshot.gender);
  const [activityLevel, setActivityLevel] = useState<ActivityLevelKey>(
    initialSnapshot.activityLevel,
  );

  const [goal, setGoal] = useState<NutritionGoal>(() => {
    if (!initialSnapshot.hasCompletedBefore) return DEFAULT_ONBOARDING_GOAL;
    const storedProfileGoal =
      useNutritionSystemStore.getState().state.profile?.goal;
    const rawStoredGoal = Storage.getItem("USER_TARGET_GOAL");
    return normalizeOnboardingGoal(rawStoredGoal || storedProfileGoal);
  });

  const [goalPace, setGoalPace] = useState<GoalPace>(() => {
    if (!initialSnapshot.hasCompletedBefore) {
      return DEFAULT_ONBOARDING_GOAL_PACE;
    }
    const storedProfilePace =
      useNutritionSystemStore.getState().state.profile?.goalPace;
    return normalizeOnboardingGoalPace(storedProfilePace);
  });

  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [heightUnit, setHeightUnit] = useState<HeightUnit>("cm");
  const [ageUnit, setAgeUnit] = useState<AgeUnit>("yrs");
  const [isWeightCustom, setIsWeightCustom] = useState(false);
  const [isHeightCustom, setIsHeightCustom] = useState(false);
  const [isAgeCustom, setIsAgeCustom] = useState(false);
  const [activeUnitSelector, setActiveUnitSelector] =
    useState<ActiveUnitSelector>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const weightOptions = useMemo(
    () => getWeightWheelOptions(weightUnit),
    [weightUnit],
  );
  const heightOptions = useMemo(
    () => getHeightWheelOptions(heightUnit),
    [heightUnit],
  );
  const ageOptions = useMemo(() => getAgeWheelOptions(ageUnit), [ageUnit]);

  const selectedWeightDisplayValue = useMemo(() => {
    const rawDisplay = isWeightCustom
      ? formatCanonicalWeightForUnit(weightKg, weightUnit)
      : getDefaultWeightForUnit(weightUnit);
    return findClosestWheelOptionValue(weightOptions, rawDisplay);
  }, [isWeightCustom, weightKg, weightOptions, weightUnit]);

  const selectedHeightDisplayValue = useMemo(() => {
    const rawDisplay = isHeightCustom
      ? formatCanonicalHeightForUnit(heightCm, heightUnit)
      : getDefaultHeightForUnit(heightUnit);
    return findClosestWheelOptionValue(heightOptions, rawDisplay);
  }, [heightCm, heightOptions, heightUnit, isHeightCustom]);

  const selectedAgeDisplayValue = useMemo(() => {
    const rawDisplay = isAgeCustom
      ? formatCanonicalAgeForUnit(ageYears, ageUnit)
      : getDefaultAgeForUnit(ageUnit);
    return findClosestWheelOptionValue(ageOptions, rawDisplay);
  }, [ageOptions, ageUnit, ageYears, isAgeCustom]);

  const handleWeightSelect = useCallback(
    (valueInUnit: number) => {
      setIsWeightCustom(true);
      const canonicalKg = normalizeWeightToCanonicalKg(valueInUnit, weightUnit);
      setWeightKg(canonicalKg);
      Storage.setItem("USER_WEIGHT", String(canonicalKg));
    },
    [weightUnit],
  );

  const handleHeightSelect = useCallback(
    (valueInUnit: number) => {
      setIsHeightCustom(true);
      const canonicalCm = normalizeHeightToCanonicalCm(valueInUnit, heightUnit);
      setHeightCm(canonicalCm);
      Storage.setItem("USER_HEIGHT", String(canonicalCm));
    },
    [heightUnit],
  );

  const handleAgeSelect = useCallback(
    (valueInUnit: number) => {
      setIsAgeCustom(true);
      const canonicalAge = normalizeAgeToCanonicalYears(valueInUnit, ageUnit);
      setAgeYears(canonicalAge);
      Storage.setItem("USER_AGE", String(canonicalAge));
    },
    [ageUnit],
  );

  const handleWeightUnitChange = useCallback(
    (nextUnit: WeightUnit) => {
      setWeightUnit(nextUnit);
      if (!isWeightCustom) {
        const defaultDisplay = getDefaultWeightForUnit(nextUnit);
        setWeightKg(normalizeWeightToCanonicalKg(defaultDisplay, nextUnit));
      }
      setActiveUnitSelector(null);
    },
    [isWeightCustom],
  );

  const handleHeightUnitChange = useCallback(
    (nextUnit: HeightUnit) => {
      setHeightUnit(nextUnit);
      if (!isHeightCustom) {
        const defaultDisplay = getDefaultHeightForUnit(nextUnit);
        setHeightCm(normalizeHeightToCanonicalCm(defaultDisplay, nextUnit));
      }
      setActiveUnitSelector(null);
    },
    [isHeightCustom],
  );

  const handleAgeUnitChange = useCallback(
    (nextUnit: AgeUnit) => {
      setAgeUnit(nextUnit);
      if (!isAgeCustom) {
        const defaultDisplay = getDefaultAgeForUnit(nextUnit);
        setAgeYears(normalizeAgeToCanonicalYears(defaultDisplay, nextUnit));
      }
      setActiveUnitSelector(null);
    },
    [isAgeCustom],
  );

  const handleGenderSelect = useCallback((selectedGender: string) => {
    setGender(selectedGender);
    Storage.setItem("USER_GENDER", selectedGender);
  }, []);

  const handleActivitySelect = useCallback((selectedActivity: ActivityLevelKey) => {
    setActivityLevel(selectedActivity);
    Storage.setItem("USER_FIXED_ACTIVITY", selectedActivity);
  }, []);

  const handleGoalSelect = useCallback((nextGoal: NutritionGoal) => {
    const normalized = normalizeOnboardingGoal(nextGoal);
    setGoal(normalized);
    Storage.setItem("USER_TARGET_GOAL", normalized);
  }, []);

  const handleGoalPaceSelect = useCallback((nextPace: GoalPace) => {
    const normalized = normalizeOnboardingGoalPace(nextPace);
    setGoalPace(normalized);
  }, []);

  const handleSkip = useCallback(() => {
    pagerRef.current?.setPage(ONBOARDING_SLIDES.length - 1);
  }, []);

  const handleNext = useCallback(() => {
    if (activeStep < ONBOARDING_SLIDES.length - 1) {
      pagerRef.current?.setPage(activeStep + 1);
    }
  }, [activeStep]);

  const handlePrev = useCallback(() => {
    if (activeStep > 0) {
      pagerRef.current?.setPage(activeStep - 1);
    }
  }, [activeStep]);

  const toggleUnitSelector = useCallback(
    (field: Exclude<ActiveUnitSelector, null>) => {
      setActiveUnitSelector((current) => (current === field ? null : field));
    },
    [],
  );

  const handleFinishAndStart = useCallback(() => {
    if (isSubmittingRef.current) return;

    const validation = validateMeasurements({ weightKg, heightCm, ageYears });
    if (!validation.valid) {
      Alert.alert(t(validation.error.titleKey), t(validation.error.messageKey));
      return;
    }

    isSubmittingRef.current = true;
    if (isMountedRef.current) {
      setIsSubmitting(true);
    }

    try {
      const activityOption = getActivityLevelByKey(activityLevel);
      const normalizedGoal = normalizeOnboardingGoal(goal);
      const normalizedGoalPace = normalizeOnboardingGoalPace(goalPace);

      Storage.setItem("USER_WEIGHT", String(weightKg));
      Storage.setItem("USER_HEIGHT", String(heightCm));
      Storage.setItem("USER_AGE", String(ageYears));
      Storage.setItem("USER_GENDER", gender);
      Storage.setItem("USER_FIXED_ACTIVITY", activityOption.key);
      Storage.setItem("USER_TARGET_GOAL", normalizedGoal);
      Storage.setItem("ONBOARDING_COMPLETED", "true");
      Storage.setItem("IS_GUEST", "true");

      // Route measurements, activity, goal, and goalPace through unified nutrition engine
      // (updates standard/recommended summaries AND the 7-day weekly macro distribution)
      const store = useNutritionSystemStore.getState();
      store.hydrate();
      store.updateProfile({
        weightKg,
        heightCm,
        age: ageYears,
        ...(gender === "male" || gender === "female" ? { sex: gender } : {}),
        goal: normalizedGoal,
        goalPace: normalizedGoalPace,
        standardActivityLevel: activityOption.key,
      });

      const { state: syncedState, plan: syncedPlan } =
        useNutritionSystemStore.getState();
      const activeTargets = resolveActiveDailyTargets(syncedState, syncedPlan);

      Storage.setItem("LOCAL_BMR", String(activeTargets.bmrKcal));
      Storage.setItem("LOCAL_TDEE", String(activeTargets.tdeeKcal));
      Storage.setItem(
        "USER",
        JSON.stringify(
          buildGuestUser({
            measurements: { weightKg, heightCm, ageYears },
            gender,
            activityLevel: activityOption.key,
            goal: normalizedGoal,
            goalPace: normalizedGoalPace,
            guestFirstName: t("profile.GUEST_NAME"),
            nutritionalNeed: {
              calories: activeTargets.targetCalories,
              carbs: activeTargets.carbsGrams,
              protein: activeTargets.proteinGrams,
              fat: activeTargets.fatGrams,
            },
          }),
        ),
      );

      store.flushPersistence();
      router.replace("/(auth)/(tabs)/(home)");
    } catch (error) {
      isSubmittingRef.current = false;
      if (isMountedRef.current) {
        setIsSubmitting(false);
      }
      throw error;
    }
  }, [activityLevel, ageYears, gender, goal, goalPace, heightCm, t, weightKg]);

  return {
    isRTL,
    activeStep,
    setActiveStep,
    pagerRef,
    isSubmitting,
    isLastSlide: activeStep === ONBOARDING_SLIDES.length - 1,
    weightKg,
    heightCm,
    ageYears,
    gender,
    activityLevel,
    goal,
    goalPace,
    weightUnit,
    heightUnit,
    ageUnit,
    weightOptions,
    heightOptions,
    ageOptions,
    selectedWeightDisplayValue,
    selectedHeightDisplayValue,
    selectedAgeDisplayValue,
    activeUnitSelector,
    toggleUnitSelector,
    handleWeightSelect,
    handleHeightSelect,
    handleAgeSelect,
    handleWeightUnitChange,
    handleHeightUnitChange,
    handleAgeUnitChange,
    handleGenderSelect,
    handleActivitySelect,
    handleGoalSelect,
    handleGoalPaceSelect,
    handleSkip,
    handleNext,
    handlePrev,
    handleFinishAndStart,
  };
};
