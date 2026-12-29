import { previewFoodLogCleanup, type FoodLogSelection } from "../logsManager";
import { RangeCleanupDialog } from "./RangeCleanupDialog";

export function FoodLogDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: (selection: FoodLogSelection, permanent: boolean) => void;
  busy: boolean;
}) {
  return (
    <RangeCleanupDialog
      testID="data-layout-food-dialog"
      titleKey="dataLayout.dialogs.foodLog.title"
      bodyKey="dataLayout.dialogs.foodLog.body"
      actionKey="dataLayout.dialogs.foodLog.action"
      confirmTestID="data-layout-food-confirm"
      previewTestID="data-layout-food-preview"
      defaultMode="last7"
      initialStartOffset={-6}
      testIDPrefix="data-layout-food"
      preview={previewFoodLogCleanup}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
