import { useTranslation } from "react-i18next";
import type { DialogState } from "./helpers";
import { ConfirmDialog } from "./ui";

export function LayoutConfirmDialogs({
  dialog,
  busy,
  onClose,
  onScreenReset,
  onGlobalReset,
  onPreferencesReset,
}: {
  dialog: DialogState;
  busy: boolean;
  onClose: () => void;
  onScreenReset: () => void;
  onGlobalReset: () => void;
  onPreferencesReset: () => void;
}) {
  const { t } = useTranslation();
  if (dialog?.kind === "screenLayout") {
    return (
      <ConfirmDialog
        title={t("dataLayout.dialogs.screenLayout.title")}
        body={t("dataLayout.dialogs.screenLayout.body", {
          screen: t(dialog.titleKey),
        })}
        actionLabel={t("dataLayout.dialogs.screenLayout.action")}
        cancelLabel={t("dataLayout.dialogs.cancel")}
        testID="data-layout-screen-layout-dialog"
        actionTestID="data-layout-screen-layout-confirm"
        onCancel={onClose}
        onConfirm={onScreenReset}
        busy={busy}
      />
    );
  }
  if (dialog?.kind === "globalLayout") {
    return (
      <ConfirmDialog
        title={t("dataLayout.dialogs.globalLayout.title")}
        body={t("dataLayout.dialogs.globalLayout.body")}
        actionLabel={t("dataLayout.dialogs.globalLayout.action")}
        cancelLabel={t("dataLayout.dialogs.cancel")}
        testID="data-layout-global-layout-dialog"
        actionTestID="data-layout-global-layout-confirm"
        onCancel={onClose}
        onConfirm={onGlobalReset}
        busy={busy}
      />
    );
  }
  if (dialog?.kind === "preferences") {
    return (
      <ConfirmDialog
        title={t("dataLayout.dialogs.preferences.title")}
        body={t("dataLayout.dialogs.preferences.body")}
        actionLabel={t("dataLayout.dialogs.preferences.action")}
        cancelLabel={t("dataLayout.dialogs.cancel")}
        testID="data-layout-preferences-dialog"
        actionTestID="data-layout-preferences-confirm"
        onCancel={onClose}
        onConfirm={onPreferencesReset}
        busy={busy}
      />
    );
  }
  return null;
}
