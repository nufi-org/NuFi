import { memo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type { DayOfWeek } from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import BedtimePickerField from "@/src/components/BedtimePickerField";
import type { NutritionExpandKey } from "@/src/utils/navigation/focusTarget";
import { ScheduleOverviewCard } from "./schedule/ScheduleOverviewCard";
import { ScheduleStateTagsDrawer } from "./schedule/ScheduleStateTagsDrawer";
import { ScheduleWorkoutDrawer } from "./schedule/ScheduleWorkoutDrawer";
import { useScheduleController } from "./schedule/useScheduleController";

interface ScheduleSectionProps {
  focusDay?: DayOfWeek;
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}

const ScheduleSection = memo(function ScheduleSection({
  focusDay,
  focusExpand,
  focusNonce,
}: ScheduleSectionProps) {
  const { t } = useTranslation();
  const c = useScheduleController({ focusDay, focusExpand, focusNonce });

  return (
    <View className="gap-4">
      <ScheduleOverviewCard
        selectedDay={c.selectedDay}
        dayTiers={c.dayTiers}
        exertionTier={c.dayEntry.exertionTier}
        adherenceStatus={c.dayEntry.executionLog.adherenceStatus}
        relativeWeight={c.dayEnergy.relativeWeight}
        adherenceMultiplier={c.dayEnergy.adherenceMultiplier}
        totalDayTdeeKcal={c.dayEnergy.totalDayTdeeKcal}
        targetKcal={c.dayMacros.targetKcal}
        carbsGrams={c.dayMacros.carbsGrams}
        scheduleBaselineMode={c.scheduleBaselineMode}
        pendingConflicts={c.pendingConflicts}
        exertionOptions={c.options.exertionOptions}
        adherenceOptions={c.options.adherenceOptions}
        onSelectDay={c.handleSelectDay}
        onChangeExertion={(exertionTier) =>
          c.handleUpdateSchedule({ exertionTier })
        }
        onChangeAdherence={(adherenceStatus) =>
          c.handleUpdateExec({ adherenceStatus })
        }
        onToggleBaselineMode={c.handleToggleBaselineMode}
        onCopyToTraining={c.handleCopyToTraining}
        onCopyToRest={c.handleCopyToRest}
        onCopyFromPrev={c.handleCopyFromPrev}
      />

      <FocusHighlight id="schedule-bedtime">
        <BedtimePickerField
          testIDPrefix="schedule-bedtime"
          title={t("nutritionSystem.bedtime.title")}
          subtitle={t("nutritionSystem.bedtime.scheduleSubtitle", {
            day: t(`nutritionSystem.schedule.fullDays.${c.selectedDay}`),
          })}
          value={c.dayEntry.executionLog.usualBedtime ?? null}
          fallbackValue={c.fallbackBedtime}
          hasCustomValue={Boolean(c.dayEntry.executionLog.usualBedtime)}
          sourceBadgeText={c.bedtimeBadges.sourceBadgeText}
          resetLabel={c.bedtimeBadges.resetLabel}
          onChangeBedtime={(usualBedtime) =>
            c.handleUpdateExec({ usualBedtime })
          }
        />
      </FocusHighlight>

      <ScheduleWorkoutDrawer
        selectedDay={c.selectedDay}
        dayEntry={c.dayEntry}
        expanded={c.showWorkoutDetails}
        tierHasTraining={c.tierHasTraining}
        workOptions={c.options.workOptions}
        walkingOptions={c.options.walkingOptions}
        effortOptions={c.options.effortOptions}
        timingOptions={c.options.timingOptions}
        onToggle={c.toggleWorkoutDetails}
        onUpdate={c.handleUpdateSchedule}
      />

      <ScheduleStateTagsDrawer
        selectedDay={c.selectedDay}
        sex={c.sex}
        exec={c.dayEntry.executionLog}
        expanded={c.showStateTagsDrawer}
        showDetailedNotes={c.showDetailedNotes}
        tagOptions={c.options.tagOptions}
        wakeOptions={c.options.wakeOptions}
        phaseOptions={c.options.phaseOptions}
        onToggleDrawer={c.toggleStateTagsDrawer}
        onToggleDetailedNotes={c.toggleDetailedNotes}
        onToggleTag={c.handleToggleTag}
        onUpdateExec={c.handleUpdateExec}
      />
    </View>
  );
});

export default ScheduleSection;
