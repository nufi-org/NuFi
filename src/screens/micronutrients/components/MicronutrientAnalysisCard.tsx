import { memo, useState } from "react";
import { Pressable, View } from "react-native";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import type { MicronutrientAnalyzedItem } from "@/src/types/nutritionSystem";
import { useProportionalScale } from "@/src/utils/scaling";
import { STATUS_STYLE, isCriticalStatus } from "./micronutrientCardModel";
import { MicronutrientCardHeader } from "./MicronutrientCardHeader";
import { MicronutrientCardMetrics } from "./MicronutrientCardMetrics";
import { MicronutrientCardGauge } from "./MicronutrientCardGauge";
import { MicronutrientCardExpanded } from "./MicronutrientCardExpanded";

interface MicronutrientAnalysisCardProps {
  item: MicronutrientAnalyzedItem;
}

const MicronutrientAnalysisCard = memo(function MicronutrientAnalysisCard({
  item,
}: MicronutrientAnalysisCardProps) {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();
  const [expanded, setExpanded] = useState(
    item.status === "critical_low" || item.status === "critical_high",
  );
  const style = STATUS_STYLE[item.status];
  const unitLabel = t(`nutritionSystem.micros.hub.units.${item.unit}`);
  const isCritical = isCriticalStatus(item);

  return (
    <View
      testID={`micro-card-${item.id}`}
      className={`rounded-2xl border bg-white p-3.5 dark:bg-zinc-900 ${style.borderClass}`}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={t(item.nameKey)}
        onPress={() => setExpanded((prev) => !prev)}
        className="gap-2.5"
      >
        <MicronutrientCardHeader item={item} responsiveSize={responsiveSize} />
        <MicronutrientCardMetrics item={item} unitLabel={unitLabel} isCritical={isCritical} />
        <MicronutrientCardGauge
          item={item}
          unitLabel={unitLabel}
          expanded={expanded}
          isDark={isDark}
        />
      </Pressable>
      {expanded ? (
        <MicronutrientCardExpanded item={item} unitLabel={unitLabel} isCritical={isCritical} />
      ) : null}
    </View>
  );
});

export default MicronutrientAnalysisCard;
