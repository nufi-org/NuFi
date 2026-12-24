import { memo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  CorePhysiologyProfile,
  Tier2DailyWorkLevel,
  Tier2EatingHabit,
  Tier2ExerciseIntensity,
  Tier2ExerciseType,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { NoticeBanner, OptionChips, SectionCard } from "../FormControls";
import type { YesNoValue } from "./recommendedTierViewModel";

interface ActivityCardProps {
  doesExercise: boolean;
  exerciseType: Tier2ExerciseType;
  exerciseIntensity: Tier2ExerciseIntensity;
  dailyWorkLevel: Tier2DailyWorkLevel;
  yesNoOptions: { value: YesNoValue; label: string }[];
  exerciseTypeOptions: { value: Tier2ExerciseType; label: string }[];
  exerciseIntensityOptions: { value: Tier2ExerciseIntensity; label: string }[];
  workLevelOptions: { value: Tier2DailyWorkLevel; label: string }[];
  onUpdate: (patch: Partial<CorePhysiologyProfile>) => void;
}

export const RecommendedActivityCard = memo(function RecommendedActivityCard(
  props: ActivityCardProps,
) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="recommended-activity">
      <SectionCard
        title={t("nutritionSystem.recommended.activityWorkTitle")}
        subtitle={t("nutritionSystem.recommended.activityWorkSubtitle")}
      >
        <OptionChips<YesNoValue>
          label={t("nutritionSystem.recommended.exerciseQuestion")}
          value={props.doesExercise ? "yes" : "no"}
          onChange={(val) => props.onUpdate({ doesExercise: val === "yes" })}
          options={props.yesNoOptions}
        />
        {props.doesExercise ? (
          <View className="gap-3 rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <OptionChips<Tier2ExerciseType>
              label={t("nutritionSystem.recommended.exerciseTypeLabel")}
              value={props.exerciseType}
              onChange={(exerciseType) => props.onUpdate({ exerciseType })}
              options={props.exerciseTypeOptions}
            />
            <OptionChips<Tier2ExerciseIntensity>
              label={t("nutritionSystem.recommended.exerciseIntensityLabel")}
              value={props.exerciseIntensity}
              onChange={(exerciseIntensity) =>
                props.onUpdate({ exerciseIntensity })
              }
              options={props.exerciseIntensityOptions}
            />
          </View>
        ) : null}
        <OptionChips<Tier2DailyWorkLevel>
          label={t("nutritionSystem.recommended.dailyWorkQuestion")}
          value={props.dailyWorkLevel}
          onChange={(dailyWorkLevel) => props.onUpdate({ dailyWorkLevel })}
          options={props.workLevelOptions}
        />
      </SectionCard>
    </FocusHighlight>
  );
});

interface DietCardProps {
  currentEatingHabit: Tier2EatingHabit;
  dietInsightKey: string;
  eatingHabitOptions: { value: Tier2EatingHabit; label: string }[];
  onUpdate: (patch: Partial<CorePhysiologyProfile>) => void;
}

export const RecommendedDietCard = memo(function RecommendedDietCard(
  props: DietCardProps,
) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="recommended-diet">
      <SectionCard
        title={t("nutritionSystem.recommended.dietTitle")}
        subtitle={t("nutritionSystem.recommended.dietSubtitle")}
      >
        <OptionChips<Tier2EatingHabit>
          value={props.currentEatingHabit}
          onChange={(currentEatingHabit) =>
            props.onUpdate({ currentEatingHabit })
          }
          options={props.eatingHabitOptions}
        />
        <NoticeBanner
          tone={
            props.currentEatingHabit === "frequent_fast_food"
              ? "warning"
              : "info"
          }
          body={t(props.dietInsightKey)}
        />
      </SectionCard>
    </FocusHighlight>
  );
});
