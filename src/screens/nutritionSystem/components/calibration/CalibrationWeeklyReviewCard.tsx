import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { SectionCard } from "../FormControls";
import type { DailyStateTag } from "@/src/types/nutritionSystem";
import type { summarizeWeeklyScheduleState } from "@/src/utils/nutritionSystem";

export function CalibrationWeeklyReviewCard({
  weeklySummary,
  activeSummaryTags,
}: {
  weeklySummary: ReturnType<typeof summarizeWeeklyScheduleState>;
  activeSummaryTags: readonly [DailyStateTag, number][];
}) {
  const { t } = useTranslation();
  const formatWeeklyTagBadge = (tag: DailyStateTag, count: number) =>
    `${t(`nutritionSystem.schedule.tags.${tag}`)} (${count})`;
  return (
    <FocusHighlight id="calibration-weekly-review">
      <SectionCard
        title={t("nutritionSystem.calibration.weeklyReviewStateTitle")}
        subtitle={t("nutritionSystem.calibration.weeklyAdherenceRow", {
          planned: weeklySummary.adherenceCounts.as_planned,
          adjusted: weeklySummary.adherenceCounts.adjusted,
          missed: weeklySummary.adherenceCounts.missed,
          notes: weeklySummary.notesDaysCount,
        })}
      >
        {activeSummaryTags.length > 0 ? (
          <View className="flex-row flex-wrap gap-1.5">
            {activeSummaryTags.map(([tag, count]) => (
              <View
                key={tag}
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 dark:border-emerald-800 dark:bg-emerald-950/40"
              >
                <Text className="text-xs font-medium text-emerald-900 dark:text-emerald-200">
                  {formatWeeklyTagBadge(tag, count)}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text className="text-xs text-gray-500 dark:text-gray-400">
            {t("nutritionSystem.calibration.weeklyNoTagsNotice")}
          </Text>
        )}
      </SectionCard>
    </FocusHighlight>
  );
}
