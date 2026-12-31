import React, { memo } from "react";
import { View } from "react-native";
import { useColorScheme } from "nativewind";
import {
  OverviewCalorieRingRow,
  OverviewMacroRow,
  OverviewQuietSummary,
  OverviewStatusRows,
} from "./OverviewMetrics";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { OverviewMedicalNotice, OverviewQuietToggle } from "./OverviewModeParts";
import { useOverviewController } from "./useOverviewController";

export type OverviewProps = {
  startDate: string;
  endDate: string;
};

const resolveShowSecondaryRow = (
  tokens: ReturnType<typeof useModeTokens>,
  precisionRow: boolean,
) =>
  tokens.showSecondaryInfo &&
  (precisionRow || tokens.detailLevel === "detailed");

const Overview = memo(function Overview({ startDate, endDate }: OverviewProps) {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { hideNumbers, toggleHideNumbers, showPrecisionSecondaryRow, metrics } =
    useOverviewController(startDate, endDate);
  const tokens = useModeTokens();
  const showSecondaryRow = resolveShowSecondaryRow(
    tokens,
    showPrecisionSecondaryRow,
  );

  const sections: Record<string, React.ReactNode> = {
    calorie: (
      <View key="calorie" testID="overview-section-calorie">
        <OverviewQuietToggle
          hideNumbers={hideNumbers}
          isDark={isDark}
          onPress={toggleHideNumbers}
        />
        {hideNumbers ? (
          <OverviewQuietSummary
            progressPct={metrics.progressPct}
            isOverGoal={metrics.isOverGoal}
          />
        ) : (
          <OverviewCalorieRingRow
            total={metrics.total}
            consumedCalories={metrics.consumedCalories}
            remainingAbs={metrics.remainingAbs}
            isOverGoal={metrics.isOverGoal}
          />
        )}
      </View>
    ),
    macros: tokens.showMacros ? (
      <View key="macros" testID="overview-section-macros">
        <OverviewMacroRow macroBars={metrics.macroBars} />
      </View>
    ) : null,
    status: (
      <View key="status" testID="overview-section-status">
        <OverviewStatusRows
          metrics={metrics}
          showPrecisionSecondaryRow={showSecondaryRow}
          hideNumbers={hideNumbers}
          fieldOrder={tokens.context.fieldOrder}
        />
      </View>
    ),
  };

  return (
    <View
      testID="overview-card"
      className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      {tokens.context.sectionOrder.map((sectionId) => sections[sectionId] ?? null)}
      <OverviewMedicalNotice />
    </View>
  );
});

export default Overview;
