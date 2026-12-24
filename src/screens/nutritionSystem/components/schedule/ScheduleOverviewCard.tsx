import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DAYS_OF_WEEK } from "@/src/utils/nutritionSystem";
import type {
  AdherenceStatus,
  DayExertionTier,
  DayOfWeek,
  NutritionAuditReason,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { formatPendingConflictsBody } from "../../shared/medicalNotice";
import { NoticeBanner, OptionChips, SectionCard } from "../FormControls";
import { DaySelectorPill } from "./DaySelectorPill";

interface ScheduleOverviewCardProps {
  selectedDay: DayOfWeek;
  dayTiers: DayExertionTier[];
  exertionTier: DayExertionTier;
  adherenceStatus: AdherenceStatus;
  relativeWeight: number;
  adherenceMultiplier: number;
  totalDayTdeeKcal: number;
  targetKcal: number;
  carbsGrams: number;
  scheduleBaselineMode: "isolated" | "rebalanced";
  pendingConflicts: NutritionAuditReason[];
  exertionOptions: { value: DayExertionTier; label: string }[];
  adherenceOptions: { value: AdherenceStatus; label: string }[];
  onSelectDay: (day: DayOfWeek) => void;
  onChangeExertion: (exertionTier: DayExertionTier) => void;
  onChangeAdherence: (adherenceStatus: AdherenceStatus) => void;
  onToggleBaselineMode: () => void;
  onCopyToTraining: () => void;
  onCopyToRest: () => void;
  onCopyFromPrev: () => void;
}

const QuickCopyButton = memo(function QuickCopyButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
    >
      <Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">
        {label}
      </Text>
    </Pressable>
  );
});

export const ScheduleOverviewCard = memo(function ScheduleOverviewCard(
  props: ScheduleOverviewCardProps,
) {
  const { t } = useTranslation();
  const isRebalanced = props.scheduleBaselineMode === "rebalanced";
  const adherencePctDisplay = Math.round(props.adherenceMultiplier * 100);

  return (
    <FocusHighlight id="schedule-day">
      <SectionCard title={t("nutritionSystem.schedule.title")}>
        <View className="flex-row flex-wrap gap-1.5">
          {DAYS_OF_WEEK.map((day, idx) => (
            <DaySelectorPill
              key={day}
              day={day}
              label={t(`nutritionSystem.schedule.days.${day}`)}
              tier={props.dayTiers[idx]}
              active={day === props.selectedDay}
              onSelect={props.onSelectDay}
            />
          ))}
        </View>

        <OptionChips<DayExertionTier>
          label={t("nutritionSystem.schedule.exertionTierTitle")}
          value={props.exertionTier}
          onChange={props.onChangeExertion}
          options={props.exertionOptions}
        />

        <OptionChips<AdherenceStatus>
          label={t("nutritionSystem.schedule.adherenceStatus")}
          value={props.adherenceStatus}
          onChange={props.onChangeAdherence}
          options={props.adherenceOptions}
        />

        <NoticeBanner
          tone="success"
          title={t(`nutritionSystem.schedule.fullDays.${props.selectedDay}`)}
          body={t("nutritionSystem.schedule.daySnapshot", {
            weight: props.relativeWeight.toFixed(2),
            adh: adherencePctDisplay,
            tdee: props.totalDayTdeeKcal,
            target: props.targetKcal,
            carbs: props.carbsGrams,
          })}
        />

        <View className="flex-row items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
          <View className="flex-1 gap-0.5">
            <Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">
              {isRebalanced
                ? t("nutritionSystem.schedule.baselineRebalancedLabel")
                : t("nutritionSystem.schedule.baselineIsolatedLabel")}
            </Text>
            <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
              {t("nutritionSystem.schedule.rebalanceHint")}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={props.onToggleBaselineMode}
            className="rounded-lg border border-emerald-600 px-2.5 py-1.5 dark:border-lime-500"
          >
            <Text className="text-xs font-bold text-emerald-700 dark:text-lime-400">
              {isRebalanced
                ? t("nutritionSystem.schedule.resetIsolatedBtn")
                : t("nutritionSystem.schedule.rebalanceWeekBtn")}
            </Text>
          </Pressable>
        </View>

        {props.pendingConflicts.length > 0 ? (
          <NoticeBanner
            tone="warning"
            title={t("nutritionSystem.conflicts.needsConfirmationTitle")}
            body={formatPendingConflictsBody(props.pendingConflicts, t)}
          />
        ) : null}

        <View className="gap-1.5">
          <Text className="text-xs font-semibold text-gray-600 dark:text-gray-400">
            {t("nutritionSystem.schedule.quickCopyTitle")}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <QuickCopyButton
              label={t("nutritionSystem.schedule.copyToAllTraining")}
              onPress={props.onCopyToTraining}
            />
            <QuickCopyButton
              label={t("nutritionSystem.schedule.copyToRest")}
              onPress={props.onCopyToRest}
            />
            <QuickCopyButton
              label={t("nutritionSystem.schedule.copyFromPrev")}
              onPress={props.onCopyFromPrev}
            />
          </View>
        </View>
      </SectionCard>
    </FocusHighlight>
  );
});
