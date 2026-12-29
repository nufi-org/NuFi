import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { getDataLayoutStatus } from "../status";
import { ActionButton } from "./ActionButton";
import { SectionCard } from "./ui";

type DataLayoutStatus = ReturnType<typeof getDataLayoutStatus>;

function LogCleanupCard({
  titleKey,
  descriptionKey,
  buttonKey,
  buttonTestID,
  busy,
  onPress,
}: {
  titleKey: string;
  descriptionKey: string;
  buttonKey: string;
  buttonTestID: string;
  busy: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-1 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
      <Text className="text-sm font-semibold text-zinc-900 dark:text-white">
        {t(titleKey)}
      </Text>
      <Text className="text-xs text-zinc-600 dark:text-zinc-300">
        {t(descriptionKey)}
      </Text>
      <ActionButton
        compact
        testID={buttonTestID}
        label={t(buttonKey)}
        accessibilityLabel={t(buttonKey)}
        onPress={onPress}
        disabled={busy}
        variant="neutral"
      />
    </View>
  );
}

export function LogsSection({
  status,
  busy,
  onOpenFoodLog,
  onOpenHistory,
  onOpenWeightLog,
}: {
  status: DataLayoutStatus;
  busy: boolean;
  onOpenFoodLog: () => void;
  onOpenHistory: () => void;
  onOpenWeightLog: () => void;
}) {
  const { t } = useTranslation();
  return (
    <SectionCard
      title={t("dataLayout.sections.logs")}
      testID="data-layout-logs-section"
    >
      <View className="gap-3">
        <Text className="text-xs text-zinc-500 dark:text-zinc-400">
          {t("dataLayout.logs.localSummary", {
            meals: status.logCounts.meals,
            history: status.logCounts.history,
            weights: status.logCounts.weights,
          })}
        </Text>
        <LogCleanupCard
          titleKey="dataLayout.logs.foodTitle"
          descriptionKey="dataLayout.logs.foodDescription"
          buttonKey="dataLayout.logs.foodButton"
          buttonTestID="data-layout-open-food-cleanup"
          busy={busy}
          onPress={onOpenFoodLog}
        />
        <LogCleanupCard
          titleKey="dataLayout.logs.historyTitle"
          descriptionKey="dataLayout.logs.historyDescription"
          buttonKey="dataLayout.logs.historyButton"
          buttonTestID="data-layout-open-history-cleanup"
          busy={busy}
          onPress={onOpenHistory}
        />
        <LogCleanupCard
          titleKey="dataLayout.logs.weightTitle"
          descriptionKey="dataLayout.logs.weightDescription"
          buttonKey="dataLayout.logs.weightButton"
          buttonTestID="data-layout-open-weight-cleanup"
          busy={busy}
          onPress={onOpenWeightLog}
        />
      </View>
    </SectionCard>
  );
}
