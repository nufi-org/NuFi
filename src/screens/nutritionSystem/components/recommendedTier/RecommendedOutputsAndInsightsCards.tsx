import { memo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { MetricRow, NoticeBanner, SectionCard } from "../FormControls";
import type { MetricRowDescriptor } from "./recommendedTierViewModel";

const MetricRowGroup = memo(function MetricRowGroup({
  rows,
}: {
  rows: MetricRowDescriptor[];
}) {
  return (
    <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
      {rows.map((row) => (
        <MetricRow
          key={row.key}
          label={row.label}
          value={row.value}
          highlight={row.highlight}
          isLast={row.isLast}
        />
      ))}
    </View>
  );
});

export const RecommendedOutputsCard = memo(function RecommendedOutputsCard({
  energyRows,
  macroRows,
  safetyBoundsApplied,
}: {
  energyRows: MetricRowDescriptor[];
  macroRows: MetricRowDescriptor[];
  safetyBoundsApplied: boolean;
}) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="recommended-outputs">
      <SectionCard
        title={t("nutritionSystem.recommended.outputsTitle")}
        subtitle={t("nutritionSystem.recommended.outputsSubtitle")}
      >
        <MetricRowGroup rows={energyRows} />
        {safetyBoundsApplied ? (
          <NoticeBanner
            tone="warning"
            body={t("nutritionSystem.macros.safetyBoundsNotice")}
          />
        ) : null}
        <MetricRowGroup rows={macroRows} />
      </SectionCard>
    </FocusHighlight>
  );
});

export const RecommendedInsightsCard = memo(function RecommendedInsightsCard({
  insightRows,
}: {
  insightRows: MetricRowDescriptor[];
}) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="recommended-insights">
      <SectionCard title={t("nutritionSystem.recommended.insightsTitle")}>
        <MetricRowGroup rows={insightRows} />
      </SectionCard>
    </FocusHighlight>
  );
});
