import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type {
  BiologicalSex,
  DayOfWeek,
  DayScheduleEntry,
  MenstrualCyclePhase,
  WakeFeeling,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import {
  MultiSelectChips,
  NumericField,
  OptionChips,
  SectionCard,
  TextField,
} from "../FormControls";
import { SCALE_1_TO_5 } from "./scheduleViewModel";

interface DetailedStateNotesFieldsProps {
  selectedDay: DayOfWeek;
  sex: BiologicalSex;
  exec: DayScheduleEntry["executionLog"];
  wakeOptions: { value: WakeFeeling; label: string }[];
  phaseOptions: { value: MenstrualCyclePhase; label: string }[];
  onUpdateExec: (patch: Partial<DayScheduleEntry["executionLog"]>) => void;
}

const DetailedStateNotesFields = memo(function DetailedStateNotesFields({
  selectedDay,
  sex,
  exec,
  wakeOptions,
  phaseOptions,
  onUpdateExec,
}: DetailedStateNotesFieldsProps) {
  const { t } = useTranslation();
  return (
    <View
      key={`notes-${selectedDay}`}
      className="gap-3 border-t border-gray-200 pt-3 dark:border-zinc-800"
    >
      <TextField
        label={t("nutritionSystem.schedule.adjustmentNotes")}
        value={exec.adjustmentNotes ?? ""}
        onChangeText={(adjustmentNotes) => onUpdateExec({ adjustmentNotes })}
        commitOnBlurOrSubmit
      />
      <View className="flex-row gap-2.5">
        <View className="flex-1">
          <NumericField
            label={t("nutritionSystem.schedule.sleepHours")}
            value={exec.sleepHours ?? null}
            decimal={true}
            min={0}
            max={16}
            placeholder="7.5"
            onChangeNumber={(v) => onUpdateExec({ sleepHours: v ?? 0 })}
          />
        </View>
        <View className="flex-1">
          <NumericField
            label={t("nutritionSystem.schedule.mealsCompleted")}
            value={exec.mealsCompleted ?? null}
            decimal={false}
            min={0}
            max={10}
            placeholder="4"
            onChangeNumber={(v) => onUpdateExec({ mealsCompleted: v ?? 0 })}
          />
        </View>
      </View>
      <OptionChips<string>
        label={t("nutritionSystem.schedule.sleepQuality")}
        value={exec.sleepQuality ? String(exec.sleepQuality) : ""}
        onChange={(v) =>
          onUpdateExec({ sleepQuality: Number(v) as 1 | 2 | 3 | 4 | 5 })
        }
        options={SCALE_1_TO_5}
      />
      <OptionChips<WakeFeeling>
        label={t("nutritionSystem.schedule.wakeFeeling")}
        value={(exec.wakeFeeling ?? "neutral") as WakeFeeling}
        onChange={(wakeFeeling) => onUpdateExec({ wakeFeeling })}
        options={wakeOptions}
      />
      <OptionChips<string>
        label={t("nutritionSystem.schedule.energyLevel")}
        value={exec.energyLevel ? String(exec.energyLevel) : ""}
        onChange={(v) =>
          onUpdateExec({ energyLevel: Number(v) as 1 | 2 | 3 | 4 | 5 })
        }
        options={SCALE_1_TO_5}
      />
      <OptionChips<string>
        label={t("nutritionSystem.schedule.overallDayQuality")}
        value={exec.overallDayQuality ? String(exec.overallDayQuality) : ""}
        onChange={(v) =>
          onUpdateExec({ overallDayQuality: Number(v) as 1 | 2 | 3 | 4 | 5 })
        }
        options={SCALE_1_TO_5}
      />
      <TextField
        label={t("nutritionSystem.schedule.headachesOrSymptoms")}
        value={exec.headachesOrSymptoms ?? ""}
        onChangeText={(headachesOrSymptoms) =>
          onUpdateExec({ headachesOrSymptoms })
        }
        commitOnBlurOrSubmit
      />
      <TextField
        label={t("nutritionSystem.schedule.caffeineTiming")}
        value={exec.caffeineTiming ?? ""}
        onChangeText={(caffeineTiming) => onUpdateExec({ caffeineTiming })}
        commitOnBlurOrSubmit
      />
      <TextField
        label={t("nutritionSystem.schedule.mealTimingNotes")}
        value={exec.mealTimingNotes ?? ""}
        onChangeText={(mealTimingNotes) => onUpdateExec({ mealTimingNotes })}
        commitOnBlurOrSubmit
      />
      {sex === "female" ? (
        <OptionChips<MenstrualCyclePhase>
          label={t("nutritionSystem.schedule.menstrualPhase")}
          value={exec.menstrualCyclePhase ?? "not_applicable"}
          onChange={(menstrualCyclePhase) =>
            onUpdateExec({ menstrualCyclePhase })
          }
          options={phaseOptions}
        />
      ) : null}
    </View>
  );
});

interface ScheduleStateTagsDrawerProps {
  selectedDay: DayOfWeek;
  sex: BiologicalSex;
  exec: DayScheduleEntry["executionLog"];
  expanded: boolean;
  showDetailedNotes: boolean;
  tagOptions: { value: string; label: string }[];
  wakeOptions: { value: WakeFeeling; label: string }[];
  phaseOptions: { value: MenstrualCyclePhase; label: string }[];
  onToggleDrawer: () => void;
  onToggleDetailedNotes: () => void;
  onToggleTag: (tag: string) => void;
  onUpdateExec: (patch: Partial<DayScheduleEntry["executionLog"]>) => void;
}

export const ScheduleStateTagsDrawer = memo(function ScheduleStateTagsDrawer(
  props: ScheduleStateTagsDrawerProps,
) {
  const { t } = useTranslation();
  const activeTags = props.exec.stateTags ?? [];
  const toggleTitle = t("nutritionSystem.schedule.optionalStateToggle", {
    count: activeTags.length,
  });

  return (
    <FocusHighlight id="schedule-state-tags">
      <SectionCard
        title={t("nutritionSystem.schedule.executionLogTitle")}
        subtitle={t("nutritionSystem.schedule.optionalStateHint")}
      >
        <Pressable
          testID="schedule-state-tags-toggle"
          accessibilityRole="button"
          accessibilityLabel={toggleTitle}
          accessibilityState={{ expanded: props.expanded }}
          onPress={props.onToggleDrawer}
          className="flex-row items-center justify-between rounded-xl border border-gray-300 bg-white px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">
            {toggleTitle}
          </Text>
          <Ionicons
            name={props.expanded ? "chevron-up" : "chevron-down"}
            size={18}
            color="#6B7280"
          />
        </Pressable>

        {props.expanded ? (
          <View className="gap-3 pt-1">
            <MultiSelectChips
              label={t("nutritionSystem.schedule.quickTagsLabel")}
              selectedValues={activeTags}
              onToggle={props.onToggleTag}
              options={props.tagOptions}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: props.showDetailedNotes }}
              onPress={props.onToggleDetailedNotes}
              className="items-center rounded-xl border border-dashed border-gray-300 py-2 dark:border-zinc-700"
            >
              <Text className="text-xs font-semibold text-emerald-700 dark:text-lime-400">
                {props.showDetailedNotes
                  ? t("nutritionSystem.schedule.hideDetailedStateBtn")
                  : t("nutritionSystem.schedule.showDetailedStateBtn")}
              </Text>
            </Pressable>
            {props.showDetailedNotes ? (
              <DetailedStateNotesFields
                selectedDay={props.selectedDay}
                sex={props.sex}
                exec={props.exec}
                wakeOptions={props.wakeOptions}
                phaseOptions={props.phaseOptions}
                onUpdateExec={props.onUpdateExec}
              />
            ) : null}
          </View>
        ) : null}
      </SectionCard>
    </FocusHighlight>
  );
});
