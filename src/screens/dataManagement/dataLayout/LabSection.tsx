import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ActionButton } from "./ActionButton";
import { SectionCard } from "./ui";

export function LabSection({
  busy,
  onOpenLab,
}: {
  busy: boolean;
  onOpenLab: () => void;
}) {
  const { t } = useTranslation();
  return (
    <SectionCard
      title={t("dataLayout.logs.labTitle")}
      testID="data-layout-lab-section"
    >
      <View className="gap-2">
        <Text className="text-xs text-zinc-600 dark:text-zinc-300">
          {t("dataLayout.logs.labDescription")}
        </Text>
        <Text className="text-xs text-amber-800 dark:text-amber-200">
          {t("dataLayout.lab.vaultNote")}
        </Text>
        <ActionButton
          testID="data-layout-open-lab-cleanup"
          label={t("dataLayout.logs.labButton")}
          accessibilityLabel={t("dataLayout.logs.labButton")}
          accessibilityHint={t("dataLayout.lab.vaultNote")}
          onPress={onOpenLab}
          disabled={busy}
          variant="neutral"
        />
      </View>
    </SectionCard>
  );
}
