import ActivityLevelSlider from "@/src/components/ActivityLevelSlider";
import Stepper from "@/src/components/Stepper";
import VerticalWheelPicker from "@/src/components/VerticalWheelPicker";
import Storage from "@/src/storage";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  type ActivityLevelKey,
  type AgeUnit,
  type HeightUnit,
  type WeightUnit,
  DEFAULT_ACTIVITY_LEVEL_KEY,
  DEFAULT_AGE_YEARS,
  DEFAULT_HEIGHT_CM,
  DEFAULT_WEIGHT_KG,
  MAX_AGE_YEARS,
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MIN_AGE_YEARS,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
  calculateBMR,
  calculateTDEE,
  convertAgeToYears,
  convertCmToHeightUnit,
  convertHeightToCm,
  convertKgToWeightUnit,
  convertWeightToKg,
  convertYearsToAgeUnit,
  findClosestWheelOptionValue,
  getActivityLevelByKey,
  getAgeWheelOptions,
  getDefaultAgeForUnit,
  getDefaultHeightForUnit,
  getDefaultWeightForUnit,
  getHeightWheelOptions,
  getWeightWheelOptions,
} from "@/src/utils/measurementUnits";
import { moderateScale } from "@/src/utils/scaling";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  I18nManager,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import PagerView from "react-native-pager-view";
import { SafeAreaView } from "react-native-safe-area-context";
import { ONBOARDING_SLIDES } from "./constants";

type ActiveUnitSelector = "weight" | "height" | "age" | null;

const parseStoredNumber = (
  raw: string | undefined,
  min: number,
  max: number,
  fallback: number,
): number => {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max
    ? parsed
    : fallback;
};

