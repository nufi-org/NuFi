import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ActionButton, type ActionButtonVariant } from "./ActionButton";
import { SectionCard } from "./ui";

interface HighRiskCardConfig {
  key: string;
  sectionTestID: string;
  titleKey: string;
  descriptionKey: string;
  buttonTestID: string;
  buttonLabelKey: string;
  hintKey?: string;
  descriptionHintKey?: string;
  variant: ActionButtonVariant;
  disabled: boolean;
  onPress: () => void;
}

function HighRiskCard({ config }: { config: HighRiskCardConfig }) {
  const { t } = useTranslation();
  const hintKey = config.hintKey ?? config.descriptionKey;
  return (
    <SectionCard title={t(config.titleKey)} testID={config.sectionTestID}>
      <View className="gap-2">
        <Text className="text-xs text-zinc-600 dark:text-zinc-300">
          {t(config.descriptionKey)}
        </Text>
        <ActionButton
          testID={config.buttonTestID}
          label={t(config.buttonLabelKey)}
          accessibilityLabel={t(config.buttonLabelKey)}
          accessibilityHint={t(hintKey)}
          onPress={config.onPress}
          disabled={config.disabled}
          variant={config.variant}
        />
      </View>
    </SectionCard>
  );
}

export function HighRiskSection({
  busy,
  onOpenAllEntries,
  onOpenFactoryReset,
}: {
  busy: boolean;
  onOpenAllEntries: () => void;
  onOpenFactoryReset: () => void;
}) {
  const { t } = useTranslation();
  const cards: HighRiskCardConfig[] = [
    {
      key: "deleteAll",
      sectionTestID: "data-layout-delete-all-section",
      titleKey: "dataLayout.highRisk.deleteAllTitle",
      descriptionKey: "dataLayout.dialogs.allEntries.body",
      buttonTestID: "data-layout-open-delete-all",
      buttonLabelKey: "dataLayout.highRisk.deleteAllButton",
      variant: "dangerOutline",
      disabled: busy,
      onPress: onOpenAllEntries,
    },
    {
      key: "factory",
      sectionTestID: "data-layout-factory-section",
      titleKey: "dataLayout.highRisk.factoryTitle",
      descriptionKey: "dataLayout.dialogs.factory.body",
      buttonTestID: "data-layout-open-factory-reset",
      buttonLabelKey: "dataLayout.highRisk.factoryButton",
      hintKey: "dataLayout.dialogs.factory.warning",
      variant: "dangerOutline",
      disabled: busy,
      onPress: onOpenFactoryReset,
    },
    {
      key: "account",
      sectionTestID: "data-layout-account-section",
      titleKey: "dataLayout.highRisk.accountTitle",
      descriptionKey: "dataLayout.highRisk.deleteAccountUnavailable",
      buttonTestID: "data-layout-open-delete-account",
      buttonLabelKey: "dataLayout.highRisk.deleteAccountButton",
      variant: "disabled",
      disabled: true,
      onPress: () => undefined,
    },
  ];
  return (
    <View className="mt-4 gap-3 border-t-2 border-red-200 pt-4 dark:border-red-900/60">
      <Text className="text-lg font-bold text-red-800 dark:text-red-300">
        {t("dataLayout.sections.highRisk")}
      </Text>
      <Text className="text-xs text-zinc-600 dark:text-zinc-300">
        {t("dataLayout.highRisk.description")}
      </Text>
      {cards.map((config) => (
        <HighRiskCard key={config.key} config={config} />
      ))}
    </View>
  );
}
