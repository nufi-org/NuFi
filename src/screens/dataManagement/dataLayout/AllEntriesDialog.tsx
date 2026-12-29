import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ActionButton } from "./ActionButton";
import { CheckboxRow, ModalShell } from "./ui";

export function AllEntriesDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: (alsoResetLayoutsAndPreferences: boolean) => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<1 | 2>(1);
  const [acknowledged, setAcknowledged] = useState(false);
  const [alsoReset, setAlsoReset] = useState(false);
  return (
    <ModalShell
      testID="data-layout-all-entries-dialog"
      title={t("dataLayout.dialogs.allEntries.title")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.dialogs.cancel")}
    >
      {step === 1 ? (
        <>
          <Text className="text-sm text-zinc-700 dark:text-zinc-300">
            {t("dataLayout.dialogs.allEntries.body")}
          </Text>
          <CheckboxRow
            testID="data-layout-all-entries-ack"
            checked={acknowledged}
            label={t("dataLayout.dialogs.allEntries.acknowledge")}
            onToggle={() => setAcknowledged((value) => !value)}
            disabled={busy}
          />
          <CheckboxRow
            testID="data-layout-all-entries-reset-toggle"
            checked={alsoReset}
            label={t("dataLayout.dialogs.allEntries.resetLayoutsToggle")}
            onToggle={() => setAlsoReset((value) => !value)}
            disabled={busy}
          />
          <View className="flex-row flex-wrap justify-end gap-2">
            <ActionButton
              label={t("dataLayout.dialogs.cancel")}
              accessibilityLabel={t("dataLayout.dialogs.cancel")}
              onPress={onCancel}
              disabled={busy}
              variant="neutral"
            />
            <ActionButton
              testID="data-layout-all-entries-continue"
              label={t("dataLayout.dialogs.allEntries.continueAction")}
              accessibilityLabel={t(
                "dataLayout.dialogs.allEntries.continueAction",
              )}
              onPress={() => setStep(2)}
              disabled={busy || !acknowledged}
              variant="dangerOutline"
            />
          </View>
        </>
      ) : (
        <>
          <Text className="text-sm text-zinc-700 dark:text-zinc-300">
            {t("dataLayout.dialogs.allEntries.bodyStep2")}
          </Text>
          <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            {t("dataLayout.dialogs.allEntries.signInNotice")}
          </Text>
          <View className="flex-row flex-wrap justify-end gap-2">
            <ActionButton
              testID="data-layout-all-entries-back"
              label={t("dataLayout.dialogs.cancel")}
              accessibilityLabel={t("dataLayout.dialogs.cancel")}
              onPress={() => setStep(1)}
              disabled={busy}
              variant="neutral"
            />
            <ActionButton
              testID="data-layout-all-entries-confirm"
              label={t("dataLayout.dialogs.allEntries.action")}
              accessibilityLabel={t("dataLayout.dialogs.allEntries.action")}
              onPress={() => onConfirm(alsoReset)}
              disabled={busy}
              variant="danger"
            />
          </View>
        </>
      )}
    </ModalShell>
  );
}
