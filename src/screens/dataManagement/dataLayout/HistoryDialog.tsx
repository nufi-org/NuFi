import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formatLocalDayKey } from "@/src/utils/consumedAt";
import { previewHistoryCleanup } from "../logsManager";
import { ActionButton } from "./ActionButton";
import { PreviewBlock, VaultToggle } from "./previewUi";
import { CheckboxRow, DateField, ModalShell } from "./ui";

export function HistoryDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: (
    cutoffDay: string,
    keepToday: boolean,
    permanent: boolean,
  ) => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const today = useMemo(() => formatLocalDayKey(new Date()), []);
  const [cutoffDay, setCutoffDay] = useState(today);
  const [keepToday, setKeepToday] = useState(true);
  const [keepVault, setKeepVault] = useState(true);
  const preview = useMemo(
    () => previewHistoryCleanup({ cutoffDay, keepToday }),
    [cutoffDay, keepToday],
  );
  return (
    <ModalShell
      testID="data-layout-history-dialog"
      title={t("dataLayout.dialogs.history.title")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.dialogs.close")}
    >
      <Text className="text-sm text-zinc-700 dark:text-zinc-300">
        {t("dataLayout.dialogs.history.body")}
      </Text>
      <DateField
        label={t("dataLayout.dialogs.history.cutoffLabel")}
        value={cutoffDay}
        onChange={setCutoffDay}
        testID="data-layout-history-cutoff-input"
        placeholder={t("dataLayout.dialogs.common.datePlaceholder")}
      />
      <CheckboxRow
        checked={keepToday}
        label={t("dataLayout.dialogs.history.keepToday")}
        onToggle={() => setKeepToday((value) => !value)}
        testID="data-layout-history-keep-today"
      />
      <PreviewBlock
        entries={preview.entryCount}
        days={preview.days}
        failed={preview.failed}
        previewDaysLabel="dataLayout.dialogs.common.previewDays"
        testID="data-layout-history-preview"
      />
      <VaultToggle
        checked={keepVault}
        onToggle={() => setKeepVault((value) => !value)}
        testID="data-layout-history-vault-toggle"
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
          testID="data-layout-history-confirm"
          label={t("dataLayout.dialogs.history.action")}
          accessibilityLabel={t("dataLayout.dialogs.history.action")}
          onPress={() => onConfirm(cutoffDay, keepToday, !keepVault)}
          disabled={busy || preview.failed > 0 || preview.entryCount === 0}
          variant="danger"
        />
      </View>
    </ModalShell>
  );
}
