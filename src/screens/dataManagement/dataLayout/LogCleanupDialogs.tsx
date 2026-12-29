import type { FoodLogSelection, WeightLogSelection } from "../logsManager";
import type { DialogState } from "./helpers";
import { FoodLogDialog } from "./FoodLogDialog";
import { HistoryDialog } from "./HistoryDialog";
import { WeightLogDialog } from "./WeightLogDialog";

export function LogCleanupDialogs({
  dialog,
  busy,
  onClose,
  onFoodConfirm,
  onHistoryConfirm,
  onWeightConfirm,
}: {
  dialog: DialogState;
  busy: boolean;
  onClose: () => void;
  onFoodConfirm: (selection: FoodLogSelection, permanent: boolean) => void;
  onHistoryConfirm: (
    cutoffDay: string,
    keepToday: boolean,
    permanent: boolean,
  ) => void;
  onWeightConfirm: (selection: WeightLogSelection, permanent: boolean) => void;
}) {
  if (dialog?.kind === "foodLog") {
    return (
      <FoodLogDialog
        busy={busy}
        onCancel={onClose}
        onConfirm={onFoodConfirm}
      />
    );
  }
  if (dialog?.kind === "history") {
    return (
      <HistoryDialog
        busy={busy}
        onCancel={onClose}
        onConfirm={onHistoryConfirm}
      />
    );
  }
  if (dialog?.kind === "weightLog") {
    return (
      <WeightLogDialog
        busy={busy}
        onCancel={onClose}
        onConfirm={onWeightConfirm}
      />
    );
  }
  return null;
}
