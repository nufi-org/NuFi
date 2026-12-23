import ActivityLevelSlider from "@/src/components/ActivityLevelSlider";
import VerticalWheelPicker from "@/src/components/VerticalWheelPicker";
import type { GoalPace, NutritionGoal } from "@/src/types/nutritionSystem";
import type {
  ActivityLevelKey,
  AgeUnit,
  HeightUnit,
  WeightUnit,
  WheelPickerOption,
} from "@/src/utils/measurementUnits";
import { moderateScale } from "@/src/utils/scaling";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import type { OnboardingSlide } from "../constants";
import { OnboardingGoalStep } from "./OnboardingGoalStep";

export type ActiveUnitSelector = "weight" | "height" | "age" | null;

export type OnboardingMeasurementsSlideProps = {
  slide: OnboardingSlide;
  gender: string;
  activityLevel: ActivityLevelKey;
  goal: NutritionGoal;
  goalPace: GoalPace;
  weightUnit: WeightUnit;
  heightUnit: HeightUnit;
  ageUnit: AgeUnit;
  weightOptions: WheelPickerOption[];
  heightOptions: WheelPickerOption[];
  ageOptions: WheelPickerOption[];
  selectedWeightDisplayValue: number;
  selectedHeightDisplayValue: number;
  selectedAgeDisplayValue: number;
  activeUnitSelector: ActiveUnitSelector;
  onToggleUnitSelector: (field: Exclude<ActiveUnitSelector, null>) => void;
  onGenderSelect: (gender: string) => void;
  onWeightSelect: (value: number) => void;
  onHeightSelect: (value: number) => void;
  onAgeSelect: (value: number) => void;
  onWeightUnitChange: (unit: WeightUnit) => void;
  onHeightUnitChange: (unit: HeightUnit) => void;
  onAgeUnitChange: (unit: AgeUnit) => void;
  onActivitySelect: (level: ActivityLevelKey) => void;
  onGoalSelect: (goal: NutritionGoal) => void;
  onGoalPaceSelect: (pace: GoalPace) => void;
};

export const OnboardingMeasurementsSlide = ({
  slide,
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
  onToggleUnitSelector,
  onGenderSelect,
  onWeightSelect,
  onHeightSelect,
  onAgeSelect,
  onWeightUnitChange,
  onHeightUnitChange,
  onAgeUnitChange,
  onActivitySelect,
  onGoalSelect,
  onGoalPaceSelect,
}: OnboardingMeasurementsSlideProps) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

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

  return (
    <ScrollView
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      contentContainerClassName="flex-grow justify-center gap-2.5 px-1 py-1 pb-2"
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
                onPress={() => onGenderSelect(item.key)}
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
                    isSelected ? "#10B981" : isDark ? "#9CA3AF" : "#6B7280"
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
                {t("updateUser.WEIGHT")}
              </Text>
              <TouchableOpacity
                onPress={() => onToggleUnitSelector("weight")}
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
              onValueChange={onWeightSelect}
            />
          </View>

          {/* Height Wheel Column */}
          <View className="flex-1 gap-1.5">
            <View className="flex-row items-center justify-between px-0.5">
              <Text
                numberOfLines={1}
                className="text-xs font-semibold text-gray-700 dark:text-gray-300"
              >
                {t("updateUser.HEIGHT")}
              </Text>
              <TouchableOpacity
                onPress={() => onToggleUnitSelector("height")}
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
              onValueChange={onHeightSelect}
            />
          </View>

          {/* Age Wheel Column */}
          <View className="flex-1 gap-1.5">
            <View className="flex-row items-center justify-between px-0.5">
              <Text
                numberOfLines={1}
                className="text-xs font-semibold text-gray-700 dark:text-gray-300"
              >
                {t("updateUser.AGE")}
              </Text>
              <TouchableOpacity
                onPress={() => onToggleUnitSelector("age")}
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
                    activeUnitSelector === "age" ? "chevron-up" : "chevron-down"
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
              onValueChange={onAgeSelect}
            />
          </View>
        </View>

        {/* Expandable Unit Selector */}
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
                      onPress={() => onWeightUnitChange(choice.key)}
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
                      onPress={() => onHeightUnitChange(choice.key)}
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
                      onPress={() => onAgeUnitChange(choice.key)}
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

      {/* Daily Activity Level Slider */}
      <ActivityLevelSlider value={activityLevel} onChange={onActivitySelect} />

      {/* Goal & Pace Step 4 Selector */}
      <OnboardingGoalStep
        goal={goal}
        goalPace={goalPace}
        onSelectGoal={onGoalSelect}
        onSelectGoalPace={onGoalPaceSelect}
      />
    </ScrollView>
  );
};
