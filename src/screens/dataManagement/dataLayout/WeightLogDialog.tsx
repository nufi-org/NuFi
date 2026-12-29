import {
  previewWeightLogCleanup,
  type WeightLogSelection,
} from "../logsManager";
import { RangeCleanupDialog } from "./RangeCleanupDialog";

export function WeightLogDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: (selection: WeightLogSelection, permanent: boolean) => void;
  busy: boolean;
}) {
  return (
    <RangeCleanupDialog
      testID="data-layout-weight-dialog"
      titleKey="dataLayout.dialogs.weightLog.title"
      bodyKey="dataLayout.dialogs.weightLog.body"
      actionKey="dataLayout.dialogs.weightLog.action"
      confirmTestID="data-layout-weight-confirm"
      previewTestID="data-layout-weight-preview"
      defaultMode="last30"
      initialStartOffset={-29}
      preview={previewWeightLogCleanup}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
