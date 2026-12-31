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

  return (
    <View
      testID="overview-card"
      className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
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
      {tokens.showMacros ? (
        <OverviewMacroRow macroBars={metrics.macroBars} />
      ) : null}
      <OverviewStatusRows
        metrics={metrics}
        showPrecisionSecondaryRow={showSecondaryRow}
        hideNumbers={hideNumbers}
      />
      <OverviewMedicalNotice />
    </View>
  );
});

export default Overview;
