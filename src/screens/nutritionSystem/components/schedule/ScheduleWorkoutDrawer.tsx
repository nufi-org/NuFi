import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type {
  DayOfWeek,
  DayScheduleEntry,
  EffortMethod,
  WalkingPace,
  WorkMovementLevel,
  WorkoutTiming,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import {
  NumericField,
  OptionChips,
  SectionCard,
  TextField,
} from "../FormControls";

interface TrainingDetailsFieldsProps {
  dayEntry: DayScheduleEntry;
  effortOptions: { value: EffortMethod; label: string }[];
  timingOptions: { value: WorkoutTiming; label: string }[];
  onUpdate: (patch: Partial<DayScheduleEntry>) => void;
}

const TrainingDetailsFields = memo(function TrainingDetailsFields({
  dayEntry,
  effortOptions,
  timingOptions,
  onUpdate,
}: TrainingDetailsFieldsProps) {
  const { t } = useTranslation();
  return (
    <View className="gap-3 border-t border-gray-200 pt-3 dark:border-zinc-800">
      <TextField
        label={t("nutritionSystem.schedule.sportType")}
        value={dayEntry.sportType ?? ""}
        onChangeText={(sportType) => onUpdate({ sportType })}
        placeholder={t("nutritionSystem.schedule.sportTypePlaceholder")}
        commitOnBlurOrSubmit
      />
      <TextField
        label={t("nutritionSystem.schedule.targetMuscles")}
        value={dayEntry.targetMuscles ?? ""}
        onChangeText={(targetMuscles) => onUpdate({ targetMuscles })}
        placeholder={t("nutritionSystem.schedule.targetMusclesPlaceholder")}
        commitOnBlurOrSubmit
      />
      <OptionChips<EffortMethod>
        label={t("nutritionSystem.schedule.effortMethod")}
        value={dayEntry.effortMethod}
        onChange={(effortMethod) => onUpdate({ effortMethod })}
        options={effortOptions}
      />
      <View className="flex-row gap-2.5">
        <View className="flex-1">
          <NumericField
            label={t("nutritionSystem.schedule.setsCount")}
            value={dayEntry.setsCount ?? null}
            decimal={false}
            min={0}
            max={60}
            placeholder="14"
            onChangeNumber={(setsCount) => onUpdate({ setsCount: setsCount ?? 0 })}
          />
        </View>
        <View className="flex-1">
          <NumericField
            label={t("nutritionSystem.schedule.trainingDurationMin")}
            value={dayEntry.trainingDurationMinutes ?? null}
            decimal={false}
            min={0}
            max={360}
            placeholder="55"
            onChangeNumber={(v) =>
              onUpdate({ trainingDurationMinutes: v ?? 0 })
            }
          />
        </View>
      </View>
      <OptionChips<WorkoutTiming>
        label={t("nutritionSystem.schedule.workoutTiming")}
        value={dayEntry.workoutTiming}
        onChange={(workoutTiming) => onUpdate({ workoutTiming })}
        options={timingOptions}
      />
    </View>
  );
});

interface ScheduleWorkoutDrawerProps {
  selectedDay: DayOfWeek;
  dayEntry: DayScheduleEntry;
  expanded: boolean;
  tierHasTraining: boolean;
  workOptions: { value: WorkMovementLevel; label: string }[];
  walkingOptions: { value: WalkingPace; label: string }[];
  effortOptions: { value: EffortMethod; label: string }[];
  timingOptions: { value: WorkoutTiming; label: string }[];
  onToggle: () => void;
  onUpdate: (patch: Partial<DayScheduleEntry>) => void;
}

export const ScheduleWorkoutDrawer = memo(function ScheduleWorkoutDrawer(
  props: ScheduleWorkoutDrawerProps,
) {
  const { t } = useTranslation();
  const title = t("nutritionSystem.schedule.optionalDetailsToggle");
  return (
    <FocusHighlight id="schedule-workout-details">
      <SectionCard
        title={title}
        subtitle={t("nutritionSystem.schedule.optionalDetailsHint")}
      >
        <Pressable
          testID="schedule-workout-toggle"
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded: props.expanded }}
          onPress={props.onToggle}
          className="flex-row items-center justify-between rounded-xl border border-gray-300 bg-white px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">
            {title}
          </Text>
          <Ionicons
            name={props.expanded ? "chevron-up" : "chevron-down"}
            size={18}
            color="#6B7280"
          />
        </Pressable>

        {props.expanded ? (
          <View key={`workout-${props.selectedDay}`} className="gap-3 pt-1">
            <OptionChips<WorkMovementLevel>
              label={t("nutritionSystem.schedule.workMovement")}
              value={props.dayEntry.workMovement}
              onChange={(workMovement) => props.onUpdate({ workMovement })}
              options={props.workOptions}
            />
            <View className="flex-row gap-2.5">
              <View className="flex-1">
                <NumericField
                  label={t("nutritionSystem.schedule.nonExerciseSteps")}
                  value={props.dayEntry.nonExerciseSteps ?? null}
                  decimal={false}
                  min={0}
                  max={40000}
                  placeholder="6000"
                  onChangeNumber={(v) =>
                    props.onUpdate({ nonExerciseSteps: v ?? 0 })
                  }
                />
              </View>
              <View className="flex-1">
                <NumericField
                  label={t("nutritionSystem.schedule.mandatoryWalkingMin")}
                  value={props.dayEntry.mandatoryWalkingMinutes ?? null}
                  decimal={false}
                  min={0}
                  max={300}
                  placeholder="30"
                  onChangeNumber={(v) =>
                    props.onUpdate({ mandatoryWalkingMinutes: v ?? 0 })
                  }
                />
              </View>
            </View>
            <OptionChips<WalkingPace>
              label={t("nutritionSystem.schedule.walkingPace")}
              value={props.dayEntry.walkingPace}
              onChange={(walkingPace) => props.onUpdate({ walkingPace })}
              options={props.walkingOptions}
            />
            {props.tierHasTraining ? (
              <TrainingDetailsFields
                dayEntry={props.dayEntry}
                effortOptions={props.effortOptions}
                timingOptions={props.timingOptions}
                onUpdate={props.onUpdate}
              />
            ) : null}
          </View>
        ) : null}
      </SectionCard>
    </FocusHighlight>
  );
});
