import type { VaultBatch } from "../types";
import { AllEntriesDialog } from "./AllEntriesDialog";
import { FactoryResetDialog } from "./FactoryResetDialog";
import type { DialogState } from "./helpers";
import { VaultDialog } from "./VaultDialog";

export function RiskAndVaultDialogs({
  dialog,
  batches,
  busy,
  language,
  onClose,
  onRestoreBatch,
  onRestoreAll,
  onAllEntriesConfirm,
  onFactoryReset,
}: {
  dialog: DialogState;
  batches: VaultBatch[];
  busy: boolean;
  language: string;
  onClose: () => void;
  onRestoreBatch: (batchId: string) => void;
  onRestoreAll: () => void;
  onAllEntriesConfirm: (alsoResetLayoutsAndPreferences: boolean) => void;
  onFactoryReset: () => void;
}) {
  if (dialog?.kind === "vault") {
    return (
      <VaultDialog
        batches={batches}
        busy={busy}
        language={language}
        onCancel={onClose}
        onRestoreBatch={onRestoreBatch}
        onRestoreAll={onRestoreAll}
      />
    );
  }
  if (dialog?.kind === "allEntries") {
    return (
      <AllEntriesDialog
        busy={busy}
        onCancel={onClose}
        onConfirm={onAllEntriesConfirm}
      />
    );
  }
  if (dialog?.kind === "factory") {
    return (
      <FactoryResetDialog
        busy={busy}
        onCancel={onClose}
        onConfirm={onFactoryReset}
      />
    );
  }
  return null;
}
