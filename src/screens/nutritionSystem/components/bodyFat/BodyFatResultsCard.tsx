import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { MetricRow } from "../FormControls";

interface BodyFatResultsCardProps {
  bodyFatSource: string;
  bfPercentText: string;
  lbmText: string;
  fmText: string;
  waistToHeightRatio: number | null;
}

export function BodyFatResultsCard({
  bodyFatSource,
  bfPercentText,
  lbmText,
  fmText,
  waistToHeightRatio,
}: BodyFatResultsCardProps) {
  const { t } = useTranslation();
  return (
    <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
      <MetricRow
        label={t("nutritionSystem.body.resultsBfSource")}
        value={t(`nutritionSystem.body.sources.${bodyFatSource}`)}
      />
      <MetricRow
        label={t("nutritionSystem.summaryStrip.bodyFat")}
        value={bfPercentText}
        highlight
      />
      <MetricRow
        label={t("nutritionSystem.body.resultsLbm")}
        value={lbmText}
        highlight
      />
      <MetricRow
        label={t("nutritionSystem.body.resultsFm")}
        value={fmText}
        isLast={waistToHeightRatio === null}
      />
      {waistToHeightRatio !== null ? (
        <MetricRow
          label={t("nutritionSystem.body.waistToHeight")}
          value={String(waistToHeightRatio)}
          isLast
        />
      ) : null}
    </View>
  );
}
