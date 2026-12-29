import { useTranslation } from "react-i18next";
import type { DialogState } from "./helpers";
import { ConfirmDialog } from "./ui";

export function MaintenanceConfirmDialogs({
  dialog,
  busy,
  vaultBatchCount,
  onClose,
  onLabCleanup,
  onPurgeVault,
}: {
  dialog: DialogState;
  busy: boolean;
  vaultBatchCount: number;
  onClose: () => void;
  onLabCleanup: () => void;
  onPurgeVault: () => void;
}) {
  const { t } = useTranslation();
  if (dialog?.kind === "lab") {
    return (
      <ConfirmDialog
        title={t("dataLayout.dialogs.lab.title")}
        body={`${t("dataLayout.dialogs.lab.body")}\n${t(
          "dataLayout.dialogs.lab.vaultNote",
        )}`}
        actionLabel={t("dataLayout.dialogs.lab.action")}
        cancelLabel={t("dataLayout.dialogs.cancel")}
        testID="data-layout-lab-dialog"
        actionTestID="data-layout-lab-confirm"
        onCancel={onClose}
        onConfirm={onLabCleanup}
        busy={busy}
      />
    );
  }
  if (dialog?.kind === "purgeVault") {
    return (
      <ConfirmDialog
        title={t("dataLayout.recovery.purgeDialogTitle")}
        body={t("dataLayout.recovery.purgeDialogBody", {
          count: vaultBatchCount,
        })}
        actionLabel={t("dataLayout.recovery.purgeAction")}
        cancelLabel={t("dataLayout.dialogs.cancel")}
        testID="data-layout-purge-vault-dialog"
        actionTestID="data-layout-purge-vault-confirm"
        onCancel={onClose}
        onConfirm={onPurgeVault}
        busy={busy}
        destructive
      />
    );
  }
  return null;
}
