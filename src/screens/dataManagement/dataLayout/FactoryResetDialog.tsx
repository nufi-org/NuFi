import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ActionButton } from "./ActionButton";
import { DateField, ModalShell } from "./ui";

export function FactoryResetDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const trimmed = typed.trim();
  const confirmed = trimmed === "RESET" || trimmed === "حذف";
  return (
    <ModalShell
      testID="data-layout-factory-dialog"
      title={t("dataLayout.dialogs.factory.title")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.dialogs.cancel")}
    >
      <Text className="text-sm text-zinc-700 dark:text-zinc-300">
        {t("dataLayout.dialogs.factory.body")}
      </Text>
      <Text className="text-sm font-semibold text-red-700 dark:text-red-300">
        {t("dataLayout.dialogs.factory.warning")}
      </Text>
      <DateField
        label={t("dataLayout.dialogs.factory.typedLabel")}
        value={typed}
        onChange={setTyped}
        testID="data-layout-factory-input"
        placeholder={t("dataLayout.dialogs.factory.typedPlaceholder")}
      />
      {trimmed.length > 0 && !confirmed ? (
        <Text className="text-xs text-red-700 dark:text-red-300">
          {t("dataLayout.dialogs.factory.typedMismatch")}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap justify-end gap-2">
        <ActionButton
          label={t("dataLayout.dialogs.cancel")}
          accessibilityLabel={t("dataLayout.dialogs.cancel")}
          onPress={onCancel}
          disabled={busy}
          variant="neutral"
        />
        <ActionButton
          testID="data-layout-factory-confirm"
          label={t("dataLayout.dialogs.factory.action")}
          accessibilityLabel={t("dataLayout.dialogs.factory.action")}
          accessibilityHint={t("dataLayout.dialogs.factory.warning")}
          onPress={onConfirm}
          disabled={busy || !confirmed}
          variant="danger"
        />
      </View>
    </ModalShell>
  );
}