const Onboarding = () => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const currentLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isRTL = i18n.dir(currentLanguage) === "rtl" || I18nManager.isRTL;

  const [activeStep, setActiveStep] = useState<number>(0);
  const pagerRef = useRef<PagerView>(null);

  const hasCompletedOnboardingBefore =
    Storage.getItem("ONBOARDING_COMPLETED") === "true";

  const [weightKg, setWeightKg] = useState<number>(() =>
    hasCompletedOnboardingBefore
      ? parseStoredNumber(
          Storage.getItem("USER_WEIGHT"),
          MIN_WEIGHT_KG,
          MAX_WEIGHT_KG,
          DEFAULT_WEIGHT_KG,
        )
      : DEFAULT_WEIGHT_KG,
  );
  const [heightCm, setHeightCm] = useState<number>(() =>
    hasCompletedOnboardingBefore
      ? parseStoredNumber(
          Storage.getItem("USER_HEIGHT"),
          MIN_HEIGHT_CM,
          MAX_HEIGHT_CM,
          DEFAULT_HEIGHT_CM,
        )
      : DEFAULT_HEIGHT_CM,
  );
  const [ageYears, setAgeYears] = useState<number>(() =>
    hasCompletedOnboardingBefore
      ? Math.round(
          parseStoredNumber(
            Storage.getItem("USER_AGE"),
            MIN_AGE_YEARS,
            MAX_AGE_YEARS,
            DEFAULT_AGE_YEARS,
          ),
        )
      : DEFAULT_AGE_YEARS,
  );
  const [gender, setGender] = useState(
    Storage.getItem("USER_GENDER") || "prefer_not_to_say",
  );
  const [activityLevel, setActivityLevel] = useState<ActivityLevelKey>(() =>
    hasCompletedOnboardingBefore
      ? getActivityLevelByKey(Storage.getItem("USER_FIXED_ACTIVITY")).key
      : DEFAULT_ACTIVITY_LEVEL_KEY,
  );

  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [heightUnit, setHeightUnit] = useState<HeightUnit>("cm");
  const [ageUnit, setAgeUnit] = useState<AgeUnit>("yrs");
  const [isWeightCustom, setIsWeightCustom] = useState(false);
  const [isHeightCustom, setIsHeightCustom] = useState(false);
  const [isAgeCustom, setIsAgeCustom] = useState(false);
  const [activeUnitSelector, setActiveUnitSelector] =
    useState<ActiveUnitSelector>(null);

  const weightLabel = t("updateUser.WEIGHT");
  const heightLabel = t("updateUser.HEIGHT");
  const ageLabel = t("updateUser.AGE");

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
      ? convertKgToWeightUnit(weightKg, weightUnit)
      : getDefaultWeightForUnit(weightUnit);
    return findClosestWheelOptionValue(weightOptions, rawDisplay);
  }, [isWeightCustom, weightKg, weightOptions, weightUnit]);

  const selectedHeightDisplayValue = useMemo(() => {
    const rawDisplay = isHeightCustom
      ? convertCmToHeightUnit(heightCm, heightUnit)
      : getDefaultHeightForUnit(heightUnit);
    return findClosestWheelOptionValue(heightOptions, rawDisplay);
  }, [heightCm, heightOptions, heightUnit, isHeightCustom]);

  const selectedAgeDisplayValue = useMemo(() => {
    const rawDisplay = isAgeCustom
      ? convertYearsToAgeUnit(ageYears, ageUnit)
      : getDefaultAgeForUnit(ageUnit);
    return findClosestWheelOptionValue(ageOptions, rawDisplay);
  }, [ageOptions, ageUnit, ageYears, isAgeCustom]);

  const handleWeightSelect = (valueInUnit: number) => {
    setIsWeightCustom(true);
    const canonicalKg = convertWeightToKg(valueInUnit, weightUnit);
    setWeightKg(canonicalKg);
    Storage.setItem("USER_WEIGHT", String(canonicalKg));
  };

  const handleHeightSelect = (valueInUnit: number) => {
    setIsHeightCustom(true);
    const canonicalCm =
      heightUnit === "ft"
        ? convertHeightToCm(valueInUnit, "in")
        : convertHeightToCm(valueInUnit, heightUnit);
    setHeightCm(canonicalCm);
    Storage.setItem("USER_HEIGHT", String(canonicalCm));
  };

  const handleAgeSelect = (valueInUnit: number) => {
    setIsAgeCustom(true);
    const canonicalAge = convertAgeToYears(valueInUnit, ageUnit);
    setAgeYears(canonicalAge);
    Storage.setItem("USER_AGE", String(canonicalAge));
  };

  const handleWeightUnitChange = (nextUnit: WeightUnit) => {
    setWeightUnit(nextUnit);
    if (!isWeightCustom) {
      const defaultDisplay = getDefaultWeightForUnit(nextUnit);
      setWeightKg(convertWeightToKg(defaultDisplay, nextUnit));
    }
    setActiveUnitSelector(null);
  };

  const handleHeightUnitChange = (nextUnit: HeightUnit) => {
    setHeightUnit(nextUnit);
    if (!isHeightCustom) {
      const defaultDisplay = getDefaultHeightForUnit(nextUnit);
      const canonicalCm =
        nextUnit === "ft"
          ? convertHeightToCm(defaultDisplay, "in")
          : convertHeightToCm(defaultDisplay, nextUnit);
      setHeightCm(canonicalCm);
    }
    setActiveUnitSelector(null);
  };

  const handleAgeUnitChange = (nextUnit: AgeUnit) => {
    setAgeUnit(nextUnit);
    if (!isAgeCustom) {
      const defaultDisplay = getDefaultAgeForUnit(nextUnit);
      setAgeYears(convertAgeToYears(defaultDisplay, nextUnit));
    }
    setActiveUnitSelector(null);
  };

  const handleGenderSelect = (selectedGender: string) => {
    setGender(selectedGender);
    Storage.setItem("USER_GENDER", selectedGender);
  };

  const handleActivitySelect = (selectedActivity: ActivityLevelKey) => {
    setActivityLevel(selectedActivity);
    Storage.setItem("USER_FIXED_ACTIVITY", selectedActivity);
  };

  const handleSkip = () => {
    pagerRef.current?.setPage(ONBOARDING_SLIDES.length - 1);
  };

  const handleNext = () => {
    if (activeStep < ONBOARDING_SLIDES.length - 1) {
      pagerRef.current?.setPage(activeStep + 1);
    }
  };

  const handlePrev = () => {
    if (activeStep > 0) {
      pagerRef.current?.setPage(activeStep - 1);
    }
  };

  const isWithinRange = (value: number, min: number, max: number): boolean =>
    Number.isFinite(value) && value >= min && value <= max;

  const validateMeasurements = (
    weightValue: number,
    heightValue: number,
    ageValue: number,
  ): boolean => {
    if (!isWithinRange(weightValue, MIN_WEIGHT_KG, MAX_WEIGHT_KG)) {
      Alert.alert(
        t("onboarding.validation.invalidWeightTitle"),
        t("onboarding.validation.invalidWeightMessage"),
      );
      return false;
    }
    if (!isWithinRange(heightValue, MIN_HEIGHT_CM, MAX_HEIGHT_CM)) {
      Alert.alert(
        t("onboarding.validation.invalidHeightTitle"),
        t("onboarding.validation.invalidHeightMessage"),
      );
      return false;
    }
    if (
      !Number.isInteger(ageValue) ||
      !isWithinRange(ageValue, MIN_AGE_YEARS, MAX_AGE_YEARS)
    ) {
      Alert.alert(
        t("onboarding.validation.invalidAgeTitle"),
        t("onboarding.validation.invalidAgeMessage"),
      );
      return false;
    }
    return true;
  };

  type GuestUserInput = {
    weightValue: number;
    heightValue: number;
    ageValue: number;
    gender: string;
    calculatedCalories: number;
  };

  const buildGuestUser = (input: GuestUserInput) => ({
    email: "",
    firstName: t("profile.GUEST_NAME"),
    lastName: "",
    height: input.heightValue,
    weight: input.weightValue,
    age: input.ageValue,
    gender: input.gender,
    nutritionalNeed: {
      calories: input.calculatedCalories,
      carbs: Math.round((input.calculatedCalories * 0.45) / 4),
      protein: Math.round((input.calculatedCalories * 0.3) / 4),
      fat: Math.round((input.calculatedCalories * 0.25) / 9),
    },
    weightHistory: [],
  });

  const handleFinishAndStart = () => {
    if (!validateMeasurements(weightKg, heightCm, ageYears)) return;

    const activityOption = getActivityLevelByKey(activityLevel);
    const bmr = calculateBMR(weightKg, heightCm, ageYears, gender);
    const calculatedCalories = calculateTDEE(bmr, activityOption.factor);

    Storage.setItem("USER_WEIGHT", String(weightKg));
    Storage.setItem("USER_HEIGHT", String(heightCm));
    Storage.setItem("USER_AGE", String(ageYears));
    Storage.setItem("USER_GENDER", gender);
    Storage.setItem("USER_FIXED_ACTIVITY", activityOption.key);
    Storage.setItem("ONBOARDING_COMPLETED", "true");
    Storage.setItem("IS_GUEST", "true");
    Storage.setItem("LOCAL_BMR", Math.round(bmr).toString());
    Storage.setItem("LOCAL_TDEE", calculatedCalories.toString());
    Storage.setItem(
      "USER",
      JSON.stringify(
        buildGuestUser({
          weightValue: weightKg,
          heightValue: heightCm,
          ageValue: ageYears,
          gender,
          calculatedCalories,
        }),
      ),
    );

    const store = useNutritionSystemStore.getState();
    store.hydrate();
    store.updateProfile({
      weightKg,
      heightCm,
      age: ageYears,
      ...(gender === "male" || gender === "female" ? { sex: gender } : {}),
      standardActivityLevel: activityOption.key,
    });
    store.flushPersistence();

    router.replace("/(auth)/(tabs)/(home)");
  };

  const isLastSlide = activeStep === ONBOARDING_SLIDES.length - 1;
  const forwardArrowIcon = isRTL ? "arrow-back" : "arrow-forward";
  const backArrowIcon = isRTL ? "arrow-forward" : "arrow-back";
  const skipChevronIcon = isRTL ? "chevron-back" : "chevron-forward";

  const genderOptions = [
    {
      key: "male",
      label: t("profile.GENDER.MALE"),
      icon: "male-outline" as const,
    },
    {
      key: "female",
      label: t("profile.GENDER.FEMALE"),
      icon: "female-outline" as const,
    },
    {
      key: "prefer_not_to_say",
      label: t("profile.GENDER.OTHER"),
      icon: "person-outline" as const,
    },
  ];

  const weightUnitChoices: { key: WeightUnit; label: string }[] = [
    { key: "kg", label: t("onboarding.unitNames.kg") },
    { key: "lb", label: t("onboarding.unitNames.lb") },
    { key: "st", label: t("onboarding.unitNames.st") },
  ];

  const heightUnitChoices: { key: HeightUnit; label: string }[] = [
    { key: "cm", label: t("onboarding.unitNames.cm") },
    { key: "in", label: t("onboarding.unitNames.in") },
    { key: "ft", label: t("onboarding.unitNames.ft") },
  ];

  const ageUnitChoices: { key: AgeUnit; label: string }[] = [
    { key: "yrs", label: t("onboarding.unitNames.yrs") },
    { key: "birthYear", label: t("onboarding.unitNames.birthYear") },
    { key: "months", label: t("onboarding.unitNames.months") },
  ];

  const toggleUnitSelector = (field: Exclude<ActiveUnitSelector, null>) => {
    setActiveUnitSelector((current) => (current === field ? null : field));
  };

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
      <View className="flex-1 bg-white dark:bg-black">
        <View className="flex-1 px-4 pb-3 pt-2">
          {/* Top Navigation Bar: Step Indicator + Skip Button */}
          <View className="min-h-[40px] flex-row items-center justify-between px-1">
            <View className="rounded-full bg-gray-100 px-3 py-1.5 dark:bg-gray-800">
              <Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                {t("onboarding.stepIndicator", {
                  current: activeStep + 1,
                  total: ONBOARDING_SLIDES.length,
                })}
              </Text>
            </View>

            {!isLastSlide ? (
              <TouchableOpacity
                onPress={handleSkip}
                activeOpacity={0.75}
                className="flex-row items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-3.5 py-1.5 dark:border-gray-700 dark:bg-gray-800"
              >
                <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                  {t("onboarding.skip")}
                </Text>
                <Ionicons
                  name={skipChevronIcon}
                  size={14}
                  color={isDark ? "#E5E7EB" : "#374151"}
                />
              </TouchableOpacity>
            ) : (
              <View className="h-8" />
            )}
          </View>

          {/* Main Slides Pager */}
          <PagerView
            testID="onboarding-pager"
            ref={pagerRef}
            initialPage={0}
            style={{ flex: 1 }}
            onPageSelected={(e) => setActiveStep(e.nativeEvent.position)}
          >
            {ONBOARDING_SLIDES.map((slide, index) => {
              if (!slide.isMeasurements) {
                return (
                  <View
                    key={slide.id || index}
                    className="flex-1 items-center justify-between px-2 py-3"
                  >
                    <View className="w-full flex-1 items-center justify-center" />

                    <View className="w-full items-center gap-3 pb-3">
                      <View className="rounded-full bg-emerald-100/80 px-3.5 py-1 dark:bg-emerald-950/60">
                        <Text
                          style={{ fontSize: moderateScale(12) }}
                          className="text-center font-semibold text-emerald-700 dark:text-emerald-300"
                        >
                          {t(slide.subtitleKey)}
                        </Text>
                      </View>

                      <Text
                        style={{ fontSize: moderateScale(23) }}
                        className="text-center font-bold text-gray-900 dark:text-white"
                      >
                        {t(slide.titleKey)}
                      </Text>

                      {slide.descriptionKey && (
                        <Text
                          style={{ fontSize: moderateScale(14) }}
                          className="max-w-sm px-2 text-center leading-6 text-gray-600 dark:text-gray-300"
                        >
                          {t(slide.descriptionKey)}
                        </Text>
                      )}
                    </View>
                  </View>
                );
              }

              return (
                <View
                  key={slide.id || index}
                  className="flex-1 justify-center gap-2.5 px-1 py-1"
                >
                  {/* Header Section */}
                  <View className="items-center gap-1">
                    <Text
                      style={{ fontSize: moderateScale(20) }}
                      className="text-center font-bold text-gray-900 dark:text-white"
                    >
                      {t(slide.titleKey)}
                    </Text>
                    <View className="flex-row items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 dark:bg-gray-800">
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={14}
                        color="#10B981"
                      />
                      <Text className="text-center text-xs font-medium text-gray-600 dark:text-gray-300">
                        {t(slide.subtitleKey)}
                      </Text>
                    </View>
                  </View>

                    {/* Gender Card */}
                    <View className="gap-2 rounded-2xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-900/60">
                      <View className="flex-row items-center justify-between">
                        <Text className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                          {t("onboarding.slides.measurements.genderLabel")}
                        </Text>
                        <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                          {t("onboarding.slides.measurements.genderHint")}
                        </Text>
                      </View>

                      <View className="flex-row gap-2">
                        {genderOptions.map((item) => {
                          const isSelected = gender === item.key;
                          return (
                            <TouchableOpacity
                              key={item.key}
                              activeOpacity={0.8}
                              onPress={() => handleGenderSelect(item.key)}
                              className={`min-h-[50px] flex-1 items-center justify-center gap-1 rounded-xl border px-2 py-2 ${
                                isSelected
                                  ? "border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50"
                                  : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
                              }`}
                            >
                              <Ionicons
                                name={item.icon}
                                size={18}
                                color={
                                  isSelected
                                    ? "#10B981"
                                    : isDark
                                      ? "#9CA3AF"
                                      : "#6B7280"
                                }
                              />
                              <Text
                                numberOfLines={1}
                                className={`text-xs font-semibold ${
                                  isSelected
                                    ? "text-emerald-700 dark:text-emerald-300"
                                    : "text-gray-600 dark:text-gray-300"
                                }`}
                              >
                                {item.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>

                    {/* Body Measurements Scroll Pickers Card */}
                    <View className="gap-2.5 rounded-2xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-900/60">
                      <View className="flex-row gap-2.5">
                        {/* Weight Wheel Column */}
                        <View className="flex-1 gap-1.5">
                          <View className="flex-row items-center justify-between px-0.5">
                            <Text
                              numberOfLines={1}
                              className="text-xs font-semibold text-gray-700 dark:text-gray-300"
                            >
                              {weightLabel}
                            </Text>
                            <TouchableOpacity
                              onPress={() => toggleUnitSelector("weight")}
                              activeOpacity={0.75}
                              className={`flex-row items-center gap-0.5 rounded-md border px-1.5 py-0.5 ${
                                activeUnitSelector === "weight"
                                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
                                  : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
                              }`}
                            >
                              <Text className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                {t(`onboarding.units.${weightUnit}`)}
                              </Text>
                              <Ionicons
                                name={
                                  activeUnitSelector === "weight"
                                    ? "chevron-up"
                                    : "chevron-down"
                                }
                                size={11}
                                color="#10B981"
                              />
                            </TouchableOpacity>
                          </View>

                          <VerticalWheelPicker
                            unitKey={`weight-${weightUnit}`}
                            options={weightOptions}
                            selectedValue={selectedWeightDisplayValue}
                            onValueChange={handleWeightSelect}
                          />
                        </View>

                        {/* Height Wheel Column */}
                        <View className="flex-1 gap-1.5">
                          <View className="flex-row items-center justify-between px-0.5">
                            <Text
                              numberOfLines={1}
                              className="text-xs font-semibold text-gray-700 dark:text-gray-300"
                            >
                              {heightLabel}
                            </Text>
                            <TouchableOpacity
                              onPress={() => toggleUnitSelector("height")}
                              activeOpacity={0.75}
                              className={`flex-row items-center gap-0.5 rounded-md border px-1.5 py-0.5 ${
                                activeUnitSelector === "height"
                                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
                                  : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
                              }`}
                            >
                              <Text className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                {t(`onboarding.units.${heightUnit}`)}
                              </Text>
                              <Ionicons
                                name={
                                  activeUnitSelector === "height"
                                    ? "chevron-up"
                                    : "chevron-down"
                                }
                                size={11}
                                color="#10B981"
                              />
                            </TouchableOpacity>
                          </View>

                          <VerticalWheelPicker
                            unitKey={`height-${heightUnit}`}
                            options={heightOptions}
                            selectedValue={selectedHeightDisplayValue}
                            onValueChange={handleHeightSelect}
                          />
                        </View>

                        {/* Age Wheel Column */}
                        <View className="flex-1 gap-1.5">
                          <View className="flex-row items-center justify-between px-0.5">
                            <Text
                              numberOfLines={1}
                              className="text-xs font-semibold text-gray-700 dark:text-gray-300"
                            >
                              {ageLabel}
                            </Text>
                            <TouchableOpacity
                              onPress={() => toggleUnitSelector("age")}
                              activeOpacity={0.75}
                              className={`flex-row items-center gap-0.5 rounded-md border px-1.5 py-0.5 ${
                                activeUnitSelector === "age"
                                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
                                  : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
                              }`}
                            >
                              <Text className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                {t(`onboarding.units.${ageUnit}`)}
                              </Text>
                              <Ionicons
                                name={
                                  activeUnitSelector === "age"
                                    ? "chevron-up"
                                    : "chevron-down"
                                }
                                size={11}
                                color="#10B981"
                              />
                            </TouchableOpacity>
                          </View>

                          <VerticalWheelPicker
                            unitKey={`age-${ageUnit}`}
                            options={ageOptions}
                            selectedValue={selectedAgeDisplayValue}
                            onValueChange={handleAgeSelect}
                          />
                        </View>
                      </View>

                      {/* Expandable Unit Selector (appears only when user taps a unit chip) */}
                      {activeUnitSelector !== null && (
                        <View className="gap-1.5 rounded-xl border border-emerald-200 bg-white p-2.5 dark:border-emerald-800/60 dark:bg-gray-800">
                          <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                            {t(`onboarding.selectUnitFor.${activeUnitSelector}`)}
                          </Text>
                          <View className="flex-row flex-wrap gap-1.5">
                            {activeUnitSelector === "weight" &&
                              weightUnitChoices.map((choice) => {
                                const selected = weightUnit === choice.key;
                                return (
                                  <TouchableOpacity
                                    key={choice.key}
                                    activeOpacity={0.8}
                                    onPress={() =>
                                      handleWeightUnitChange(choice.key)
                                    }
                                    className={`rounded-lg border px-2.5 py-1.5 ${
                                      selected
                                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
                                        : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900"
                                    }`}
                                  >
                                    <Text
                                      className={`text-xs font-semibold ${
                                        selected
                                          ? "text-emerald-700 dark:text-emerald-300"
                                          : "text-gray-700 dark:text-gray-300"
                                      }`}
                                    >
                                      {choice.label}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}

                            {activeUnitSelector === "height" &&
                              heightUnitChoices.map((choice) => {
                                const selected = heightUnit === choice.key;
                                return (
                                  <TouchableOpacity
                                    key={choice.key}
                                    activeOpacity={0.8}
                                    onPress={() =>
                                      handleHeightUnitChange(choice.key)
                                    }
                                    className={`rounded-lg border px-2.5 py-1.5 ${
                                      selected
                                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
                                        : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900"
                                    }`}
                                  >
                                    <Text
                                      className={`text-xs font-semibold ${
                                        selected
                                          ? "text-emerald-700 dark:text-emerald-300"
                                          : "text-gray-700 dark:text-gray-300"
                                      }`}
                                    >
                                      {choice.label}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}

                            {activeUnitSelector === "age" &&
                              ageUnitChoices.map((choice) => {
                                const selected = ageUnit === choice.key;
                                return (
                                  <TouchableOpacity
                                    key={choice.key}
                                    activeOpacity={0.8}
                                    onPress={() =>
                                      handleAgeUnitChange(choice.key)
                                    }
                                    className={`rounded-lg border px-2.5 py-1.5 ${
                                      selected
                                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
                                        : "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900"
                                    }`}
                                  >
                                    <Text
                                      className={`text-xs font-semibold ${
                                        selected
                                          ? "text-emerald-700 dark:text-emerald-300"
                                          : "text-gray-700 dark:text-gray-300"
                                      }`}
                                    >
                                      {choice.label}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                          </View>
                        </View>
                      )}
                    </View>

                  {/* Daily Activity Level Slider (replaces initial calories banner) */}
                  <ActivityLevelSlider
                    value={activityLevel}
                    onChange={handleActivitySelect}
                  />
                </View>
              );
            })}
          </PagerView>

          {/* Green Page Progress Indicator positioned comfortably near bottom */}
          <View className="items-center pt-2">
            <Stepper
              steps={ONBOARDING_SLIDES.map((_, index) =>
                (index + 1).toString(),
              )}
              activeStep={activeStep}
            />
          </View>

          {/* Unified Bottom Action Buttons */}
          <View className="flex-row items-center gap-3 pt-2">
            {activeStep > 0 && (
              <TouchableOpacity
                onPress={handlePrev}
                activeOpacity={0.8}
                className="h-14 flex-1 flex-row items-center justify-center gap-1.5 rounded-2xl border border-gray-200 bg-gray-50 px-4 active:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:active:bg-gray-700"
              >
                <Ionicons
                  name={backArrowIcon}
                  size={18}
                  color={isDark ? "#E5E7EB" : "#374151"}
                />
                <Text className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                  {t("onboarding.previous")}
                </Text>
              </TouchableOpacity>
            )}

            {!isLastSlide ? (
              <TouchableOpacity
                onPress={handleNext}
                activeOpacity={0.85}
                className={`h-14 flex-row items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 shadow-sm active:bg-emerald-700 dark:bg-emerald-500 dark:active:bg-emerald-600 ${
                  activeStep > 0 ? "flex-[1.6]" : "flex-1"
                }`}
              >
                <Text className="text-base font-bold text-white">
                  {t("onboarding.next")}
                </Text>
                <Ionicons name={forwardArrowIcon} size={18} color="#FFFFFF" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={handleFinishAndStart}
                activeOpacity={0.85}
                className="h-14 flex-[2] flex-row items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 shadow-sm active:bg-emerald-700 dark:bg-emerald-500 dark:active:bg-emerald-600"
              >
                <Text className="text-base font-bold text-white">
                  {t("onboarding.startButton")}
                </Text>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={20}
                  color="#FFFFFF"
                />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
};

export default Onboarding;
