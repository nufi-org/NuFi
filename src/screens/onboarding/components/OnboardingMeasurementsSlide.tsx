import ActivityLevelSlider from "@/src/components/ActivityLevelSlider";
import type { GoalPace, NutritionGoal } from "@/src/types/nutritionSystem";
import type {
  ActivityLevelKey,
  AgeUnit,
  HeightUnit,
  WeightUnit,
  WheelPickerOption,
} from "@/src/utils/measurementUnits";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import type { OnboardingSlide } from "../constants";
import { OnboardingGoalStep } from "./OnboardingGoalStep";
import { GenderSelectionCard } from "./measurements/GenderSelectionCard";
import { MeasurementWheelColumn } from "./measurements/MeasurementWheelColumn";
import { MeasurementsHeader } from "./measurements/MeasurementsHeader";
import { UnitSelectorPanel } from "./measurements/UnitSelectorPanel";
import type {
  ActiveUnitSelector,
  ActiveUnitValue,
} from "./measurements/types";

export type { ActiveUnitSelector } from "./measurements/types";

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

export const OnboardingMeasurementsSlide = (
  props: OnboardingMeasurementsSlideProps,
) => {
  const {
    slide, gender, activityLevel, goal, goalPace,
    weightUnit, heightUnit, ageUnit,
    weightOptions, heightOptions, ageOptions,
    selectedWeightDisplayValue, selectedHeightDisplayValue, selectedAgeDisplayValue,
    activeUnitSelector, onToggleUnitSelector, onGenderSelect,
    onWeightSelect, onHeightSelect, onAgeSelect,
    onWeightUnitChange, onHeightUnitChange, onAgeUnitChange,
    onActivitySelect, onGoalSelect, onGoalPaceSelect,
  } = props;
  const { t } = useTranslation();
  const selectedUnit: ActiveUnitValue =
    activeUnitSelector === "height"
      ? heightUnit
      : activeUnitSelector === "age"
        ? ageUnit
        : weightUnit;
  const handleUnitSelect = (unit: ActiveUnitValue) => {
    if (activeUnitSelector === "weight") {
      onWeightUnitChange(unit as WeightUnit);
    } else if (activeUnitSelector === "height") {
      onHeightUnitChange(unit as HeightUnit);
    } else if (activeUnitSelector === "age") {
      onAgeUnitChange(unit as AgeUnit);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      contentContainerClassName="flex-grow justify-center gap-2.5 px-1 py-1 pb-2"
    >
      <MeasurementsHeader
        titleKey={slide.titleKey}
        subtitleKey={slide.subtitleKey}
      />

      <GenderSelectionCard gender={gender} onGenderSelect={onGenderSelect} />

      <View className="gap-2.5 rounded-2xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-900/60">
        <View className="flex-row gap-2.5">
          <MeasurementWheelColumn
            label={t("updateUser.WEIGHT")}
            unitLabel={t(`onboarding.units.${weightUnit}`)}
            pickerKey={`weight-${weightUnit}`}
            options={weightOptions}
            selectedValue={selectedWeightDisplayValue}
            isUnitActive={activeUnitSelector === "weight"}
            onToggleUnit={() => onToggleUnitSelector("weight")}
            onValueChange={onWeightSelect}
          />
          <MeasurementWheelColumn
            label={t("updateUser.HEIGHT")}
            unitLabel={t(`onboarding.units.${heightUnit}`)}
            pickerKey={`height-${heightUnit}`}
            options={heightOptions}
            selectedValue={selectedHeightDisplayValue}
            isUnitActive={activeUnitSelector === "height"}
            onToggleUnit={() => onToggleUnitSelector("height")}
            onValueChange={onHeightSelect}
          />
          <MeasurementWheelColumn
            label={t("updateUser.AGE")}
            unitLabel={t(`onboarding.units.${ageUnit}`)}
            pickerKey={`age-${ageUnit}`}
            options={ageOptions}
            selectedValue={selectedAgeDisplayValue}
            isUnitActive={activeUnitSelector === "age"}
            onToggleUnit={() => onToggleUnitSelector("age")}
            onValueChange={onAgeSelect}
          />
        </View>

        {activeUnitSelector !== null ? (
          <UnitSelectorPanel
            activeSelector={activeUnitSelector}
            selectedUnit={selectedUnit}
            onSelectUnit={handleUnitSelect}
          />
        ) : null}
      </View>

      <ActivityLevelSlider value={activityLevel} onChange={onActivitySelect} />

      <OnboardingGoalStep
        goal={goal}
        goalPace={goalPace}
        onSelectGoal={onGoalSelect}
        onSelectGoalPace={onGoalPaceSelect}
      />
    </ScrollView>
  );
};
