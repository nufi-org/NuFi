import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { FoodLogSelection } from "../logsManager";
import { ActionButton } from "./ActionButton";
import { DateField, ModalShell, ModeChip } from "./ui";
import { PreviewBlock, VaultToggle } from "./previewUi";
import {
  type LogSelectionMode,
  useDateRangeSelection,
} from "./selection";

interface CleanupPreview {
  entryCount: number;
  days: string[];
  failed: number;
}

const MODE_OPTIONS: { mode: LogSelectionMode; labelKey: string }[] = [
  { mode: "day", labelKey: "dataLayout.dialogs.common.modeDay" },
  { mode: "last7", labelKey: "dataLayout.dialogs.common.modeLast7" },
  { mode: "last30", labelKey: "dataLayout.dialogs.common.modeLast30" },
  { mode: "custom", labelKey: "dataLayout.dialogs.common.modeCustom" },
  { mode: "all", labelKey: "dataLayout.dialogs.common.modeAll" },
];

function SelectionModeChips({
  mode,
  onChange,
  busy,
  testIDPrefix,
}: {
  mode: LogSelectionMode;
  onChange: (mode: LogSelectionMode) => void;
  busy: boolean;
  testIDPrefix?: string;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap gap-2">
      {MODE_OPTIONS.map((option) => (
        <ModeChip
          key={option.mode}
          selected={mode === option.mode}
          label={t(option.labelKey)}
          onPress={() => onChange(option.mode)}
          testID={
            testIDPrefix ? `${testIDPrefix}-mode-${option.mode}` : undefined
          }
          disabled={busy}
        />
      ))}
    </View>
  );
}

function SelectionDateFields({
  mode,
  day,
  setDay,
  startDay,
  setStartDay,
  endDay,
  setEndDay,
  testIDPrefix,
}: {
  mode: LogSelectionMode;
  day: string;
  setDay: (value: string) => void;
  startDay: string;
  setStartDay: (value: string) => void;
  endDay: string;
  setEndDay: (value: string) => void;
  testIDPrefix?: string;
}) {
  const { t } = useTranslation();
  const placeholder = t("dataLayout.dialogs.common.datePlaceholder");
  if (mode === "day") {
    return (
      <DateField
        label={t("dataLayout.dialogs.common.dayLabel")}
        value={day}
        onChange={setDay}
        testID={testIDPrefix ? `${testIDPrefix}-day-input` : undefined}
        placeholder={placeholder}
      />
    );
  }
  if (mode !== "custom") return null;
  return (
    <View className="gap-2">
      <DateField
        label={t("dataLayout.dialogs.common.startLabel")}
        value={startDay}
        onChange={setStartDay}
        testID={testIDPrefix ? `${testIDPrefix}-start-input` : undefined}
        placeholder={placeholder}
      />
      <DateField
        label={t("dataLayout.dialogs.common.endLabel")}
        value={endDay}
        onChange={setEndDay}
        testID={testIDPrefix ? `${testIDPrefix}-end-input` : undefined}
        placeholder={placeholder}
      />
    </View>
  );
}

const isConfirmDisabled = ({
  busy,
  preview,
}: {
  busy: boolean;
  preview: CleanupPreview;
}): boolean => {
  if (busy) return true;
  if (preview.failed > 0) return true;
  return preview.entryCount === 0;
};

interface RangeCleanupDialogProps {
  testID: string;
  titleKey: string;
  bodyKey: string;
  actionKey: string;
  confirmTestID: string;
  previewTestID: string;
  defaultMode: LogSelectionMode;
  initialStartOffset: number;
  testIDPrefix?: string;
  preview: (selection: FoodLogSelection) => CleanupPreview;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (selection: FoodLogSelection, permanent: boolean) => void;
}

export function RangeCleanupDialog({
  testID,
  titleKey,
  bodyKey,
  actionKey,
  confirmTestID,
  previewTestID,
  defaultMode,
  initialStartOffset,
  testIDPrefix,
  preview: previewSelection,
  busy,
  onCancel,
  onConfirm,
}: RangeCleanupDialogProps) {
  const { t } = useTranslation();
  const selectionState = useDateRangeSelection({
    defaultMode,
    initialStartOffset,
  });
  const [keepVault, setKeepVault] = useState(true);
  const preview = useMemo(
    () => previewSelection(selectionState.selection),
    [previewSelection, selectionState.selection],
  );
  const confirmDisabled = isConfirmDisabled({ busy, preview });
  return (
    <ModalShell
      testID={testID}
      title={t(titleKey)}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.dialogs.close")}
    >
      <Text className="text-sm text-zinc-700 dark:text-zinc-300">
        {t(bodyKey)}
      </Text>
      <SelectionModeChips
        mode={selectionState.mode}
        onChange={selectionState.setMode}
        busy={busy}
        testIDPrefix={testIDPrefix}
      />
      <SelectionDateFields
        mode={selectionState.mode}
        day={selectionState.day}
        setDay={selectionState.setDay}
        startDay={selectionState.startDay}
        setStartDay={selectionState.setStartDay}
        endDay={selectionState.endDay}
        setEndDay={selectionState.setEndDay}
        testIDPrefix={testIDPrefix}
      />
      <PreviewBlock
        entries={preview.entryCount}
        days={preview.days}
        failed={preview.failed}
        previewDaysLabel="dataLayout.dialogs.common.previewDays"
        testID={previewTestID}
      />
      <VaultToggle
        checked={keepVault}
        onToggle={() => setKeepVault((value) => !value)}
        testID={testIDPrefix ? `${testIDPrefix}-vault-toggle` : undefined}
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
          testID={confirmTestID}
          label={t(actionKey)}
          accessibilityLabel={t(actionKey)}
          onPress={() => onConfirm(selectionState.selection, !keepVault)}
          disabled={confirmDisabled}
          variant="danger"
        />
      </View>
    </ModalShell>
  );
}
